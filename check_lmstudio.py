"""Run:  python check_lmstudio.py   (Docker: docker compose exec web python check_lmstudio.py)"""
import os

from dotenv import load_dotenv

load_dotenv()
from providers import lmstudio_provider as lms  # noqa: E402

print("PREFER_LOCAL    =", os.getenv("PREFER_LOCAL", "0"))
print("LM_STUDIO_URL   =", os.getenv("LM_STUDIO_URL") or "(default)")
print("LM_STUDIO_MODEL =", os.getenv("LM_STUDIO_MODEL") or "(first listed)")
print("LM_API_TOKEN    =", "set" if os.getenv("LM_API_TOKEN") else "not set")

print("\n1. Connecting")
for url in lms.candidate_urls():
    try:
        print(f"   OK    {url} -> {lms.list_models(url)}")
    except Exception as exc:
        print(f"   FAIL  {url} -> {exc}")

model = lms.pick_model()
if not model:
    raise SystemExit(f"\nRESULT: {lms.last_error()}")
if model not in lms.models():
    print(f"\nWARNING: LM_STUDIO_MODEL '{model}' is not in the list: {lms.models()}")

print(f"\n2. Asking {model} for a reply (first load can take a while)")
try:
    print("   ", lms.chat(model, "You are brief.", "Say hello in one sentence."))
    print("\nRESULT: LM Studio works.")
    if os.getenv("PREFER_LOCAL", "0") != "1":
        print("Note: cloud API keys are used first. Set PREFER_LOCAL=1 to use LM Studio first.")
except Exception as exc:
    print(f"\nRESULT: connected, but the reply failed: {type(exc).__name__}: {exc}")
