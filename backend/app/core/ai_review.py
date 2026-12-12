"""Optional AI weekly review: Claude (paid), or Google Gemini / Groq (free tiers).

Off by default (one of two opt-in network features, with delayed CME charts).
Sends an anonymized summary
of a report (no account names or ids, no notes text) and returns a written review.
Gemini and Groq are called through their OpenAI-compatible chat endpoints.
"""

from __future__ import annotations

import json
import re

import anthropic
import httpx

DEFAULT_MODEL = "claude-opus-5-5"
# Models that accept server-side refusal fallbacks ("default" routing).
_FALLBACK_MODELS = {"claude-opus-5-5", "claude-opus-5", "claude-fable-5-1", "claude-sonnet-5-5"}

SYSTEM_PROMPT = (
    "You are a trading performance coach reviewing one trader's journal statistics. "
    "The trader trades index and commodity futures (CME and Indian markets) using "
    "orderflow and Market Profile / auction-market concepts. You receive a JSON "
    "summary of one week or month: KPIs vs the previous period, best and worst setups, "
    "costliest mistakes, rule violations, missed setups, journal discipline and a "
    "rule-based suggested focus.\n\n"
    "Write a concise review in Markdown with these sections: **What went well**, "
    "**What cost you**, **Patterns to watch**, and **One focus for next period**. "
    "Ground every point in the numbers provided and quote them; do not invent data. "
    "This is a performance review, not investment advice: do not recommend specific "
    "trades, instruments or position sizes."
)


class AIReviewError(Exception):
    pass


def anonymize(report: dict) -> dict:
    """Keep statistics only; drop free text that could identify accounts or people."""
    keep = ("period", "start", "end", "kpis", "previous_kpis", "compare", "best_setups",
            "worst_setups", "top_mistakes", "mistake_rate", "missed", "clean_streak",
            "rule_violations", "violations_by_rule", "focus")
    out = {k: report.get(k) for k in keep}
    disc = dict(report.get("discipline") or {})
    disc.pop("lessons", None)
    out["discipline"] = disc
    return out


# Free providers (OpenAI-compatible). Keys and models are stored per provider so
# switching back and forth keeps each one's settings.
PROVIDERS = {
    "gemini": {
        "name": "Google Gemini",
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "key_field": "gemini_api_key",
        "model_field": "gemini_model",
        "key_url": "aistudio.google.com",
        "max_tokens": 8192,
    },
    "groq": {
        "name": "Groq",
        "base_url": "https://api.groq.com/openai/v1",
        "key_field": "groq_api_key",
        "model_field": "groq_model",
        "key_url": "console.groq.com",
        # The free tier allows only a few thousand tokens a minute: keep replies short.
        "max_tokens": 3000,
    },
}
PROVIDER_IDS = ("anthropic", *PROVIDERS)
KEY_FIELDS = ("api_key", *(p["key_field"] for p in PROVIDERS.values()))
_SKIP = re.compile(r"embed|image|imagen|tts|audio|live|whisper|guard|veo|vision|aqa|learnlm|gemma|"
                   r"computer|robotics|native|transcri|moderation|compound|orpheus|playai|safeguard")


def _client() -> httpx.Client:
    return httpx.Client(timeout=180)


def _http_error(name: str, resp: httpx.Response, model: str | None = None) -> AIReviewError:
    try:
        body = resp.json()
        err = body[0] if isinstance(body, list) else body
        detail = (err.get("error") or {}).get("message") or ""
    except Exception:
        detail = resp.text[:200]
    code = resp.status_code
    # Gemini answers a bad key with 400 "API key not valid" rather than 401.
    if code in (401, 403) or (code == 400 and "api key" in detail.lower()):
        return AIReviewError(f"The {name} API key was rejected. Check it in Settings → AI review.")
    if code == 404 and model:
        return AIReviewError(f"Model '{model}' was not found on {name}. Pick another in Settings → AI review.")
    if code == 429:
        return AIReviewError(f"{name} free-tier limit reached. Try again in a minute (or tomorrow if the daily "
                             "limit is used up), or switch provider in Settings → AI review.")
    return AIReviewError(f"{name} error ({code}){': ' + detail if detail else ''}")


def _key(cfg: dict, provider: str) -> str:
    p = PROVIDERS[provider]
    key = (cfg.get(p["key_field"]) or "").strip()
    if not key:
        raise AIReviewError(f"Add your free {p['name']} API key (from {p['key_url']}) in Settings → AI review.")
    return key


def list_models(provider: str, cfg: dict) -> list[str]:
    """Chat models the key can use, best guess first."""
    if provider not in PROVIDERS:
        raise AIReviewError("Model list is only available for Gemini and Groq.")
    p = PROVIDERS[provider]
    key = _key(cfg, provider)
    try:
        with _client() as c:
            resp = c.get(f"{p['base_url']}/models", headers={"Authorization": f"Bearer {key}"})
    except httpx.HTTPError:
        raise AIReviewError(f"Could not reach {p['name']}. Check your internet connection.")
    if resp.status_code != 200:
        raise _http_error(p["name"], resp)
    ids = [m.get("id", "") for m in resp.json().get("data", [])]
    ids = sorted({i.removeprefix("models/") for i in ids if i and not _SKIP.search(i.lower())})
    return sorted(ids, key=lambda m: _rank(provider, m))


