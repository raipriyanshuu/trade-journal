"""OHLCV bar import (CSV from the charting platform) and lookups."""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.importing import _rows, parse_decimal, parse_dt
from app.core.market_data import get_config, yahoo_symbol
from app.models import Bar, Instrument
from app.models.bar import TIMEFRAMES


def related_instruments(db: Session, instrument: Instrument) -> list[Instrument]:
    """Contracts that trade on the same price chart: micro and full size (MCL/CL,
    MES/ES, GOLDM/GOLD...) or roots mapped to the same Yahoo ticker. Bars for one
    of them can draw the replay of the other."""
    root = instrument.symbol_root.upper()
    md = get_config(db)
    mine = yahoo_symbol(md, instrument)
    out = []
    for other in db.scalars(select(Instrument).where(Instrument.id != instrument.id)):
        o = other.symbol_root.upper()
        if o in ("M" + root, root + "M") or root in ("M" + o, o + "M") or (
            mine and yahoo_symbol(md, other) == mine
        ):
            out.append(other)
    return out


def detect_timeframe(stamps: list[datetime]) -> str | None:
    """The most common gap between consecutive bars, as a TIMEFRAMES key."""
    ordered = sorted(set(stamps))
    gaps = Counter(int((b - a).total_seconds()) for a, b in zip(ordered, ordered[1:]))
    if not gaps:
        return None
    secs = gaps.most_common(1)[0][0]
    return next((tf for tf, n in TIMEFRAMES.items() if n == secs), None)


def _label(secs: int) -> str:
    for unit, n in (("d", 86400), ("h", 3600), ("m", 60)):
        if secs >= n and secs % n == 0:
            return f"{secs // n}{unit}"
    return f"{secs}s"


def import_bars(db: Session, *, content: bytes, config: dict) -> dict:
    """Import a CSV of bars. Existing (instrument, timeframe, ts) rows are skipped.

    config: instrument_id, timeframe (a TIMEFRAMES key or "auto" = read it from the
    gaps between bars), column_map {timestamp, open, high, low, close, volume?},
    datetime_format, file_timezone, delimiter?. Times may also be Unix seconds or
    milliseconds (TradingView's export), which are always UTC.
    """
    instrument_id = int(config["instrument_id"])
    instrument = db.get(Instrument, instrument_id)
    if instrument is None:
        raise ValueError("Unknown instrument")
    timeframe = config.get("timeframe") or "auto"
    if timeframe != "auto" and timeframe not in TIMEFRAMES:
        raise ValueError(f"timeframe must be 'auto' or one of {list(TIMEFRAMES)}")
    cmap = config.get("column_map", {})
    dt_fmt = config.get("datetime_format", "auto")
    tz = config.get("file_timezone", "UTC")

    _, rows = _rows(content, config.get("delimiter"))
    if not cmap.get("timestamp"):
        raise ValueError("Pick the column that holds the bar time.")

    def col(row, field):
        h = cmap.get(field)
        return (row.get(h) or "") if h else ""

    read = failed = 0
    errors: list[str] = []
    parsed = []
    for row in rows:
        read += 1
        raw = str(col(row, "timestamp")).strip()
        ts = parse_dt(raw, dt_fmt, tz)
        o, h, l, c = (parse_decimal(col(row, k)) for k in ("open", "high", "low", "close"))
        if ts is None or None in (o, h, l, c):
            failed += 1
            if len(errors) < 20:
                why = f"couldn't read the time '{raw[:40]}'" if ts is None else "missing open/high/low/close"
                errors.append(f"Row {read}: {why}")
            continue
        parsed.append((ts, o, h, l, c, parse_decimal(col(row, "volume"))))

    detected = detect_timeframe([p[0] for p in parsed]) if len(parsed) > 1 else None
    if timeframe == "auto":
        if detected is None:
            if not parsed:
                raise ValueError("No rows could be read. " + (errors[0] if errors else "The file is empty."))
            raise ValueError("Couldn't tell the timeframe from the file. Pick it from the list.")
        timeframe = detected
    elif detected and detected != timeframe:
        raise ValueError(f"These bars are {detected} apart, not {timeframe}. Pick {detected} (or Auto).")
    elif not detected and len(parsed) > 1:
        ordered = sorted({p[0] for p in parsed})
        gaps = Counter(int((b - a).total_seconds()) for a, b in zip(ordered, ordered[1:]))
        secs = gaps.most_common(1)[0][0]
        if secs != TIMEFRAMES[timeframe]:
            raise ValueError(f"These bars are {_label(secs)} apart, not {timeframe}.")

    existing = set(
        db.scalars(
            select(Bar.ts).where(Bar.instrument_id == instrument_id, Bar.timeframe == timeframe)
        )
    )
    imported = skipped = 0
    for ts, o, h, l, c, v in parsed:
        if ts in existing:
            skipped += 1
            continue
        existing.add(ts)
        db.add(Bar(instrument_id=instrument_id, timeframe=timeframe, ts=ts, open=o,
                   high=max(o, h, l, c), low=min(o, h, l, c), close=c, volume=v))
        imported += 1
        if imported % 2000 == 0:
            db.flush()
    db.commit()
    stamps = [p[0] for p in parsed]
    return {"rows_read": read, "imported": imported, "skipped": skipped,
            "failed": failed, "errors": errors, "timeframe": timeframe,
            "symbol": instrument.symbol_root,
            "first": min(stamps).isoformat() if stamps else None,
            "last": max(stamps).isoformat() if stamps else None,
            "shared_with": [i.symbol_root for i in related_instruments(db, instrument)]}


