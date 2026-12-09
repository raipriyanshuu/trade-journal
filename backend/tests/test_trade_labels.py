"""'Take this again?' and the one-word Tag: set, edited, filtered, kept on rebuild."""

from __future__ import annotations


def _inst(client, symbol):
    return next(i for i in client.get("/api/instruments").json() if i["symbol_root"] == symbol)


def _trade(client, acc, minute, **extra):
    r = client.post("/api/trades/manual", json={
        "account_id": acc["id"], "instrument_id": _inst(client, "ES")["id"], "direction": "long",
        "entries": [{"time": f"2026-11-03T15:{minute:02d}:00Z", "price": "5000", "quantity": "1"}],
        "exits": [{"time": f"2026-11-03T15:{minute + 1:02d}:00Z", "price": "5004", "quantity": "1"}],
        **extra,
    })
    assert r.status_code == 201, r.text
    return r.json()


def test_set_edit_filter_and_keep_on_rebuild(client):
    acc = client.post("/api/accounts", json={"name": "A1"}).json()
    a = _trade(client, acc, 0, take_again="yes", key_tag="  #CPI ")
    assert a["take_again"] == "yes" and a["key_tag"] == "CPI"
    # Same tag typed in another case reuses the spelling already in use.
    b = _trade(client, acc, 10, take_again="refine", key_tag="cpi")
    assert b["key_tag"] == "CPI"
    c = _trade(client, acc, 20, key_tag="Delta  flip")
    assert c["key_tag"] == "Delta flip" and c["take_again"] is None

    ids = lambda **q: {t["id"] for t in client.get("/api/trades", params=q).json()}
    assert ids(key_tag="cpi") == {a["id"], b["id"]}
    assert ids(key_tag="__none") == set()
    assert ids(take_again="refine") == {b["id"]}
    assert ids(take_again="__none") == {c["id"]}

    tags = client.get("/api/trades/key-tags").json()
    assert tags == [{"tag": "CPI", "count": 2}, {"tag": "Delta flip", "count": 1}]

    # Edit and clear; an unrelated edit keeps them.
    assert client.patch(f"/api/trades/{c['id']}", json={"take_again": "no", "key_tag": "NFP"}).json()["key_tag"] == "NFP"
    client.patch(f"/api/trades/{c['id']}", json={"notes": "n"})
    got = client.get(f"/api/trades/{c['id']}").json()
    assert got["take_again"] == "no" and got["key_tag"] == "NFP"
    assert client.patch(f"/api/trades/{b['id']}", json={"key_tag": "", "take_again": None}).json()["key_tag"] is None

    # Rebuild (trade ids change) keeps both.
    ex = next(e for e in client.get(f"/api/trades/{a['id']}").json()["executions"] if e["side"] == "sell")
    client.patch(f"/api/executions/{ex['id']}", json={"timestamp": ex["timestamp"].replace("Z", "+00:00")})
    rows = client.get("/api/trades", params={"key_tag": "CPI"}).json()
    assert len(rows) == 1 and rows[0]["take_again"] == "yes"


def test_bad_values_rejected_and_missed_trade(client):
    acc = client.post("/api/accounts", json={"name": "A1"}).json()
    t = _trade(client, acc, 0)
    assert client.patch(f"/api/trades/{t['id']}", json={"take_again": "maybe"}).status_code == 422
    assert client.patch(f"/api/trades/{t['id']}", json={"key_tag": "x" * 31}).status_code == 422
    r = client.post("/api/trades/missed", json={
        "account_id": acc["id"], "instrument_id": _inst(client, "ES")["id"], "direction": "short",
        "time": "2026-11-03T16:00:00Z", "take_again": "refine", "key_tag": "Retest",
    })
    assert r.status_code == 201, r.text
    assert r.json()["take_again"] == "refine" and r.json()["key_tag"] == "Retest"
