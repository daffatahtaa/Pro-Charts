"""Default watchlist by asset class, and the move away from sections named after a broker."""
from fastapi.testclient import TestClient

import main as app_main
from fake_mt5 import broker_symbols, make_symbol
from symbols import classify_info, default_watchlist, organize_watchlist

BROKERS = ["Acme Markets", "acme", "Zenith Capital", "zenith"]  # invented: a name and a short id, as the directory lists them


def rows(infos=None):
    infos = broker_symbols() if infos is None else infos
    return [{"symbol": s.name, "description": s.description, "category": classify_info(s)} for s in infos]


def offering(*extra):
    return rows(broker_symbols() + [make_symbol(n, f"Forex\\{n}") for n in ("EURUSD", "GBPUSD.pro")] + list(extra))


def test_default_has_one_section_per_class_with_only_what_the_broker_offers():
    items = default_watchlist(offering(make_symbol("NVDA.O", "Shares\\US\\NVDA.O")))
    assert items == [
        "###SECTION:FOREX", "EURUSD", "GBPUSD",
        "###SECTION:METALS", "XAUUSD", "XAGUSD",
        "###SECTION:OIL & GAS", "WTI", "BRENT", "NATGAS",
        "###SECTION:INDICES", "US30", "NAS100", "SPX500",
        "###SECTION:STOCKS", "NVDA",
        "###SECTION:CRYPTO", "BTCUSD",
    ]


def test_default_sections_hold_at_most_eight_symbols():
    many = [make_symbol(n, f"Forex\\{n}") for n in ("EURUSD", "GBPUSD", "USDJPY", "AUDUSD", "USDCAD", "USDCHF", "NZDUSD", "EURJPY")]
    assert max(len(s) for s in _sections(default_watchlist(rows(many)))) <= 8


def _sections(items):
    out = []
    for entry in items:
        if entry.startswith("###SECTION:"):
            out.append([])
        else:
            out[-1].append(entry)
    return out


def test_an_empty_list_becomes_the_default():
    out, changed = organize_watchlist([], offering(), BROKERS)
    assert changed and out == default_watchlist(offering())


def test_broker_sections_are_regrouped_by_class_and_no_symbol_is_lost():
    items = [
        "###SECTION:ACME MARKETS / STANDARD", "XAUUSD", "EURUSD",
        "###SECTION:ZENITH CENT (c)", "XAUUSDc", "EURUSDc", "MYSTERY",
        "###SECTION:MY SETUPS", "BTCUSD",
    ]
    out, changed = organize_watchlist(items, offering(), BROKERS)
    assert changed
    assert out == [
        "###SECTION:FOREX", "EURUSD", "EURUSDc",
        "###SECTION:METALS", "XAUUSD", "XAUUSDc",
        "###SECTION:OTHER", "MYSTERY",
        "###SECTION:MY SETUPS", "BTCUSD",
    ]


def test_organizing_twice_changes_nothing_more():
    items = ["###SECTION:ACME MARKETS", "XAUUSD", "###SECTION:ZENITH", "BTCUSD"]
    once, _ = organize_watchlist(items, offering(), BROKERS)
    assert organize_watchlist(once, offering(), BROKERS) == (once, False)


def test_lists_without_a_broker_section_are_left_alone():
    items = ["XAUUSD", "###SECTION:MY SETUPS", "BTCUSD", "###SECTION:FOREX", "EURUSD"]
    assert organize_watchlist(items, offering(), BROKERS) == (items, False)


def test_a_class_section_that_exists_takes_the_regrouped_symbols():
    items = ["###SECTION:FOREX", "GBPUSD", "###SECTION:ACME MARKETS", "EURUSD", "XAUUSD"]
    out, _ = organize_watchlist(items, offering(), BROKERS)
    assert out == ["###SECTION:FOREX", "GBPUSD", "EURUSD", "###SECTION:METALS", "XAUUSD"]


def test_symbols_outside_broker_sections_stay_put_and_are_not_repeated():
    items = ["XAUUSD", "###SECTION:ACME MARKETS", "XAUUSD", "BTCUSD", "###SECTION:MY SETUPS", "BTCUSD"]
    out, _ = organize_watchlist(items, offering(), BROKERS)
    assert out == ["XAUUSD", "###SECTION:MY SETUPS", "BTCUSD"]


def test_api_returns_the_default_for_an_empty_list():
    res = TestClient(app_main.app, base_url="http://127.0.0.1").post("/api/watchlist/organize", json={"items": []})
    body = res.json()
    assert res.status_code == 200 and body["changed"]
    assert body["items"][0] == "###SECTION:FOREX" and "###SECTION:METALS" in body["items"]
