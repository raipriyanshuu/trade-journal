"""'Why I took it' field: set when logging, editable, kept on rebuild, on missed trades too."""

from __future__ import annotations


def _inst(client, symbol):
    return next(i for i in client.get("/api/instruments").json() if i["symbol_root"] == symbol)


def test_rationale_logged_edited_and_kept_on_rebuild(client):
    acc = client.post("/api/accounts", json={"name": "A1"}).json()
    es = _inst(client, "ES")
    r = client.post("/api/trades/manual", json={
        "account_id": acc["id"], "instrument_id": es["id"], "direction": "long",
        "entries": [{"time": "2026-11-03T15:00:00Z", "price": "5000", "quantity": "1"}],
        "exits": [{"time": "2026-11-03T15:05:00Z", "price": "5004", "quantity": "1"}],
        "rationale": "Held VAL twice; wrong below 4995",
    })
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["rationale"] == "Held VAL twice; wrong below 4995"
    assert client.get("/api/trades").json()[0]["rationale"] == t["rationale"]

    client.patch(f"/api/trades/{t['id']}", json={"rationale": "Edited"})
    # An unrelated edit doesn't clear it.
    client.patch(f"/api/trades/{t['id']}", json={"notes": "n"})
    assert client.get(f"/api/trades/{t['id']}").json()["rationale"] == "Edited"

    ex = next(e for e in client.get(f"/api/trades/{t['id']}").json()["executions"] if e["side"] == "sell")
    client.patch(f"/api/executions/{ex['id']}", json={"timestamp": ex["timestamp"].replace("Z", "+00:00")})
    assert client.get("/api/trades").json()[0]["rationale"] == "Edited"


def test_rationale_on_missed_trade(client):
    acc = client.post("/api/accounts", json={"name": "A1"}).json()
    r = client.post("/api/trades/missed", json={
        "account_id": acc["id"], "instrument_id": _inst(client, "ES")["id"], "direction": "short",
        "time": "2026-11-03T15:00:00Z", "rationale": "Rejection at VAH",
    })
    assert r.status_code == 201, r.text
    assert r.json()["rationale"] == "Rejection at VAH"
