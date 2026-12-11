import os
import re
import json
import subprocess
import tempfile
from pathlib import Path
from flask import Flask, render_template, request, redirect, url_for, flash, jsonify, send_from_directory
from werkzeug.utils import secure_filename
from dotenv import load_dotenv
from providers import lmstudio_provider as lmstudio
from providers import local_whisper

BASE_DIR = Path(__file__).resolve().parent

# Critical fix 1: actually load settings (API keys, secret key) from .env
ENV_FILE = BASE_DIR / ".env"
if ENV_FILE.exists():
    load_dotenv(ENV_FILE)
    print(f"Loaded settings from {ENV_FILE}")
else:
    print(f"No .env found at {ENV_FILE} (optional). Copy .env.example to .env to add settings.")
UPLOAD_DIR = BASE_DIR / "uploads"
RECORDING_DIR = UPLOAD_DIR / "recordings"
UPLOAD_DIR.mkdir(exist_ok=True)
RECORDING_DIR.mkdir(exist_ok=True)
ALLOWED_EXTENSIONS = {"mp4", "webm", "mov", "m4v"}
MAX_UPLOAD_MB = 100

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "change-this-for-deployment")
app.config["UPLOAD_FOLDER"] = str(UPLOAD_DIR)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024

# Group Discussion simulator (all its code lives in the gd/ folder, pages under /gd)
from gd import gd_bp  # noqa: E402
app.register_blueprint(gd_bp)


def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS

def validate_video_content(video_path: Path):
    """Verify that the uploaded file contains an actual video stream."""

    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v", "error",
                "-show_entries", "stream=codec_type",
                "-of", "json",
                str(video_path)
            ],
            capture_output=True,
            text=True,
            timeout=30
        )

        if result.returncode != 0:
            return False, "Invalid or corrupted video file."

        data = json.loads(result.stdout)
        streams = data.get("streams", [])

        if not any(stream.get("codec_type") == "video" for stream in streams):
            return False, "The uploaded file does not contain a video stream."

        return True, None

    except FileNotFoundError:
        return False, "FFprobe is not installed. Please configure FFmpeg."

    except subprocess.TimeoutExpired:
        return False, "Video validation timed out."

    except Exception:
        return False, "Unable to validate this video file."


