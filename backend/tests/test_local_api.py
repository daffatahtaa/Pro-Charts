"""Only the app itself may use this API from a browser, and passwords stay out of the database."""
import os

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import backtest_service
import main as app_main
from cache_service import CacheService

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
APP = "http://127.0.0.1:8000"
FOREIGN = ["https://example.com", "null", "http://localhost:3000", "http://127.0.0.1.example.com:8000"]
WRITES = [
    ("post", "/api/alerts"),
    ("post", "/api/mt5/trade/order"),
    ("post", "/api/mt5/trade/bulk/close"),
    ("post", "/api/mt5/algo"),
    ("put", "/api/state"),
    ("delete", "/api/drawings?symbol=XAUUSD"),
]


def client(base_url=APP):
    return TestClient(app_main.app, base_url=base_url)


@pytest.mark.parametrize("origin", FOREIGN)
def test_writes_from_another_origin_are_refused(origin):
    for method, url in WRITES:
        res = client().request(method, url, json={}, headers={"Origin": origin})
        assert res.status_code == 403, (method, url)


def test_a_refused_request_never_reaches_the_handler():
    alert = {"id": "foreign", "symbol": "XAUUSD", "price": 1.0}
    client().post("/api/alerts", json=alert, headers={"Origin": "https://example.com"})
    assert [a["id"] for a in client().get("/api/alerts").json() if a["id"] == "foreign"] == []


@pytest.mark.parametrize("base_url", [APP, "http://localhost:5173", "http://127.0.0.1:5273"])
def test_the_apps_own_origin_is_accepted(base_url):
    alert = {"id": f"own-{base_url[-4:]}", "symbol": "XAUUSD", "price": 1.0}
    res = client(base_url).post("/api/alerts", json=alert, headers={"Origin": base_url})
    assert res.status_code == 200
    assert client(base_url).delete(f"/api/alerts/{alert['id']}").status_code == 200  # no Origin


def test_no_cross_origin_access_is_granted():
    headers = {"Origin": "https://example.com", "Access-Control-Request-Method": "POST"}
    for res in (
        client().get("/api/mt5/status", headers=headers),
        client().options("/api/mt5/trade/order", headers=headers),
    ):
        assert "access-control-allow-origin" not in res.headers


@pytest.mark.parametrize("base_url", ["http://192.168.1.10:8000", "http://example.com:8000"])
def test_other_host_names_are_refused(base_url):
    assert client(base_url).get("/api/mt5/status").status_code == 400


def test_stream_socket_from_another_origin_is_closed():
    with pytest.raises(WebSocketDisconnect) as closed:
        with client().websocket_connect(
            "ws://127.0.0.1:8000/ws/stream", headers={"origin": "https://example.com"}
        ) as socket:
            socket.receive_json()
    assert closed.value.code == 1008


def test_stream_socket_from_the_app_works():
    with client().websocket_connect("ws://127.0.0.1:8000/ws/stream", headers={"origin": APP}) as socket:
        assert socket.receive_json()


def test_backtest_session_id_cannot_leave_the_reports_folder(tmp_path, monkeypatch):
    reports = tmp_path / "a" / "b" / "reports"
    reports.mkdir(parents=True)
    monkeypatch.setattr(backtest_service, "BACKTESTS_DIR", str(reports))
    body = {"session_id": "x/../../../escape", "symbol": "XAUUSD", "timeframe": "15m", "trades": []}
    assert client().post("/api/backtest/sync", json=body).status_code == 200
    written = sorted(p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob("*") if p.is_file())
    assert written == [
        "a/b/reports/latest_backtest.json",
        "a/b/reports/latest_report.md",
        "a/b/reports/session_xescape.json",
    ]


def test_launch_scripts_serve_on_loopback_only():
    for script in ("start-dev.bat", os.path.join(".github", "workflows", "pr.yml")):
        with open(os.path.join(ROOT, script), encoding="utf-8") as handle:
            text = handle.read()
        assert "0.0.0.0" not in text and "127.0.0.1" in text, script


@pytest.fixture
def cache(tmp_path):
    service = CacheService(str(tmp_path / "market_cache.duckdb"))
    yield service
    service.close()


def column(cache):
    return cache.conn.execute("SELECT login, password FROM saved_mt5_accounts ORDER BY login").fetchall()


def add_old_account(cache, login, password):
    cache.conn.execute(
        "INSERT INTO saved_mt5_accounts (login, password, server, updated_at) VALUES (?, ?, 'Broker-Demo', 1)",
        (login, password),
    )


def test_saved_passwords_go_to_the_system_keyring(cache, keyring_store):
    assert cache.upsert_saved_account(1000, "test-pass", "Broker-Demo") is True
    assert column(cache) == [(1000, "")]
    assert cache.get_saved_account_password(1000) == ("test-pass", "Broker-Demo")
    assert cache.get_saved_accounts()[0]["has_saved_password"] is True
    cache.delete_saved_account(1000)
    assert keyring_store.store == {}


def test_passwords_in_an_old_database_move_to_the_keyring(cache, keyring_store):
    add_old_account(cache, 1000, "old-pass")
    cache.migrate_saved_passwords()
    assert column(cache) == [(1000, "")]
    assert cache.get_saved_account_password(1000) == ("old-pass", "Broker-Demo")


def test_without_a_keyring_no_new_password_is_stored(cache):
    # conftest configures the null keyring, which accepts writes and keeps nothing.
    assert cache.upsert_saved_account(1000, "test-pass", "Broker-Demo") is False
    assert column(cache) == [(1000, "")]
    assert cache.get_saved_account_password(1000) is None
    assert cache.get_saved_accounts()[0]["has_saved_password"] is False


def test_without_a_keyring_an_old_password_is_not_destroyed(cache):
    add_old_account(cache, 2000, "old-pass")
    cache.migrate_saved_passwords()
    cache.upsert_saved_account(2000, "old-pass", "Broker-Demo")
    assert column(cache) == [(2000, "old-pass")]
    cache.upsert_saved_account(2000, "changed-pass", "Broker-Demo")
    assert column(cache) == [(2000, "")]


def test_login_says_when_the_password_could_not_be_saved(live):
    body = {"login": 1000, "password": "test-pass", "server": "Broker-Demo", "save_account": True}
    res = client().post("/api/mt5/login", json=body).json()
    assert res["success"] is True
    assert "not saved" in res["message"]
