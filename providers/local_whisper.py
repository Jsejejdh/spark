"""Offline speech-to-text with faster-whisper (model downloaded by setup_offline.py)."""
import os
import threading
from pathlib import Path

WHISPER_DIR = Path(__file__).resolve().parent.parent / "vendor" / "whisper"
_lock = threading.Lock()
_loaded = {}


def model_dir():
    return WHISPER_DIR / (os.getenv("WHISPER_MODEL") or "base.en")


def available():
    return (model_dir() / "model.bin").is_file()


def transcribe(audio_path):
    """Return the spoken text. Runs on the CPU and never uses the network."""
    from faster_whisper import WhisperModel

    path = str(model_dir())
    with _lock:  # one transcription at a time keeps memory and CPU use low
        if path not in _loaded:
            _loaded[path] = WhisperModel(path, device="cpu", compute_type="int8", local_files_only=True)
        language = "en" if path.endswith(".en") else None
        segments, _info = _loaded[path].transcribe(str(audio_path), language=language, vad_filter=True)
        return " ".join(segment.text.strip() for segment in segments).strip()
