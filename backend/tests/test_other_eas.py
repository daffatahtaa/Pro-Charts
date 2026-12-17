"""The app shares the terminal with other Expert Advisors and must leave them alone."""
import pytest
from fastapi.testclient import TestClient

import main as app_main
from conftest import use
from fake_mt5 import make_position
from models import PlaceOrderRequest
from mt5_service import MT5Service

CHART_PROFILE = "﻿<chart>\r\nsymbol=GOLD\r\n<expert>\r\nname=AnotherEA\r\n</expert>\r\n</chart>\r\n"
ORDER = PlaceOrderRequest(symbol="GOLD", side="BUY", volume=0.01)
APP, MANUAL, OTHER_EA, EA_WITHOUT_MAGIC = 1, 2, 3, 4
EXPERT = 3  # POSITION_REASON_EXPERT: opened by a program, which is also true of this app's orders


@pytest.fixture
def toggles(monkeypatch):
    """Record attempts to switch Algo Trading on."""
    calls = []
    monkeypatch.setattr(
        MT5Service,
        "enable_algo_trading",
        lambda self: calls.append(1) or {"algo_trading_enabled": False, "message": ""},
    )
    return calls


@pytest.fixture
def account_with_positions(fake, live):
    fake.positions = [
        make_position(APP, "GOLD", magic=202611, reason=EXPERT),
        make_position(MANUAL, "GOLD"),
        make_position(OTHER_EA, "GOLD", magic=777, reason=EXPERT),
        make_position(EA_WITHOUT_MAGIC, "GOLD", reason=EXPERT),
    ]
    return live


def client():
    return TestClient(app_main.app, base_url="http://127.0.0.1")


def test_chart_profiles_of_the_terminal_are_never_touched(fake, live, tmp_path):
    charts = tmp_path / "MQL5" / "Profiles" / "Charts" / "Default"
    charts.mkdir(parents=True)
    profile = charts / "chart01.chr"
    profile.write_bytes(CHART_PROFILE.encode("utf-16-le"))
    before = profile.read_bytes()
    fake.data_path = str(tmp_path)

    live.initialize()
    assert live.login_account(1000, "test-pass", "Broker-Demo")["success"]
    assert live.place_order(ORDER)["success"]
    assert client().post("/api/mt5/algo").status_code == 200
    assert profile.read_bytes() == before


def test_startup_login_and_orders_never_switch_algo_trading_on(fake, monkeypatch, toggles):
    fake.trade_allowed = False
    service = use(monkeypatch, MT5Service(provider="mt5"))
    service.initialize()
    service.login_account(1000, "test-pass", "Broker-Demo")
    service.place_order(ORDER)
    assert toggles == []


def test_an_order_is_refused_while_algo_trading_is_off(fake, live):
    fake.trade_allowed = False
    result = live.place_order(ORDER)
    assert result["success"] is False and result["retcode"] == 10027
    assert "Algo Trading is off" in result["message"]
    assert fake.requests == []


def test_an_order_after_the_terminal_closed_says_so(fake, live):
    fake.terminal_info = lambda: None
    result = live.place_order(ORDER)
    assert result["success"] is False and "not connected" in result["message"]
    assert fake.requests == []


def test_enabling_algo_trading_after_the_terminal_closed_says_so(fake, live):
    fake.terminal_info = lambda: None
    assert "not connected" in live.enable_algo_trading()["message"]


def test_orders_carry_the_app_magic_number(fake, live):
    assert live.place_order(ORDER)["success"]
    assert fake.requests[-1]["magic"] == 202611


def test_positions_say_who_opened_them(account_with_positions):
    positions = client().get("/api/mt5/trade/state").json()["positions"]
    assert {p["ticket"]: (p["magic"], p["source"]) for p in positions} == {
        APP: (202611, "pro-charts"),
        MANUAL: (0, "manual"),
        OTHER_EA: (777, "ea"),
        EA_WITHOUT_MAGIC: (0, "ea"),
    }


def test_bulk_close_leaves_other_eas_positions_open(fake, account_with_positions):
    body = {"tickets": [APP, MANUAL, OTHER_EA, EA_WITHOUT_MAGIC]}
    res = client().post("/api/mt5/trade/bulk/close", json=body).json()
    assert [p.ticket for p in fake.positions] == [OTHER_EA, EA_WITHOUT_MAGIC]
    assert res["success"] is True
    assert [r["order_ticket"] for r in res["results"]] != [] and len(res["results"]) == 2
    assert "2 left open" in res["message"]


def test_bulk_close_takes_other_eas_positions_only_when_asked(fake, account_with_positions):
    body = {"tickets": [OTHER_EA], "include_external": True}
    assert client().post("/api/mt5/trade/bulk/close", json=body).json()["success"] is True
    assert [p.ticket for p in fake.positions] == [APP, MANUAL, EA_WITHOUT_MAGIC]


def test_simulated_positions_are_the_apps_own(monkeypatch):
    service = use(monkeypatch, MT5Service(provider="sim"))
    service.place_order(PlaceOrderRequest(symbol="EURUSD", side="BUY", volume=0.01))
    positions = service.get_account_and_positions()["positions"]
    assert [(p["magic"], p["source"]) for p in positions] == [(202611, "pro-charts")]


def test_enabling_algo_trading_without_a_terminal_reports_failure(offline):
    result = offline.enable_algo_trading()
    assert result["algo_trading_enabled"] is False
    assert "not connected" in result["message"]
