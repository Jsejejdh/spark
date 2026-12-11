"""Offline neural voices with Kokoro (model downloaded by setup_offline.py)."""
import io
import threading
import wave
from pathlib import Path

KOKORO_DIR = Path(__file__).resolve().parent.parent / "vendor" / "kokoro"
MODEL = KOKORO_DIR / "kokoro-v1.0.fp16.onnx"
VOICES = KOKORO_DIR / "voices-v1.0.bin"
_lock = threading.Lock()
_engine = None


def available():
    try:
        import kokoro_onnx  # noqa: F401
    except ImportError:
        return False
    return MODEL.is_file() and VOICES.is_file()


def synthesize(text, voice, speed=1.0):
    """Return WAV bytes. Runs on the CPU and never uses the network."""
    global _engine
    import numpy as np
    from kokoro_onnx import Kokoro

    with _lock:
        if _engine is None:
            _engine = Kokoro(str(MODEL), str(VOICES))
        lang = "en-gb" if voice.startswith("b") else "en-us"
        samples, rate = _engine.create(text, voice=voice, speed=speed, lang=lang)
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    return out.getvalue()
