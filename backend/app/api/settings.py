"""Key-value settings endpoints.

AI API keys (ai_review.api_key for Claude, gemini_api_key, groq_api_key) are
never sent back in full: reads return a masked value, and writing the masked
value back keeps the stored key.
"""

from __future__ import annotations

import copy
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ai_review import KEY_FIELDS, AIReviewError, list_models
from app.db import get_db
from app.models import Setting

router = APIRouter(prefix="/api/settings", tags=["settings"])

MASK_PREFIX = "••••"


def _mask(key: str) -> str:
    return f"{MASK_PREFIX}{key[-4:]}" if key else ""


def _public(db: Session) -> dict[str, Any]:
    out = {s.key: copy.deepcopy(s.value) for s in db.scalars(select(Setting))}
    ai = out.get("ai_review")
    if isinstance(ai, dict):
        for f in KEY_FIELDS:
            ai[f"{f}_set"] = bool(ai.get(f))
            ai[f] = _mask(ai.get(f) or "")
    return out


@router.get("")
def get_settings(db: Session = Depends(get_db)) -> dict[str, Any]:
    return _public(db)


@router.put("")
def update_settings(payload: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    for key, value in payload.items():
        setting = db.get(Setting, key)
        if key == "ai_review" and isinstance(value, dict):
            value = dict(value)
            old = setting.value if setting and isinstance(setting.value, dict) else {}
            for f in KEY_FIELDS:
                value.pop(f"{f}_set", None)
                submitted = value.get(f) or ""
                if submitted.startswith(MASK_PREFIX):
                    value[f] = old.get(f, "")
        if setting is None:
            db.add(Setting(key=key, value=value))
        else:
            setting.value = value
    db.commit()
    return _public(db)


@router.get("/ai-models")
def ai_models(provider: str, db: Session = Depends(get_db)) -> list[str]:
    """Models the saved Gemini / Groq key can use (best default first)."""
    s = db.get(Setting, "ai_review")
    try:
        return list_models(provider, s.value if s and isinstance(s.value, dict) else {})
    except AIReviewError as exc:
        raise HTTPException(400, str(exc))
