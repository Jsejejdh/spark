"""GD simulator routes.

    GET  /gd/        the page
    POST /gd/start   create a session -> agents, models, first moderator line
    POST /gd/step    generate the next AI turn (the browser calls this repeatedly)
    POST /gd/speak   the student's turn (empty text = pass)
"""
import random
import tempfile
from pathlib import Path

from flask import Blueprint, Response, jsonify, render_template, request

from providers import local_tts, local_whisper

from . import llm
from .personas import PERSONAS
from .report import build_report
from .session import store
from .topics import TOPICS

gd_bp = Blueprint("gd", __name__, url_prefix="/gd")

# join: number of rounds where the student speaks; watch: number of agent turns
LENGTHS = {
    "join": {"short": 3, "medium": 5, "long": 7},
    "watch": {"short": 6, "medium": 10, "long": 14},
}
MAX_STUDENT_CHARS = 1200
# Kokoro voice and speed for each speaker; extra participants rotate through EXTRA_VOICES.
VOICES = {"moderator": ("bf_emma", 1.0), "rohan": ("am_michael", 1.08), "priya": ("af_heart", 1.0),
          "arjun": ("bm_george", 1.04), "meera": ("af_bella", 0.97)}
EXTRA_VOICES = [("am_fenrir", 1.0), ("af_nicole", 1.0), ("bm_fable", 1.0), ("af_sarah", 1.0)]


def _clean_text(value, limit):
    return " ".join(str(value or "").split())[:limit]


def _error(message, status=400):
    return jsonify({"ok": False, "message": message}), status


def _session_or_404(data):
    return store.get(str(data.get("session_id", "")))


@gd_bp.route("/", methods=["GET"])
def index():
    provider = llm.active_provider()
    lineup = []
    preview = [dict(p) for p in PERSONAS]
    llm.assign(preview)
    for p in preview:
        _, model = llm.resolve(p)
        missing = provider == "ollama" and model not in (p["model"], f"{p['model']}:latest")
        lineup.append(dict(p, using=f"{_}: {model}" if model else None, missing=missing))
    return render_template("gd.html", topics=TOPICS, lineup=lineup, provider=provider,
                           why_demo=llm.why_demo() if provider == "demo" else "",
                           local_tts=local_tts.available(), local_stt=local_whisper.available())


@gd_bp.route("/start", methods=["POST"])
def start():
    data = request.get_json(silent=True) or {}
    mode = data.get("mode") if data.get("mode") in ("join", "watch") else "join"
    topic = _clean_text(data.get("topic"), 200) or random.choice(TOPICS)
    rounds = LENGTHS[mode].get(data.get("length"), LENGTHS[mode]["medium"])
    name = _clean_text(data.get("student_name"), 40)
    if mode == "join" and not name:
        return _error("Enter your name so the participants can address you.")

    count = data.get("participant_count", 4)
    personalities = data.get("personalities", [])
    if type(count) is not int or not 2 <= count <= 8:
        return _error("Choose between 2 and 8 AI participants.")
    if not isinstance(personalities, list) or len(personalities) > count or any(not isinstance(x, str) or len(x) > 400 for x in personalities):
        return _error("Invalid custom personalities (maximum 400 characters each).")
    session = store.create(topic=topic, mode=mode, rounds=rounds, student_name=name or "You", participant_count=count, custom_personalities=personalities)
    first = session.start()
    return jsonify({
        "ok": True,
        "session_id": session.id,
        "topic": topic,
        "mode": mode,
        "student_name": session.student_name,
        "agents": session.public_agents(),
        "turns": first,
        "total_turns": session.total_turns(),
        **session.status(),
    })


@gd_bp.route("/step", methods=["POST"])
def step():
    session = _session_or_404(request.get_json(silent=True) or {})
    if not session:
        return _error("This discussion has expired. Please start a new one.", 404)
    if not session.lock.acquire(blocking=False):
        return jsonify({"ok": True, "busy": True, "turns": [], **session.status()})
    try:
        new_turns = session.step()
    finally:
        session.lock.release()
    return jsonify({"ok": True, "turns": new_turns, **session.status()})


@gd_bp.route("/speak", methods=["POST"])
def speak():
    data = request.get_json(silent=True) or {}
    session = _session_or_404(data)
    if not session:
        return _error("This discussion has expired. Please start a new one.", 404)
    text = _clean_text(data.get("text"), MAX_STUDENT_CHARS)
    with session.lock:
        try:
            new_turns = session.student_turn(text)
        except ValueError as exc:
            return _error(str(exc), 409)
    return jsonify({"ok": True, "turns": new_turns, **session.status()})


@gd_bp.route("/report", methods=["POST"])
def report():
    session = _session_or_404(request.get_json(silent=True) or {})
    if not session:
        return _error("This discussion has expired, so no report can be made.", 404)
    if session.mode != "join" or session.phase != "done":
        return _error("The report is available after a discussion you joined has finished.", 409)
    with session.lock:
        if session.report is None:
            session.report = build_report(session)
    return jsonify({"ok": True, "report": session.report})


@gd_bp.route("/tts", methods=["POST"])
def tts():
    data = request.get_json(silent=True) or {}
    text = _clean_text(data.get("text"), 600)
    speaker = str(data.get("speaker", ""))
    if not text:
        return _error("Nothing to say.")
    if not local_tts.available():
        return _error("Offline voices are not set up.", 503)
    number = speaker.removeprefix("agent")
    voice, speed = VOICES.get(speaker) or EXTRA_VOICES[(int(number) if number.isdecimal() else 0) % len(EXTRA_VOICES)]
    try:
        return Response(local_tts.synthesize(text, voice, speed), mimetype="audio/wav")
    except Exception as exc:
        print(f"GD voice failed: {type(exc).__name__}: {exc}")
        return _error("Could not create the voice.", 500)


@gd_bp.route("/transcribe", methods=["POST"])
def transcribe():
    audio = request.files.get("audio")
    if not audio:
        return _error("No audio received.")
    if not local_whisper.available():
        return _error("Offline speech-to-text is not set up. Run python setup_offline.py once.", 503)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "speech"  # the decoder detects the format from the content
        audio.save(path)
        try:
            text = local_whisper.transcribe(path)
        except Exception as exc:
            print(f"GD transcription failed: {type(exc).__name__}: {exc}")
            return _error("Could not read that recording. Please try again.", 500)
    return jsonify({"ok": True, "text": text})
