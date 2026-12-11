"""Download what SPARK needs to work offline. Run once, with internet:

    python setup_offline.py

Files go to vendor/ (Docker does this itself during the image build).
"""
import hashlib
import io
import os
import tarfile
import urllib.request
from pathlib import Path

VENDOR = Path(__file__).resolve().parent / "vendor"
MEDIAPIPE = VENDOR / "mediapipe"
PACKAGE = "https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.14.tgz"
PACKAGE_FILES = ["vision_bundle.mjs"] + [
    f"wasm/vision_wasm{kind}_internal.{ext}" for kind in ("", "_nosimd") for ext in ("js", "wasm")
]
MODELS = "https://storage.googleapis.com/mediapipe-models"
MODEL_FILES = {
    "pose_landmarker_lite.task": f"{MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
    "face_landmarker.task": f"{MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
}


def fetch(url):
    print(f"  downloading {url}")
    with urllib.request.urlopen(url, timeout=120) as response:
        return response.read()


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(path.name + ".part")
    partial.write_bytes(data)
    partial.replace(path)  # a broken download never looks finished


def coaches():
    print("Posture and eye-contact coaches")
    if not all((MEDIAPIPE / name).is_file() for name in PACKAGE_FILES):
        with tarfile.open(fileobj=io.BytesIO(fetch(PACKAGE)), mode="r:gz") as archive:
            for name in PACKAGE_FILES:
                save(MEDIAPIPE / name, archive.extractfile(f"package/{name}").read())
    for name, url in MODEL_FILES.items():
        if not (MEDIAPIPE / "models" / name).is_file():
            save(MEDIAPIPE / "models" / name, fetch(url))


KOKORO = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
KOKORO_FILES = {  # name: SHA-256
    "kokoro-v1.0.fp16.onnx": "c1610a859f3bdea01107e73e50100685af38fff88f5cd8e5c56df109ec880204",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}


def voices():
    print("Group Discussion voices (about 205 MB)")
    for name, expected in KOKORO_FILES.items():
        target = VENDOR / "kokoro" / name
        if target.is_file():
            continue
        data = fetch(f"{KOKORO}/{name}")
        if hashlib.sha256(data).hexdigest() != expected:
            raise SystemExit(f"{name} did not download correctly. Run the script again.")
        save(target, data)


def speech():
    name = os.getenv("WHISPER_MODEL") or "base.en"
    print(f"Speech-to-text model: {name}")
    from faster_whisper import download_model

    download_model(name, output_dir=str(VENDOR / "whisper" / name))


if __name__ == "__main__":
    try:
        from dotenv import load_dotenv

        load_dotenv()
    except ImportError:
        pass
    coaches()
    speech()
    voices()
    print("Done. Offline coaches, speech-to-text and voices are ready.")
