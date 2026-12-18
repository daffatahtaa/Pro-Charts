"""Every part of the backend asks symbols.classify what an instrument is."""
import json
import os

import pytest
from fastapi.testclient import TestClient

import config
import main as app_main
from fake_mt5 import broker_symbols, make_symbol
from journal_service import _get_pip_size_fast
from news_service import resolve_symbol_correlations
from symbols import classify

EXPECTED = {
    "GOLD": "Metals", "SILVER": "Metals", "WTI": "Oil & Gas", "BRENT": "Oil & Gas", "NAT.GAS": "Oil & Gas",
    "#US30": "Indices", "#USNDAQ100": "Indices", "#USSPX500": "Indices", "BITCOIN": "Crypto",
    "AMC.N": "Stocks", "AMD.O": "Stocks", "IBM.N": "Stocks", "IBIT.O": "ETFs",
}


def test_broker_list_with_folders():
    assert {s.name: classify(s.name, s.path, s.trade_calc_mode, s.description) for s in broker_symbols()} == EXPECTED


def test_broker_list_by_name_alone():
    got = {name: classify(name) for name in EXPECTED}
    assert got == {**EXPECTED, "IBIT.O": "Stocks"}  # only the folder or description can say ETF


@pytest.mark.parametrize(
    "args,expected",
    [
        (("EURUSD",), "Forex"), (("EURUSDm", "Forex\\Majors\\EURUSDm"), "Forex"),
        (("XAUEUR", "Forex\\XAUEUR"), "Metals"), (("COFFEE", "Commodities\\COFFEE"), "Commodities"),
        (("ESZ6", "Futures\\ESZ6"), "Futures"), (("ES", "", 33), "Futures"), (("ACME", "", 32), "Stocks"),
        (("US500", "CFD\\Indices\\US500", 2), "Indices"), (("AIR", "Shares\\Industrials\\AIR"), "Stocks"),
        (("GOLDMAN",), "Other"), (("ZZZ",), "Other"),
    ],
)
def test_classes(args, expected):
    assert classify(*args) == expected


def test_user_override_wins(live):
    path = os.path.join(config.DATA_DIR, "asset_classes.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump({"gold": "Commodities", "SILVER": "nonsense"}, fh)
    try:
        by_name = {s["symbol"]: s["category"] for s in live.get_symbols()}
        assert by_name["GOLD"] == "Commodities"
        assert by_name["SILVER"] == "Metals"
    finally:
        os.remove(path)


def test_symbol_list_is_paginated(live, fake):
    fake.symbols = {f"S{i:04d}": make_symbol(f"S{i:04d}") for i in range(450)}
    client = TestClient(app_main.app, base_url="http://127.0.0.1")

    def page(query=""):
        return [s["symbol"] for s in client.get(f"/api/mt5/symbols{query}").json()]

    assert len(page()) == 200
    assert page("?offset=200")[0] == "S0200"
    assert len(page("?offset=400")) == 50
    assert len(page("?limit=1000")) == 450


def test_news_and_journal_use_the_same_classes():
    assert resolve_symbol_correlations("GOLD")["asset_class"] == "Metals"
    assert resolve_symbol_correlations("NAT.GAS")["asset_class"] == "Oil & Gas"
    assert resolve_symbol_correlations("#US30")["asset_class"] == "Indices"
    assert resolve_symbol_correlations("BITCOIN")["asset_class"] == "Crypto"
    assert _get_pip_size_fast("GOLD", 3600.0) == 0.1
    assert _get_pip_size_fast("WTI", 63.0) == 0.01


@pytest.mark.parametrize(
    "name,expected",
    [
        ("GOLD365", "Metals"), ("SILVER365", "Metals"), ("WTI365", "Oil & Gas"), ("NAT.GAS365", "Oil & Gas"),
        ("NDX365", "Indices"), ("EURUSD.SynthX", "Forex"), ("BTCUSD.SynthX", "Crypto"),
        ("MYSTERY365", "Other"), ("MYSTERY.SynthX", "Other"), ("365", "Other"),
    ],
)
def test_weekend_and_synthetic_feeds_take_the_class_of_the_original(name, expected):
    assert classify(name) == expected
