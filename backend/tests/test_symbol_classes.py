"""The asset classes the symbol search offers as tabs."""
from fastapi.testclient import TestClient

import main as app_main
from symbols import count_classes


def row(name, category):
    return {"symbol": name, "description": name, "category": category}


def test_classes_come_in_tab_order_with_their_counts():
    rows = [row("EURUSD", "Forex"), row("US30", "Indices"), row("XAUUSD", "Metals"), row("GBPUSD", "Forex"), row("ZZZ", "Other")]
    assert count_classes(rows) == [
        {"name": "Forex", "count": 2},
        {"name": "Metals", "count": 1},
        {"name": "Indices", "count": 1},
        {"name": "Other", "count": 1},
    ]


def test_a_class_the_broker_does_not_offer_has_no_tab():
    assert [c["name"] for c in count_classes([row("EURUSD", "Forex")])] == ["Forex"]
    assert count_classes([]) == []


def test_endpoint_counts_every_symbol_once():
    client = TestClient(app_main.app, base_url="http://127.0.0.1")
    classes = client.get("/api/mt5/symbols/classes").json()
    total = len(client.get("/api/mt5/symbols", params={"limit": 1000}).json())
    assert classes and sum(c["count"] for c in classes) == total
    assert len({c["name"] for c in classes}) == len(classes)
