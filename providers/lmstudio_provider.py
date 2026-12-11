"""LM Studio: a local, OpenAI-compatible server (default http://localhost:1234/v1)."""
import json
import os
import re
import time
import urllib.request

_cache = {"at": 0.0, "models": [], "url": None, "error": ""}


def _normalise(url):
    url = url.strip().rstrip("/")
    return url if url.endswith("/v1") else f"{url}/v1"


def candidate_urls():
    """The configured address first, then the usual ones (normal run and Docker)."""
    urls = [os.getenv("LM_STUDIO_URL") or "http://localhost:1234/v1",
            "http://127.0.0.1:1234/v1", "http://host.docker.internal:1234/v1"]
    return list(dict.fromkeys(_normalise(u) for u in urls))


def base_url():
    """The address that last answered, else the configured one."""
    return _cache["url"] or candidate_urls()[0]


def _token():
    # Only needed if "Require Authentication" is switched on in LM Studio.
    return os.getenv("LM_API_TOKEN") or "lm-studio"


def list_models(url):
    """All model ids at this address. Raises if it cannot be reached."""
    request = urllib.request.Request(f"{url}/models", headers={"Authorization": f"Bearer {_token()}"})
    # Never send local traffic through a system or company proxy.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=2) as response:
        return [m["id"] for m in json.load(response).get("data", [])]


def models():
    """Chat models LM Studio offers, or [] if unavailable. Cached for 20 s."""
    if time.time() - _cache["at"] < 20:
        return _cache["models"]
    found, working, errors = [], None, []
    for url in candidate_urls():
        try:
            found = [m for m in list_models(url) if "embed" not in m.lower()]
        except Exception as exc:
            errors.append(f"{url}: {exc}")
            continue
        working = url
        break
    if found:
        error = ""
    elif working:
        error = f"LM Studio answered at {working} but lists no chat model. Load one in LM Studio."
    else:
        error = "Cannot reach LM Studio. " + " | ".join(errors)
    if error and error != _cache["error"]:
        print(f"LM Studio: {error}")
    _cache.update(at=time.time(), models=found, url=working, error=error)
    return found


def last_error():
    return _cache["error"]


def pick_model():
    """LM_STUDIO_MODEL if set, else the first model listed. None if unavailable."""
    available = models()
    if not available:
        return None
    return os.getenv("LM_STUDIO_MODEL") or available[0]


def chat(model, system, user, temperature=0.7, max_tokens=2000, timeout=180):
    from openai import DefaultHttpxClient, OpenAI

    client = OpenAI(api_key=_token(), base_url=base_url(), timeout=timeout, max_retries=0,
                    http_client=DefaultHttpxClient(trust_env=False))
    result = client.chat.completions.create(
        model=model,
        messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
        temperature=temperature,
        max_tokens=max_tokens,
    )
    choice = result.choices[0]
    # Some reasoning models include their thinking in the reply; remove it.
    text = re.sub(r"<think>.*?(</think>|$)", "", choice.message.content or "", flags=re.DOTALL).strip()
    if not text:
        raise ValueError(
            f"{model} returned no answer text (finish_reason={choice.finish_reason}). "
            "Reasoning models can use every token on thinking: turn thinking off or pick another model."
        )
    return text
