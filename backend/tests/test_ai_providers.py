"""AI review through the free providers (Gemini, Groq), with a fake HTTP server."""

from __future__ import annotations

import json

import httpx
import pytest

from app.core import ai_review

GEMINI_MODELS = {"data": [
    {"id": "models/gemini-2.5-flash"}, {"id": "models/gemini-3.5-flash"}, {"id": "models/gemini-3.5-pro"},
    {"id": "models/gemini-3.5-flash-lite"}, {"id": "models/gemini-3.6-flash-preview"},
    {"id": "models/text-embedding-004"}, {"id": "models/gemini-2.5-flash-preview-tts"},
]}
GROQ_MODELS = {"data": [{"id": "whisper-large-v3"}, {"id": "llama-3.3-70b-versatile"}, {"id": "openai/gpt-oss-120b"}]}


@pytest.fixture
def fake(monkeypatch):
    calls: list[httpx.Request] = []
    state = {"status": 200}

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        if state["status"] == 400:  # how Gemini answers a bad key
            return httpx.Response(400, json=[{"error": {"message": "Please pass a valid API key."}}])
        if state["status"] != 200:
            return httpx.Response(state["status"], json={"error": {"message": "nope"}})
        if req.url.path.endswith("/models"):
            return httpx.Response(200, json=GEMINI_MODELS if "googleapis" in req.url.host else GROQ_MODELS)
        body = json.loads(req.content)
        return httpx.Response(200, json={
            "model": body["model"], "usage": {"prompt_tokens": 900, "completion_tokens": 300},
            "choices": [{"finish_reason": "stop", "message": {"content": "**What went well** ..."}}],
        })

    monkeypatch.setattr(ai_review, "_client", lambda: httpx.Client(transport=httpx.MockTransport(handler)))
    return calls, state


def _enable(client, **cfg):
    client.put("/api/settings", json={"ai_review": {"enabled": True, **cfg}})


def _run(client):
    return client.post("/api/reports/ai-review", json={"period": "week", "anchor": "2026-10-14"})


def test_gemini_picks_newest_stable_flash(client, fake):
    calls, _ = fake
    _enable(client, provider="gemini", gemini_api_key="AIza-secret-9999")
    assert client.get("/api/settings/ai-models", params={"provider": "gemini"}).json()[:2] == \
        ["gemini-3.5-flash", "gemini-2.5-flash"]
    r = _run(client)
    assert r.status_code == 200, r.text
    assert r.json()["model"] == "Google Gemini · gemini-3.5-flash"
    assert r.json()["review"].startswith("**What went well**") and r.json()["truncated"] is False
    chat = calls[-1]
    assert chat.url == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    assert chat.headers["authorization"] == "Bearer AIza-secret-9999"
    body = json.loads(chat.content)
    assert body["messages"][0]["role"] == "system" and "Account" not in body["messages"][1]["content"]


def test_groq_uses_chosen_model_and_low_reasoning(client, fake):
    calls, _ = fake
    _enable(client, provider="groq", groq_api_key="gsk_x", groq_model="openai/gpt-oss-120b")
    r = _run(client)
    assert r.status_code == 200, r.text
    body = json.loads(calls[-1].content)
    assert calls[-1].url.host == "api.groq.com" and len(calls) == 1  # no model lookup needed
    assert body["model"] == "openai/gpt-oss-120b" and body["reasoning_effort"] == "low"
    assert client.get("/api/settings/ai-models", params={"provider": "groq"}).json()[0] == "openai/gpt-oss-120b"


def test_errors_are_readable(client, fake):
    _, state = fake
    _enable(client, provider="groq")
    assert "Add your free Groq API key" in _run(client).json()["detail"]
    _enable(client, provider="groq", groq_api_key="gsk_x", groq_model="m")
    state["status"] = 429
    assert "free-tier limit" in _run(client).json()["detail"]
    state["status"] = 401
    assert "key was rejected" in _run(client).json()["detail"]
    state["status"] = 400
    assert "key was rejected" in _run(client).json()["detail"]
    state["status"] = 404
    assert "Model 'm' was not found" in _run(client).json()["detail"]


def test_each_key_masked_and_kept(client, fake):
    _enable(client, provider="gemini", api_key="sk-ant-aaaa1111", gemini_api_key="AIza-bbbb2222", groq_api_key="gsk_cccc3333")
    shown = client.get("/api/settings").json()["ai_review"]
    for f, tail in (("api_key", "1111"), ("gemini_api_key", "2222"), ("groq_api_key", "3333")):
        assert shown[f].endswith(tail) and len(shown[f]) == 8 and shown[f"{f}_set"] is True
    shown["provider"] = "groq"
    client.put("/api/settings", json={"ai_review": shown})
    from app.db import SessionLocal
    from app.models import Setting
    with SessionLocal() as db:
        v = db.get(Setting, "ai_review").value
    assert (v["api_key"], v["gemini_api_key"], v["groq_api_key"], v["provider"]) == \
        ("sk-ant-aaaa1111", "AIza-bbbb2222", "gsk_cccc3333", "groq")
    assert not any(k.endswith("_set") for k in v)


def test_old_settings_without_provider(client, monkeypatch):
    # No "provider" key, like settings saved before this change.
    _enable(client, api_key="")
    assert "Add your free Google Gemini API key" in _run(client).json()["detail"]

    class Boom(Exception):
        pass

    def fake_anthropic(**kw):
        raise Boom(kw["api_key"])

    monkeypatch.setattr(ai_review.anthropic, "Anthropic", fake_anthropic)
    _enable(client, api_key="sk-ant-old")  # a saved Claude key keeps using Claude
    with pytest.raises(Boom, match="sk-ant-old"):
        _run(client)