def coverage(db: Session) -> list[dict]:
    rows = db.execute(
        select(Bar.instrument_id, Bar.timeframe, func.count(Bar.id), func.min(Bar.ts), func.max(Bar.ts))
        .group_by(Bar.instrument_id, Bar.timeframe)
    ).all()
    instruments = {i.id: i.symbol_root for i in db.scalars(select(Instrument))}
    out = []
    for inst_id, tf, n, first, last in rows:
        out.append({
            "instrument_id": inst_id, "symbol": instruments.get(inst_id, "?"), "timeframe": tf,
            "bars": n, "first": first.isoformat() if first else None,
            "last": last.isoformat() if last else None,
        })
    return out


def delete_bars(db: Session, instrument_id: int, timeframe: str) -> int:
    n = 0
    for b in db.scalars(select(Bar).where(Bar.instrument_id == instrument_id, Bar.timeframe == timeframe)):
        db.delete(b)
        n += 1
    db.commit()
    return n


def bars_between(
    db: Session, instrument_id: int, start: datetime, end: datetime, *,
    focus: tuple[datetime, datetime] | None = None, max_secs: int | None = None,
) -> tuple[str | None, list[Bar]]:
    """Bars overlapping [start, end] from the best stored chart.

    A bar starting at ts covers [ts, ts + tf); it overlaps the window when
    ts <= end and ts + tf > start. Charts of the instrument itself and of related
    contracts (micro/full size) at every stored timeframe are compared: one that
    covers the trade itself (``focus``, default the whole window) wins, then the
    finest timeframe that covers most of the window, then the instrument's own bars.
    """
    inst = db.get(Instrument, instrument_id)
    ids = [instrument_id] + ([i.id for i in related_instruments(db, inst)] if inst else [])
    tfs = {tf: n for tf, n in TIMEFRAMES.items() if max_secs is None or n <= max_secs}
    if not tfs:
        return None, []
    longest = max(tfs.values())
    combos = db.execute(
        select(Bar.instrument_id, Bar.timeframe).distinct().where(
            Bar.instrument_id.in_(ids), Bar.timeframe.in_(list(tfs)),
            Bar.ts <= end, Bar.ts > start - timedelta(seconds=longest),
        )
    ).all()
    f_start, f_end = focus or (start, end)
    span = max((end - start).total_seconds(), 1.0)
    options = []
    for inst_id, tf in combos:
        secs = tfs[tf]
        step = timedelta(seconds=secs)
        bars = list(db.scalars(
            select(Bar).where(
                Bar.instrument_id == inst_id, Bar.timeframe == tf,
                Bar.ts <= end, Bar.ts > start - step,
            ).order_by(Bar.ts)
        ))
        if not bars:
            continue

        def has(moment, bars=bars, step=step):
            return any(b.ts <= moment < b.ts + step for b in bars) or (
                bars[0].ts <= moment <= bars[-1].ts + step)

        covers = has(f_start) and has(f_end)
        seen = sum(
            (min(b.ts + step, end) - max(b.ts, start)).total_seconds() for b in bars
        )
        options.append({"tf": tf, "secs": secs, "bars": bars, "covers": covers,
                        "coverage": min(seen / span, 1.0), "own": inst_id == instrument_id})
    if not options:
        return None, []
    pool = [o for o in options if o["covers"]] or options
    best = max(o["coverage"] for o in pool)
    pool = [o for o in pool if o["coverage"] >= best * 0.5]
    pick = min(pool, key=lambda o: (o["secs"], not o["own"]))
    return pick["tf"], pick["bars"]
