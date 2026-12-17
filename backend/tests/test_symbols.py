"""Broker symbol matching: aliases and suffixes, never a different instrument."""
import pytest
from fastapi.testclient import TestClient

import main as app_main
from fake_mt5 import broker_symbols, make_symbol
from models import PlaceOrderRequest
from symbols import classify, match_symbol, split_suffix


def resolve(requested, symbols=None):
    found = match_symbol(requested, broker_symbols() if symbols is None else symbols)
    return found.name if found else None


@pytest.mark.parametrize(
    "requested,broker",
    [
        ("XAUUSD", "GOLD"), ("XAGUSD", "SILVER"), ("US30", "#US30"), ("DJ30", "#US30"), ("WS30", "#US30"),
        ("NAS100", "#USNDAQ100"), ("USTEC", "#USNDAQ100"), ("US100", "#USNDAQ100"),
        ("SPX500", "#USSPX500"), ("US500", "#USSPX500"), ("BTCUSD", "BITCOIN"), ("WTI", "WTI"),
        ("USOIL", "WTI"), ("XTIUSD", "WTI"), ("UKOIL", "BRENT"), ("XBRUSD", "BRENT"),
        ("NATGAS", "NAT.GAS"), ("XNGUSD", "NAT.GAS"), ("AMC", "AMC.N"), ("AMD", "AMD.O"), ("gold", "GOLD"),
    ],
)
def test_known_names_reach_the_broker_symbol(requested, broker):
    assert resolve(requested) == broker


def test_amc_never_becomes_amd():
    without_amc = [s for s in broker_symbols() if s.name != "AMC.N"]
    assert resolve("AMC", without_amc) is None


@pytest.mark.parametrize("requested", ["EURUSD", "AM", "IB", "US", "NAT"])
def test_partial_names_do_not_match(requested):
    assert resolve(requested) is None


def test_alias_needs_the_same_asset_class():
    barrick = make_symbol("GOLD", "Shares\\US\\GOLD", bid=20.0)
    assert resolve("XAUUSD", [barrick]) is None
    assert resolve("GOLD", [barrick]) is None  # GOLD means the metal on every broker


# Companies whose ticker is also the name of a metal or an oil; the last one has no telling folder.
LISTED = [
    make_symbol("GOLD", "Stocks\\US\\GOLD", calc_mode=32), make_symbol("WTI", "Stocks\\US\\WTI", calc_mode=32),
    make_symbol("GOLD.N", "Shares\\US\\GOLD.N"), make_symbol("WTI.N", "NYSE\\WTI.N"),
]


@pytest.mark.parametrize("requested", ["XAUUSD", "GOLD", "WTI", "USOIL", "XTIUSD"])
def test_a_metal_or_oil_name_never_reaches_a_company(requested):
    assert resolve(requested, LISTED) is None
    spot = "GOLD" if requested in ("XAUUSD", "GOLD") else "WTI"
    name = "XAUUSD" if spot == "GOLD" else "USOIL"
    assert resolve(requested, LISTED + [make_symbol(name)]) == name


def test_an_exchange_suffix_asks_for_the_company():
    spot = [make_symbol("GOLD", "Metals\\GOLD"), make_symbol("XAUUSD", "Metals\\XAUUSD")]
    assert resolve("GOLD.N", spot) is None
    assert resolve("GOLD.N", spot + LISTED) == "GOLD.N"
    assert classify("XAUUSD.n") == "Metals"  # a currency pair code is never a company ticker


def test_a_company_sharing_a_metal_name_is_never_priced_or_traded(live, fake):
    fake.server = "Broker-Stocks"
    offer(fake, make_symbol("GOLD", "Stocks\\US\\GOLD", bid=33.0, calc_mode=32))
    api = TestClient(app_main.app, base_url="http://127.0.0.1")

    assert api.get("/api/mt5/ticks?symbols=GOLD").json() == []
    assert api.get("/api/mt5/candles?symbol=GOLD&tf=15m&limit=50").json()["candles"] == []
    assert live.get_live_tick_and_candle("GOLD", "15m") is None
    assert live.estimate_profit("GOLD", "BUY", 0.01, 30.0, 40.0)["profit"] is None
    order = live.place_order(PlaceOrderRequest(symbol="GOLD", side="BUY", volume=0.01))
    assert order["success"] is False and fake.requests == []