def _version(model: str) -> float:
    m = re.search(r"(\d+(?:\.\d+)?)", model)
    return float(m.group(1)) if m else 0.0


def _rank(provider: str, model: str) -> tuple:
    """Sort key: the model to use by default comes first."""
    m = model.lower()
    if provider == "gemini":
        # Newest stable Flash first (good and inside the free tier), then Pro, then the rest.
        unstable = any(w in m for w in ("preview", "exp", "lite", "latest", "thinking"))
        family = 0 if "flash" in m else 1 if "pro" in m else 2
        return (unstable, family, -_version(m), m)
    preferred = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "openai/gpt-oss-20b"]
    return (preferred.index(m) if m in preferred else len(preferred), m)


def _openai_compatible(provider: str, report: dict, cfg: dict) -> dict:
    p = PROVIDERS[provider]
    key = _key(cfg, provider)
    model = (cfg.get(p["model_field"]) or "").strip()
    if not model:
        models = list_models(provider, cfg)
        if not models:
            raise AIReviewError(f"No chat models are available on {p['name']} for this key.")
        model = models[0]
    payload = json.dumps(anonymize(report), default=str, separators=(",", ":"))
    body = {
        "model": model,
        "max_tokens": p["max_tokens"],
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"Here is my trading summary:\n\n{payload}"},
        ],
    }
    if provider == "groq" and "gpt-oss" in model:
        body["reasoning_effort"] = "low"  # fewer hidden reasoning tokens on the small free quota
    try:
        with _client() as c:
            resp = c.post(f"{p['base_url']}/chat/completions", json=body,
                          headers={"Authorization": f"Bearer {key}"})
    except httpx.HTTPError:
        raise AIReviewError(f"Could not reach {p['name']}. Check your internet connection.")
    if resp.status_code != 200:
        raise _http_error(p["name"], resp, model)
    data = resp.json()
    choice = (data.get("choices") or [{}])[0]
    text = ((choice.get("message") or {}).get("content") or "").strip()
    if not text:
        if choice.get("finish_reason") in ("content_filter", "safety"):
            raise AIReviewError("The model declined to write this review.")
        raise AIReviewError("The model returned an empty review. Try again or pick another model.")
    usage = data.get("usage") or {}
    return {
        "model": f"{p['name']} · {(data.get('model') or model).removeprefix('models/')}",
        "review": text,
        "truncated": choice.get("finish_reason") == "length",
        "input_tokens": usage.get("prompt_tokens"),
        "output_tokens": usage.get("completion_tokens"),
    }


def review(report: dict, cfg: dict) -> dict:
    if not cfg.get("enabled"):
        raise AIReviewError("AI review is turned off. Enable it in Settings → AI review.")
    # Settings saved before providers existed: Claude if a Claude key is saved, else Gemini.
    provider = cfg.get("provider") or ("anthropic" if (cfg.get("api_key") or "").strip() else "gemini")
    if provider in PROVIDERS:
        return _openai_compatible(provider, report, cfg)
    if provider != "anthropic":
        raise AIReviewError(f"Unknown AI provider '{provider}'. Pick one in Settings → AI review.")
    api_key = (cfg.get("api_key") or "").strip()
    if not api_key:
        raise AIReviewError("Add your Anthropic API key in Settings → AI review.")
    model = (cfg.get("model") or DEFAULT_MODEL).strip()

    client = anthropic.Anthropic(api_key=api_key)
    payload = json.dumps(anonymize(report), default=str, indent=1)
    kwargs = dict(
        model=model,
        max_tokens=16000,
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": f"Here is my trading summary:\n\n{payload}"}],
    )
    try:
        if model in _FALLBACK_MODELS:
            # Server-side refusal fallback: if a safety classifier declines, the
            # API retries on a suitable model inside the same call.
            response = client.beta.messages.create(
                betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs
            )
        else:
            response = client.messages.create(**kwargs)
    except anthropic.AuthenticationError:
        raise AIReviewError("The Anthropic API key was rejected. Check it in Settings.")
    except anthropic.PermissionDeniedError:
        raise AIReviewError("This API key does not have access to that model.")
    except anthropic.NotFoundError:
        raise AIReviewError(f"Model '{model}' was not found. Check the model id in Settings.")
    except anthropic.RateLimitError:
        raise AIReviewError("Rate limited by the Claude API. Try again in a minute.")
    except anthropic.APIStatusError as e:
        raise AIReviewError(f"Claude API error ({e.status_code}): {e.message}")
    except anthropic.APIConnectionError:
        raise AIReviewError("Could not reach the Claude API. Check your internet connection.")

    if response.stop_reason == "refusal":
        raise AIReviewError("The model declined to write this review.")
    text = "".join(b.text for b in response.content if b.type == "text").strip()
    if not text:
        raise AIReviewError("The model returned an empty review.")
    return {
        "model": response.model,
        "review": text,
        "truncated": response.stop_reason == "max_tokens",
        "input_tokens": response.usage.input_tokens,
        "output_tokens": response.usage.output_tokens,
    }
