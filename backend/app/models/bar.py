"""OHLCV bars imported from the charting platform (Phase 7: MAE/MFE + replay)."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from sqlalchemy import ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, DemoMixin
from app.types import DecimalText, UTCDateTime

# Any chart timeframe a CSV export can have (TradingView names in brackets are
# "1", "5", "60", "240", "1D"...). The replay uses the finest one that covers a trade.
TIMEFRAMES = {
    "1s": 1, "5s": 5, "10s": 10, "15s": 15, "30s": 30,
    "1m": 60, "2m": 120, "3m": 180, "5m": 300, "10m": 600, "15m": 900, "30m": 1800, "45m": 2700,
    "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "1D": 86400, "1W": 604800,
}


class Bar(Base, DemoMixin):
    __tablename__ = "bars"
    __table_args__ = (
        UniqueConstraint("instrument_id", "timeframe", "ts", name="uq_bars_inst_tf_ts"),
        Index("ix_bars_lookup", "instrument_id", "timeframe", "ts"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    instrument_id: Mapped[int] = mapped_column(
        ForeignKey("instruments.id", ondelete="CASCADE"), nullable=False
    )
    timeframe: Mapped[str] = mapped_column(String, nullable=False)  # a TIMEFRAMES key
    ts: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)  # bar open, UTC
    open: Mapped[Decimal] = mapped_column(DecimalText, nullable=False)
    high: Mapped[Decimal] = mapped_column(DecimalText, nullable=False)
    low: Mapped[Decimal] = mapped_column(DecimalText, nullable=False)
    close: Mapped[Decimal] = mapped_column(DecimalText, nullable=False)
    volume: Mapped[Decimal | None] = mapped_column(DecimalText, nullable=True)
    # Where the bar came from: "import" (CSV), "yahoo" (delayed, continuous
    # front-month contract) or "demo".
    source: Mapped[str] = mapped_column(String, nullable=False, default="import", server_default="import")
