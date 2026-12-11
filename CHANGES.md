- Group Discussion: participation report with score, offline Kokoro voices, offline voice input.
- Offline video resume: local MediaPipe files and faster-whisper transcription (`setup_offline.py`).
# Changes: updated Video Resume (Phase 2, Step 1) merged into SPARK

- `templates/index.html`, `static/js/recorder.js`, `static/css/style.css`: replaced with the Phase 2 version (live posture, eye-contact and lighting coaches, auto-advancing prompts). SPARK's module navigation is kept.
- `app.py`: Phase 2 AI feedback prompt and response checks. A hard-coded API key in the Phase 2 source was NOT copied; the key is read from `OPENAI_API_KEY`. SPARK's `.env` loading, debug switch and GD registration are kept.
- Fixed: lighting coach erased its own panel; posture/eye coaches did not restart after choosing a file; lighting coach kept running after choosing a file; duplicate function and per-frame console logging.
- Layout: record buttons sit directly under the camera, coach panels below them.
- `templates/result.html`: styled report, same header and navigation as the other pages.
- `gd/`, `providers/`, `config/`: unchanged.

- Added LM Studio support for Group Discussion and video resume feedback (`providers/lmstudio_provider.py`).

---

# Changes: Version A (GD simulator + critical fixes)

Based on `AI_Video_Resume_Coach_Phase2_Step1` exactly as the team shared it.
The video resume code is **unchanged**. This version adds the Group Discussion simulator
and fixes two critical issues. Nothing was restructured or renamed.

## New files

| File | What it is |
|---|---|
| `gd/__init__.py` | Makes `gd` a package and exports the GD blueprint |
| `gd/personas.py` | The 4 AI participants: Rohan, Priya, Arjun, Meera |
| `gd/topics.py` | Built-in GD topics |
| `gd/llm.py` | Provider switch: Ollama (free, local), OpenAI, Groq, OpenRouter or demo lines, chosen with `GD_PROVIDER` |
| `gd/agents.py` | Builds each agent's prompt and cleans up model replies |
| `gd/floor.py` | Floor manager: decides who speaks next |
| `gd/session.py` | The GD flow: opening statements → discussion rounds → conclusion |
| `gd/routes.py` | `/gd` page and API: `/gd/start`, `/gd/step`, `/gd/speak` |
| `gd/report.py` | Placeholder for the participation report (not built yet) |
| `templates/gd.html` | GD page: setup, live discussion room, your-turn box |
| `static/js/gd.js` | GD page logic, mic input (speech-to-text) and agent voices (text-to-speech) |
| `static/css/gd.css` | GD page styles (builds on `style.css`) |
| `CHANGES.md` | This file |

## Changed files

| File | Change |
|---|---|
| `app.py` | **Critical fix 1:** `.env` is now actually loaded (`python-dotenv` was in requirements but never called, so API keys in `.env` were ignored). Prints whether `.env` was found at startup. |
| `app.py` | **Critical fix 2:** debug mode is off unless `FLASK_DEBUG=1`. Before, `debug=True` was hardcoded, and with `FLASK_HOST=0.0.0.0` in Docker the Flask debugger let anyone on the network run code on the machine. |
| `app.py` | Registers the GD blueprint (3 lines). All existing routes are untouched. |
| `templates/index.html` | Adds a "Video Resume / Group Discussion" navigation in the top bar. Nothing else changed. |
| `static/css/style.css` | Appends styles for that navigation (existing rules untouched). |
| `docker-compose.yml` | Mounts `gd/`, reads `.env` if present, forces `FLASK_DEBUG=0`, and sets `OLLAMA_URL` so the container can reach Ollama on the host. |
| `.env.example` | Adds `FLASK_DEBUG` and the GD settings (`GD_PROVIDER`, model overrides, `OLLAMA_URL`, Groq/OpenRouter keys). |
| `README.md` | New "Group Discussion (GD) Simulator" section; `.env` step updated. |

## Removed from the zip

- `venv/`: virtual environments can't be shared between machines. Create your own: `py -m venv venv`, then `pip install -r requirements.txt`.
- `uploads/recordings/…webm`: a personal test recording.

## How to run

1. `py -m venv venv`, activate it, `pip install -r requirements.txt`
2. Copy `.env.example` to `.env` (in PowerShell: `Copy-Item .env.example .env`)
3. For free AI participants: install and start **Ollama**, then `ollama pull gemma2:2b`
4. `python app.py`, then open `http://127.0.0.1:5000/gd`

Without Ollama or an API key, the GD still runs using pre-written demo lines.

## Known issues still present (left as the team had them)

These are fixed in Version B but deliberately not touched here:
- The result page (`result.html`) uses CSS classes that no longer exist in `style.css`, so it looks unstyled.
- "Save Recording" saves files to `uploads/recordings/` that are never used by the review and never deleted.
- Branding is unified across the Video Resume Coach, Group Discussion Simulator, and feedback report as SPARK.
- Hardcoded fallback secret key; debug `print` in the `/` route.


## SPARK update (27 Nov 2026)
- Unified user-facing branding as SPARK across the Video Resume Coach, GD Simulator, and feedback report.
- Added live multi-person warning to webcam recording. MediaPipe FaceLandmarker now tracks up to five faces, confirms multiple faces over a short interval to reduce flicker, and clears the warning after a sustained single-person frame.
- Added a visible warning overlay in the camera preview and a compact FRAME status in the live-coach panel.
- Consolidated posture, eye-contact, lighting, and frame guidance into one compact panel to reduce scrolling.
