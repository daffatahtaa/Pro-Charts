"""Outside simulation mode, missing data is reported as missing - never invented."""
import pytest
from fastapi.testclient import TestClient

import cache_service as cache_module
import main as app_main
import mt5_service as mt5_module
from fake_mt5 import FakeMT5
from models import ModifyPositionRequest, PlaceOrderRequest
from mt5_service import MT5Service

# The fake broker does not offer EURUSD under any name.
MISSING = "EURUSD"


def use(monkeypatch, service):
    monkeypatch.setattr(app_main, "mt5_service", service)
    monkeypatch.setattr(cache_module, "mt5_service", service)
    return service


@pytest.fixture
def fake(monkeypatch):
    fake = FakeMT5()
    monkeypatch.setattr(mt5_module, "mt5", fake)
    monkeypatch.setattr(mt5_module, "MT5_IMPORTED", True)
    monkeypatch.setattr(mt5_module, "_find_mt5_hwnds", lambda: [])
    return fake


@pytest.fixture
def live(fake, monkeypatch):
    service = MT5Service(provider="mt5")
    assert service.initialize()
    return use(monkeypatch, service)


@pytest.fixture
def offline(fake, monkeypatch):
    fake.initialize = lambda *a, **k: False
    service = MT5Service(provider="mt5")
    assert not service.initialize()
    return use(monkeypatch, service)


def assert_no_prices(service, symbol):
    assert service.get_live_tick_and_candle(symbol, "15m") is None
    assert service.get_tick_snapshot(symbol) is None
    assert service.fetch_latest_candles(symbol, "15m", 50) == []
    assert service.fetch_candles_before(symbol, "15m", 1_700_000_000_000, 50) == []
    assert service.fetch_candles_range(symbol, "15m", 1_700_000_000_000, 1_700_009_000_000) == []
    assert service.fetch_earliest_candles(symbol, "15m", 50) == []


def test_symbol_the_broker_does_not_have_is_unavailable(live):
    assert_no_prices(live, MISSING)


def test_known_symbol_still_streams(live):
    tick = live.get_live_tick_and_candle("GOLD", "15m")
    assert tick["bid"] == 3675.0 and tick["candle"]["close"] == 3675.0
    assert live.get_tick_snapshot("GOLD")["bid"] == 3675.0


def test_terminal_offline_means_no_prices_and_no_account(offline):
    assert_no_prices(offline, "GOLD")
    state = offline.get_account_and_positions()
    assert state["account"]["login"] == 0 and state["account"]["balance"] == 0
    assert state["positions"] == [] and state["orders"] == []
    assert offline.get_symbols() == []
    assert offline.get_connection_status()["mode"] == "offline"


def test_terminal_offline_never_fakes_a_fill(offline):
    order = offline.place_order(PlaceOrderRequest(symbol="GOLD", side="BUY", volume=0.01))
    modify = offline.modify_position_sltp(ModifyPositionRequest(ticket=1, symbol="GOLD"))
    for result in (order, modify, offline.close_position(1), offline.cancel_pending_order(1)):
        assert result["success"] is False
        assert "not connected" in result["message"]


def test_ticks_endpoint_omits_unavailable_symbols(live):
    res = TestClient(app_main.app).get(f"/api/mt5/ticks?symbols={MISSING},GOLD")
    assert [t["symbol"] for t in res.json()] == ["GOLD"]


def test_candles_endpoint_is_empty_for_unavailable_symbols(live):
    res = TestClient(app_main.app).get(f"/api/mt5/candles?symbol={MISSING}&tf=15m&limit=50")
    assert res.json()["candles"] == []


def test_simulation_is_labelled(monkeypatch):
    status = use(monkeypatch, MT5Service(provider="sim")).get_connection_status()
    assert status["mode"] == "sim" and status["server"] == "Simulated"


def test_simulated_candles_are_served_but_never_cached():
    client = TestClient(app_main.app)
    for url in (
        "/api/mt5/candles?symbol=EURUSD&tf=15m&limit=50",
        "/api/mt5/candles?symbol=EURUSD&tf=15m&limit=50&before_ts=1700000000000",
        "/api/mt5/candles/window?symbol=EURUSD&tf=15m&center_ts=1700000000000",
        "/api/mt5/candles/earliest?symbol=EURUSD&tf=15m&limit=50",
    ):
        assert client.get(url).json()["candles"], url
    app_main.cache_service.upsert_candles(
        "EURUSD", "15m", [{"timestamp": 1, "open": 1, "high": 1, "low": 1, "close": 1}]
    )
    assert app_main.cache_service.get_total_cached_candles() == 0
