"""Bar CSVs from TradingView: Unix times, any timeframe, shared micro/full charts."""

from __future__ import annotations

import json
from datetime import datetime, timezone


def _inst(client, sym):
    return next(i for i in client.get("/api/instruments").json() if i["symbol_root"] == sym)


def _epoch(y, mo, d, h, mi):
    return int(datetime(y, mo, d, h, mi, tzinfo=timezone.utc).timestamp())


def _tv_csv(start: int, step: int, n: int, ms: bool = False, base=80.5) -> bytes:
    # TradingView "Download chart data": time,open,high,low,close (no volume column).
    rows = ["time,open,high,low,close"]
    for k in range(n):
        t = start + k * step
        rows.append(f"{t * 1000 if ms else t},{base},{base + 0.1:.2f},{base - 0.1:.2f},{base + 0.02:.2f}")
    return ("\n".join(rows) + "\n").encode()


def _import(client, inst, content, timeframe="auto", tz="America/New_York"):
    cfg = {"instrument_id": inst["id"], "timeframe": timeframe, "datetime_format": "auto",
           "file_timezone": tz,
           "column_map": {"timestamp": "time", "open": "open", "high": "high", "low": "low", "close": "close"}}
    return client.post("/api/bars/import", files={"file": ("NYMEX_CL1!, 1.csv", content, "text/csv")},
                       data={"config": json.dumps(cfg)})


def test_tradingview_unix_times_import_as_utc_and_detect_timeframe(client):
    cl = _inst(client, "CL")
    start = _epoch(2026, 12, 24, 7, 0)
    r = _import(client, cl, _tv_csv(start, 60, 120)).json()
    assert r["imported"] == 120 and r["failed"] == 0
    assert r["timeframe"] == "1m"
    assert r["first"].startswith("2026-12-24T07:00")  # file time zone ignored for Unix times
    assert "MCL" in r["shared_with"]
    again = _import(client, cl, _tv_csv(start, 60, 120)).json()
    assert again["imported"] == 0 and again["skipped"] == 120


def test_any_timeframe_and_milliseconds(client):
    es = _inst(client, "ES")
    hourly = _import(client, es, _tv_csv(_epoch(2026, 12, 1, 0, 0), 3600, 48, ms=True)).json()
    assert hourly["timeframe"] == "1h" and hourly["imported"] == 48
    daily = _import(client, es, _tv_csv(_epoch(2026, 11, 2, 0, 0), 86400, 20)).json()
    assert daily["timeframe"] == "1D"
    fifteen = _import(client, es, _tv_csv(_epoch(2026, 12, 3, 0, 0), 900, 10), timeframe="15m").json()
    assert fifteen["imported"] == 10
    cov = {(c["symbol"], c["timeframe"]) for c in client.get("/api/bars/coverage").json()}
    assert {("ES", "1h"), ("ES", "1D"), ("ES", "15m")} <= cov


def test_wrong_timeframe_choice_is_refused(client):
    es = _inst(client, "ES")
    r = _import(client, es, _tv_csv(_epoch(2026, 12, 1, 0, 0), 60, 30), timeframe="5m")
    assert r.status_code == 422 and "1m" in r.json()["detail"]
    assert client.get("/api/bars/coverage").json() == []


def test_full_size_bars_chart_a_micro_trade(client):
    acc = client.post("/api/accounts", json={"name": "TV", "currency": "USD"}).json()
    cl, mcl = _inst(client, "CL"), _inst(client, "MCL")
    # Own MCL bars only before the trade (like a partial Yahoo fetch)...
    _import(client, mcl, _tv_csv(_epoch(2026, 12, 24, 4, 50), 60, 8))
    # ...and full CL bars over the whole trade.
    _import(client, cl, _tv_csv(_epoch(2026, 12, 24, 5, 0), 60, 360))
    t = client.post("/api/trades/manual", json={
        "account_id": acc["id"], "instrument_id": mcl["id"], "direction": "short",
        "entries": [{"time": "2026-12-24T07:52:00Z", "price": "80.5", "quantity": "8"}],
        "exits": [{"time": "2026-12-24T08:51:00Z", "price": "80.55", "quantity": "8"}],
        "initial_stop": "80.7",
    }).json()
    r = client.get(f"/api/trades/{t['id']}/replay").json()
    assert r["symbol"] == "MCL" and r["bars_symbol"] == "CL"
    assert r["timeframe"] == "1m" and len(r["candles"]) > 200
    assert r["excursion"] is not None and r["excursion"]["bars"] >= 59


def test_excursions_ignore_coarse_bars(client):
    acc = client.post("/api/accounts", json={"name": "TV2", "currency": "USD"}).json()
    es = _inst(client, "ES")
    _import(client, es, _tv_csv(_epoch(2026, 12, 3, 13, 0), 900, 16, base=5000), timeframe="15m")
    t = client.post("/api/trades/manual", json={
        "account_id": acc["id"], "instrument_id": es["id"], "direction": "long",
        "entries": [{"time": "2026-12-03T14:05:00Z", "price": "5000", "quantity": "1"}],
        "exits": [{"time": "2026-12-03T14:40:00Z", "price": "5000.1", "quantity": "1"}],
    }).json()
    r = client.get(f"/api/trades/{t['id']}/replay").json()
    assert r["timeframe"] == "15m" and r["candles"]  # the chart still shows them
    assert r["excursion"] is None                    # but MAE/MFE needs 5m or finer
