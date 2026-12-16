"""UI state (watchlist, scripts, layout) is kept by the backend, whatever address the app uses."""
import pytest
from fastapi.testclient import TestClient

import main as app_main
from cache_service import CacheService


def client():
    return TestClient(app_main.app, base_url="http://127.0.0.1")


def test_state_round_trips_and_overwrites():
    api = client()
    items = {"tv_watchlist_items": '["XAUUSD"]', "tv_timezone": "Asia/Jakarta"}
    assert api.put("/api/state", json={"items": items}).status_code == 200
    assert api.put("/api/state", json={"items": {"tv_timezone": "UTC"}}).status_code == 200
    assert api.get("/api/state").json()["items"] == {**items, "tv_timezone": "UTC"}


@pytest.mark.parametrize(
    "items",
    [
        {"password": "x"},
        {"tv_": "x"},
        {"tv_bad key": "x"},
        {"tv_" + "a" * 100: "x"},
        {"tv_huge": "x" * 2_000_001},
        {f"tv_{n}": "x" for n in range(101)},
        {"tv_number": 1},
    ],
)
def test_only_small_app_keys_are_accepted(items):
    assert client().put("/api/state", json={"items": items}).status_code == 422


def test_state_is_stored_in_the_database(tmp_path):
    path = str(tmp_path / "market_cache.duckdb")
    first = CacheService(path)
    first.set_user_state({"tv_fav_tools": "[1]"})
    first.close()
    second = CacheService(path)
    try:
        assert second.get_user_state() == {"tv_fav_tools": "[1]"}
    finally:
        second.close()