def extract_audio(video_path: Path):
    """Extract a temporary 16 kHz mono WAV using FFmpeg, if installed."""
    temp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    temp.close()
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(video_path), "-vn", "-ac", "1", "-ar", "16000", temp.name],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90
        )
        return Path(temp.name)
    except (FileNotFoundError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
        Path(temp.name).unlink(missing_ok=True)
        return None


def transcribe_video(video_path: Path):
    """Speech-to-text: the offline Whisper model first, else OpenAI if a key is set."""
    api_key = os.getenv("OPENAI_API_KEY")
    offline = local_whisper.available()
    if not offline and not api_key:
        return None, "Automatic transcription is not set up. Run python setup_offline.py once, or enter the transcript manually."
    audio_path = extract_audio(video_path)
    if not audio_path:
        return None, "FFmpeg was not found or could not extract audio. Please enter the transcript manually."
    try:
        if offline:
            try:
                text = local_whisper.transcribe(audio_path)
                if text:
                    return text, None
                return None, "No speech was detected in the video. Please check the audio or enter the transcript manually."
            except Exception as exc:
                print(f"Offline transcription failed: {type(exc).__name__}: {exc}")
                if not api_key:
                    return None, f"Offline transcription failed ({type(exc).__name__}). Please enter the transcript manually."
        from openai import OpenAI
        client = OpenAI(api_key=api_key)
        with audio_path.open("rb") as audio_file:
            result = client.audio.transcriptions.create(model="whisper-1", file=audio_file)
        return result.text.strip(), None
    except Exception as exc:
        return None, f"Automatic transcription unavailable ({type(exc).__name__}). Please enter the transcript manually."
    finally:
        audio_path.unlink(missing_ok=True)


def local_feedback(transcript: str, target_role: str):
    """Transparent fallback rubric; not a substitute for a language model."""
    text = transcript.strip()
    words = re.findall(r"\b[\w'-]+\b", text)
    word_count = len(words)
    lower = text.lower()
    sections = {
        "Introduction": any(x in lower for x in ["my name is", "i am", "i'm"]),
        "Education": any(x in lower for x in ["b.tech", "bachelor", "degree", "university", "college", "graduate"]),
        "Skills": any(x in lower for x in ["skills", "python", "java", "communication", "sql", "machine learning"]),
        "Projects or experience": any(x in lower for x in ["project", "internship", "experience", "developed", "built"]),
        "Career alignment": any(x in lower for x in ["role", "company", "contribute", "opportunity", "career", target_role.lower() if target_role else "___"]),
    }
    score = 35 + sum(10 for present in sections.values() if present)
    if 90 <= word_count <= 180:
        score += 5
    elif word_count < 45:
        score -= 5
    score = max(20, min(90, score))
    strengths = [f"Your transcript includes a clear {name.lower()} section." for name, present in sections.items() if present]
    improvements = [f"Consider adding a concise {name.lower()} section." for name, present in sections.items() if not present]
    if word_count < 90:
        improvements.append("Your introduction is quite short. Aim for roughly 90–150 spoken words for this demo format.")
    elif word_count > 200:
        improvements.append("Your introduction may be lengthy. Remove repetition and prioritise the most relevant details.")
    if not strengths:
        strengths.append("You have submitted a transcript that can be used as a starting point for improvement.")
    if not improvements:
        improvements.append("Your transcript covers the main sections. Add one measurable achievement to make it more memorable.")
    return {
        "score": score,
        "summary": "This is a preliminary transcript-based review. Add specific achievements and tailor the introduction to the target role.",
        "strengths": strengths[:4],
        "improvements": improvements[:5],
        "suggested_script": "Hello, my name is [Name]. I am pursuing [Degree] at [Institution]. My key skills include [2–3 relevant skills]. I have worked on [Project/Experience], where I [specific contribution or result]. I am interested in the [Target Role] because [reason]. I look forward to contributing my skills and learning with your team. Thank you.",
        "mode": "Basic rubric (add OPENAI_API_KEY or start LM Studio for AI feedback)",
    }


COACH_SYSTEM = (
    "You are SPARK, a professional and fair "
    "AI interview communication coach. "
    "Your evaluations must be evidence-based, "
    "constructive and specific."
)


def _openai_reply(prompt):
    from openai import OpenAI

    client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
    response = client.chat.completions.create(
        model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
        messages=[
            {"role": "system", "content": COACH_SYSTEM},
            {"role": "user", "content": prompt},
        ],
        response_format={"type": "json_object"},
        temperature=0.3,
    )
    return response.choices[0].message.content


def _parse_feedback(text, mode):
    """Read the JSON object in a model reply (local models may add text around it)."""
    data = json.loads(text[text.index("{"):text.rindex("}") + 1])
    strengths = data.get("strengths", [])
    improvements = data.get("improvements", [])
    return {
        "score": max(0, min(100, int(data["score"]))),
        "summary": str(data.get("summary", "")),
        "strengths": strengths if isinstance(strengths, list) else [],
        "improvements": improvements if isinstance(improvements, list) else [],
        "suggested_script": str(data.get("suggested_script", "")),
        "mode": mode,
    }


def llm_feedback(transcript: str, target_role: str):
    prompt = f"""
You are SPARK, an expert AI interview communication coach.

Your task is to evaluate a candidate's spoken interview introduction
using ONLY the transcript provided.

TARGET ROLE:
{target_role or "Not specified"}

CANDIDATE TRANSCRIPT:
{transcript}

EVALUATION INSTRUCTIONS:

Evaluate the candidate fairly and professionally.

Consider these five dimensions:

1. Introduction Structure (20 points)
- Does the candidate introduce themselves clearly?
- Is the introduction logically organised?
- Is there a proper beginning and flow?

2. Communication and Clarity (20 points)
- Are the sentences understandable?
- Is the language appropriate for a professional interview?
- Are ideas expressed clearly without unnecessary repetition?

3. Skills and Technical Knowledge (20 points)
- Are relevant skills mentioned?
- Are technical skills relevant to the target role?
- Does the candidate explain their skills meaningfully?
- Do not assume technical proficiency merely because a skill is named.

4. Projects and Experience (20 points)
- Does the candidate mention projects, internships or practical work?
- Are contributions explained?
- Are achievements supported by specific examples?

5. Career Alignment (20 points)
- Does the candidate explain their interest in the role?
- Is the introduction relevant to the target position?
- Does the candidate communicate how their background relates to the role?

SCORING RULES:

- Give an honest score between 0 and 100.
- Score only what is supported by the transcript.
- Do not give high scores simply to encourage the candidate.
- Do not penalise candidates for having limited experience.
- Evaluate clarity and relevance rather than accent or grammar perfection.
- Do not invent qualifications, projects, skills or achievements.
- If information is missing, mention what should be added.

GENERATE THE FOLLOWING:

1. score:
An integer from 0 to 100.

2. summary:
A personalised evaluation in 2-4 sentences.
Mention the overall quality and the most important improvement.

3. strengths:
Provide 3-4 specific strengths supported by the transcript.

4. improvements:
Provide 3-5 actionable suggestions.
Avoid generic advice. Explain what the candidate should improve.

5. suggested_script:
Rewrite the candidate's introduction into a more professional,
natural and structured version.

IMPORTANT:
- Preserve the candidate's actual qualifications and experience.
- Use placeholders wherever information is missing.
- Never invent achievements or measurable results.
- Make the improved script sound natural when spoken aloud.
- Tailor suggestions to the target role.

Return ONLY valid JSON in this exact structure:

{{
    "score": 0,
    "summary": "Your personalised evaluation",
    "strengths": [
        "Specific strength"
    ],
    "improvements": [
        "Actionable improvement"
    ],
    "suggested_script": "Improved interview introduction"
}}
"""

    attempts = []
    if os.getenv("OPENAI_API_KEY"):
        attempts.append(("SPARK AI Evaluation", lambda: _openai_reply(prompt)))
    model = lmstudio.pick_model()
    if model:
        local = (f"SPARK AI Evaluation (LM Studio: {model})",
                 lambda: lmstudio.chat(model, COACH_SYSTEM, prompt, temperature=0.3, max_tokens=2500, timeout=300))
        if os.getenv("PREFER_LOCAL", "0") == "1":
            attempts.insert(0, local)
        else:
            attempts.append(local)

    for mode, ask in attempts:
        try:
            return _parse_feedback(ask(), mode)
        except Exception as exc:
            print(f"AI feedback failed ({mode}): {type(exc).__name__}: {exc}")

    result = local_feedback(transcript, target_role)
    if attempts:
        result["mode"] = "Basic rubric (AI request unavailable)"
    return result


@app.route("/", methods=["GET"])
def index():
    return render_template("index.html")


@app.route("/vendor/mediapipe/<path:filename>")
def mediapipe_files(filename):
    # Set the types explicitly: some Windows machines report the wrong one for .mjs.
    types = {".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm"}
    return send_from_directory(BASE_DIR / "vendor" / "mediapipe", filename,
                               mimetype=types.get(Path(filename).suffix, "application/octet-stream"))


@app.route("/save-recording", methods=["POST"])
def save_recording():
    video = request.files.get("video")

    if not video or video.filename == "":
        return jsonify({
            "success": False,
            "message": "No video file received."
        }), 400

    if not allowed_file(video.filename):
        return jsonify({
            "success": False,
            "message": "Invalid video format."
        }), 400

    filename = secure_filename(video.filename)
    unique_name = f"{os.urandom(8).hex()}_{filename}"
    saved_path = RECORDING_DIR / unique_name

    try:
        video.save(saved_path)

        is_valid, error_message = validate_video_content(saved_path)

        if not is_valid:
            saved_path.unlink(missing_ok=True)
            return jsonify({
                "success": False,
                "message": error_message
            }), 400
        
        return jsonify({
            "success": True,
            "message": "Recording saved successfully.",
            "filename": unique_name
        })

    except Exception:
        saved_path.unlink(missing_ok=True)
        return jsonify({
            "success": False,
            "message": "Could not save recording."
        }), 500
@app.route("/review", methods=["POST"])
def review():
    target_role = request.form.get("target_role", "").strip()[:100]
    transcript = request.form.get("transcript", "").strip()[:12000]
    video = request.files.get("video")
    saved_path = None

    if video and video.filename:
        if not allowed_file(video.filename):
            flash("Please upload an MP4, WebM, MOV or M4V video.", "error")
            return redirect(url_for("index"))
        safe_name = secure_filename(video.filename)
        unique_name = f"{os.urandom(6).hex()}_{safe_name}"
        saved_path = UPLOAD_DIR / unique_name
        video.save(saved_path)
        is_valid, error_message = validate_video_content(saved_path)

        if not is_valid:
            saved_path.unlink(missing_ok=True)
            flash(error_message, "error")
            return redirect(url_for("index"))
        
        if not transcript:
            transcript, note = transcribe_video(saved_path)
            if note:
                flash(note, "info")

    if not transcript:
        flash("Please record or upload a video and provide a transcript. Automatic transcription needs setup_offline.py (or an API key) and FFmpeg.", "error")
        if saved_path:
            saved_path.unlink(missing_ok=True)
        return redirect(url_for("index"))

    feedback = llm_feedback(transcript, target_role)
    # Demo privacy: discard uploaded video after processing; transcript is not persisted.
    if saved_path:
        saved_path.unlink(missing_ok=True)
    return render_template("result.html", feedback=feedback, target_role=target_role, transcript=transcript)


@app.errorhandler(413)
def too_large(_error):
    flash(f"Video is too large. Maximum upload size is {MAX_UPLOAD_MB} MB.", "error")
    return redirect(url_for("index"))


if __name__ == "__main__":
    # Critical fix 2: debug mode only when FLASK_DEBUG=1 (the debugger lets anyone
    # who can reach the port run code, so it must stay off in Docker / on a network)
    app.run(
        host=os.getenv("FLASK_HOST", "127.0.0.1"),
        port=5000,
        debug=os.getenv("FLASK_DEBUG", "0") == "1"
    )
