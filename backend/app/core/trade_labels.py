"""'Take this again?' and the one-word trade Tag (CPI, NFP, Pullback, ...)."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Trade

TAKE_AGAIN = ("yes", "no", "refine")  # refine = "with some refinements"
NO_VALUE = "__none"  # filter value: trades with nothing set
KEY_TAG_MAX = 30


def check_take_again(value: str | None) -> str | None:
    if value in (None, ""):
        return None
    if value not in TAKE_AGAIN:
        raise HTTPException(422, "take_again must be 'yes', 'no' or 'refine'")
    return value


def normalize_key_tag(db: Session, raw: str | None, exclude_id: int | None = None) -> str | None:
    """Trim it, drop a leading '#', and reuse the spelling already in use (cpi -> CPI)."""
    if raw is None:
        return None
    tag = " ".join(raw.strip().lstrip("#").split())
    if not tag:
        return None
    if len(tag) > KEY_TAG_MAX:
        raise HTTPException(422, f"Tag must be at most {KEY_TAG_MAX} characters")
    stmt = select(Trade.key_tag).where(func.lower(Trade.key_tag) == tag.lower())
    if exclude_id is not None:
        stmt = stmt.where(Trade.id != exclude_id)
    existing = db.scalars(stmt.limit(1)).first()
    return existing or tag


def where_take_again(stmt, value: str | None):
    if not value:
        return stmt
    if value == NO_VALUE:
        return stmt.where(Trade.take_again.is_(None))
    return stmt.where(Trade.take_again == value)


def where_key_tag(stmt, value: str | None):
    if not value:
        return stmt
    if value == NO_VALUE:
        return stmt.where(Trade.key_tag.is_(None))
    return stmt.where(func.lower(Trade.key_tag) == value.strip().lstrip("#").lower())