@pytest.mark.parametrize(
    "requested,offered",
    [
        ("XAUUSD", "XAUUSDm"), ("XAUUSD", "XAUUSDc"), ("XAUUSDc", "XAUUSD"), ("EURUSD", "EURUSD.raw"),
        ("US30", "US30m"), ("US30", "US30.cash"), ("IBM", "IBM.N"), ("XAUUSD", "GOLDm"),
    ],
)
def test_known_broker_suffixes(requested, offered):
    assert resolve(requested, [make_symbol(offered)]) == offered


@pytest.mark.parametrize("requested,offered", [("GE", "GEC"), ("T", "TM"), ("XAUUSD", "XAUUSDx"), ("BTCUSD", "BTCUSDC")])
def test_unknown_tails_are_a_different_instrument(requested, offered):
    assert resolve(requested, [make_symbol(offered)]) is None


def test_mixed_case_names_are_not_cut():
    assert split_suffix("Platinum") == ("Platinum", "")
    assert split_suffix("XAUUSDm") == ("XAUUSD", "m")


def test_tradable_variant_wins_over_view_only_exact_name():
    view_only = make_symbol("XAUUSD", trade_mode=0)
    cent = make_symbol("XAUUSDc")
    assert resolve("XAUUSD", [view_only, cent]) == "XAUUSDc"
    assert resolve("XAUUSD", [view_only]) == "XAUUSD"


def test_failed_lookups_are_remembered_briefly(live, fake):
    assert live.resolve_broker_symbol("EURUSD") == "EURUSD"
    assert live.resolve_broker_symbol("EURUSD") == "EURUSD"
    assert fake.calls.count("symbols_get") == 1


def offer(fake, *symbols):
    fake.symbols = {s.name: s for s in symbols}


def test_switching_account_inside_the_terminal_forgets_the_old_names(live, fake):
    api = TestClient(app_main.app, base_url="http://127.0.0.1")

    def quotes():
        rows = api.get("/api/mt5/ticks?symbols=XAUUSD,EURUSD,XAGUSD").json()
        return [(t["symbol"], t["bid"], t["change_pct"]) for t in rows]

    offer(fake, make_symbol("GOLD", "Metals\\GOLD", bid=3675.0), make_symbol("EURUSD", "Forex\\EURUSD", bid=1.1))
    assert quotes() == [("XAUUSD", 3675.0, 0.0), ("EURUSD", 1.1, 0.0)]

    # The user logs in to another broker in the terminal itself, not through this app.
    fake.server, fake.login_id = "Broker-B", 2000
    offer(
        fake,
        make_symbol("XAUUSD", "Metals\\XAUUSD", bid=3676.0),
        make_symbol("GOLD", "Stocks\\US\\GOLD", bid=33.0),
        make_symbol("EURUSD", "Forex\\EURUSD", bid=1.21),
        make_symbol("SILVER", "Metals\\SILVER", bid=42.0),
    )
    assert quotes() == [("XAUUSD", 3676.0, 0.0), ("EURUSD", 1.21, 0.0), ("XAGUSD", 42.0, 0.0)]
    assert live.place_order(PlaceOrderRequest(symbol="XAUUSD", side="BUY", volume=0.01))["success"] is True
    assert fake.requests[-1]["symbol"] == "XAUUSD"


def test_orders_use_the_same_name_as_prices(live, fake):
    result = live.place_order(PlaceOrderRequest(symbol="XAUUSD", side="BUY", volume=0.01))
    assert result["success"] is True
    assert fake.requests[-1]["symbol"] == "GOLD"
    assert "GOLD" in result["message"]


@pytest.mark.parametrize(
    "symbol,expected",
    [
        (make_symbol("GOLD", "Shares\\US\\GOLD"), "Stocks"),
        (make_symbol("XAUUSD", "Forex\\XAUUSD", calc_mode=0), "Metals"),
        (make_symbol("Platinum", calc_mode=2), "Metals"),
        (make_symbol("IBIT.O", "ETFs\\IBIT.O"), "ETFs"),
    ],
)
def test_classification_used_by_aliases(symbol, expected):
    assert classify(symbol.name, symbol.path, symbol.trade_calc_mode, symbol.description) == expected
