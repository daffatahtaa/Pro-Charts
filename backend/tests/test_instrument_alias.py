"""One instrument under the several names brokers give it: saved work follows the name in use."""
import pytest
from fastapi.testclient import TestClient

from main import app
from symbols import instrument_key

client = TestClient(app, base_url="http://127.0.0.1")


@pytest.mark.parametrize(
    "a,b",
    [("XAUUSD", "GOLD"), ("GOLD", "XAUUSDm"), ("XAUUSD.pro", "GOLD"), ("US30", "#US30"), ("EURUSD", "EURUSDm")],
)
def test_the_names_of_one_instrument_share_a_key(a, b):
    assert instrument_key(a) == instrument_key(b)


@pytest.mark.parametrize(
    "a,b",
    [("EURUSD", "GBPUSD"), ("XAUUSD", "XAGUSD"), ("GOLD", "GOLD.N"), ("GOLD365", "GOLD")],
)
def test_other_instruments_do_not(a, b):
    assert instrument_key(a) != instrument_key(b)


def drawing(id_, symbol):
    return {
        "id": id_, "symbol": symbol, "timeframe": "15m", "name": "segment",
        "points": [{"value": 1.0}], "styles": {}, "extendData": {}, "locked": False, "visible": True,
    }


def alert(id_, symbol):
    return {
        "id": id_, "symbol": symbol, "price": 2700.0, "condition": "CROSSING_UP", "note": "",
        "active": True, "triggered": False, "sound_enabled": False, "repeat_limit": 1, "trigger_count": 0,
    }


def test_drawings_saved_under_one_name_show_under_another():
    for name in ("XAUUSD", "GOLD", "EURUSD"):
        client.delete(f"/api/drawings?symbol={name}")
    client.post("/api/drawings", json=drawing("alias_d1", "XAUUSD"))
    client.post("/api/drawings", json=drawing("alias_other", "EURUSD"))

    got = client.get("/api/drawings?symbol=GOLD").json()
    assert [(d["id"], d["symbol"]) for d in got] == [("alias_d1", "GOLD")]

    # A new drawing under the name in use sorts after the old one, and both show under either name.
    client.post("/api/drawings", json=drawing("alias_d2", "GOLD"))
    assert [d["id"] for d in client.get("/api/drawings?symbol=XAUUSD").json()] == ["alias_d1", "alias_d2"]

    # Clearing the chart clears the instrument, not another one.
    client.delete("/api/drawings?symbol=GOLD")
    assert client.get("/api/drawings?symbol=XAUUSD").json() == []
    assert [d["id"] for d in client.get("/api/drawings?symbol=EURUSD").json()] == ["alias_other"]
    client.delete("/api/drawings?symbol=EURUSD")


def test_alerts_saved_under_one_name_show_under_another():
    client.post("/api/alerts", json=alert("alias_a1", "XAUUSD"))
    client.post("/api/alerts", json=alert("alias_a2", "EURUSD"))
    try:
        mine = client.get("/api/alerts?symbol=GOLD").json()
        assert [(a["id"], a["symbol"]) for a in mine] == [("alias_a1", "GOLD")]
        # The list of every alert is as saved.
        assert {a["id"]: a["symbol"] for a in client.get("/api/alerts").json()}["alias_a1"] == "XAUUSD"
    finally:
        for id_ in ("alias_a1", "alias_a2"):
            client.delete(f"/api/alerts/{id_}")
