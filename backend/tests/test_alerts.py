from fastapi.testclient import TestClient

from main import app

client = TestClient(app, base_url="http://127.0.0.1")


def test_alert_roundtrip_sound_repeat_trigger_count():
    alert = {
        "id": "al_test_1",
        "symbol": "EURUSD",
        "price": 1.12345,
        "condition": "CROSSING_UP",
        "note": "tp-test",
        "active": True,
        "triggered": False,
        "sound_enabled": False,
        "repeat_limit": 3,
        "trigger_count": 0,
    }
    resp = client.post("/api/alerts", json=alert)
    assert resp.status_code == 200
    data = resp.json()
    assert data["sound_enabled"] is False
    assert data["repeat_limit"] == 3
    assert data["trigger_count"] == 0

    # update: count incremented mid-repeat — must persist
    data["trigger_count"] = 2
    resp = client.post("/api/alerts", json=data)
    assert resp.status_code == 200
    assert resp.json()["trigger_count"] == 2

    got = client.get("/api/alerts", params={"symbol": "EURUSD"}).json()
    row = next(a for a in got if a["id"] == "al_test_1")
    assert row["sound_enabled"] is False
    assert row["repeat_limit"] == 3
    assert row["trigger_count"] == 2
