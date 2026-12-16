"""The candle cache is kept per broker server, and old caches are preserved, not dropped."""
import duckdb
import pytest

import cache_service as cache_module
from cache_service import CacheService
from models import DrawingModel, PriceAlertModel

# The schema of caches written before candles were kept per server.
OLD_CANDLES = """
CREATE TABLE ohlcv_candles (
    symbol VARCHAR NOT NULL, timeframe VARCHAR NOT NULL, timestamp BIGINT NOT NULL,
    open DOUBLE NOT NULL, high DOUBLE NOT NULL, low DOUBLE NOT NULL, close DOUBLE NOT NULL,
    volume DOUBLE NOT NULL, spread INTEGER DEFAULT 0, PRIMARY KEY (symbol, timeframe, timestamp)
)
"""


def make_old_cache(tmp_path):
    path = str(tmp_path / "market_cache.duckdb")
    cache = CacheService(path)
    cache.upsert_drawing(DrawingModel(id="d1", symbol="XAUUSD", timeframe="15m", name="segment"))
    cache.upsert_alert(PriceAlertModel(id="a1", symbol="XAUUSD", price=3700.0))
    cache.close()
    with duckdb.connect(path) as conn:
        conn.execute("DROP TABLE ohlcv_candles")
        conn.execute(OLD_CANDLES)
        conn.execute("CREATE INDEX idx_ohlcv_lookup ON ohlcv_candles (symbol, timeframe, timestamp)")
        conn.execute("INSERT INTO ohlcv_candles VALUES ('XAUUSD', '15m', 1000, 1, 2, 0.5, 1.5, 10, 0)")
    return path


def query(cache, sql):
    return cache.conn.execute(sql).fetchall()


def columns(cache, table):
    sql = f"SELECT column_name FROM information_schema.columns WHERE table_name = '{table}'"
    return [row[0] for row in query(cache, sql)]


def assert_drawings_and_alerts_survive(cache):
    assert [d["id"] for d in cache.get_drawings("XAUUSD")] == ["d1"]
    assert [a["id"] for a in cache.get_alerts("XAUUSD")] == ["a1"]


def test_old_candle_cache_is_backed_up_and_kept_as_legacy(tmp_path):
    path = make_old_cache(tmp_path)
    cache = CacheService(path)
    try:
        assert columns(cache, "ohlcv_candles")[0] == "server"
        assert query(cache, "SELECT * FROM ohlcv_candles") == []
        assert query(cache, "SELECT symbol, close FROM ohlcv_candles_legacy") == [("XAUUSD", 1.5)]
        assert_drawings_and_alerts_survive(cache)
    finally:
        cache.close()
    CacheService(path).close()  # a second start changes nothing

    [backup] = tmp_path.glob("market_cache.backup-*")
    with duckdb.connect(str(backup), read_only=True) as old:
        assert old.execute("SELECT symbol, close FROM ohlcv_candles").fetchall() == [("XAUUSD", 1.5)]


def test_failed_backup_leaves_the_old_table_alone_and_the_app_still_works(tmp_path, monkeypatch, live):
    path = make_old_cache(tmp_path)

    def fail(*args, **kwargs):
        raise OSError("disk full")

    monkeypatch.setattr(cache_module.shutil, "copy2", fail)
    cache = CacheService(path)
    try:
        candles, _ = cache.get_candles("GOLD", "15m", limit=50)
        assert len(candles) == 50 and candles[-1]["close"] == 3675.0
        assert cache.get_candles("GOLD", "15m", limit=50, before_ts=candles[0]["timestamp"])[0]
        assert cache.get_candles_window("GOLD", "15m", candles[-1]["timestamp"])[0]
        assert cache.get_earliest_candles("GOLD", "15m", limit=50)[0]
        cache.upsert_candles("GOLD", "15m", candles)
        assert cache.get_total_cached_candles() == 0 and cache.get_cached_counts_by_symbol() == {}
        assert query(cache, "SELECT symbol, close FROM ohlcv_candles") == [("XAUUSD", 1.5)]
        assert "server" not in columns(cache, "ohlcv_candles")
        assert columns(cache, "ohlcv_candles_legacy") == []
        assert_drawings_and_alerts_survive(cache)
    finally:
        cache.close()


@pytest.fixture
def cache(tmp_path):
    service = CacheService(str(tmp_path / "market_cache.duckdb"))
    yield service
    service.close()


def on_server(fake, name, bid):
    fake.server = name
    fake.symbols["GOLD"].bid = bid


def closes(candles):
    return {c["close"] for c in candles}


def test_each_broker_server_has_its_own_candles(cache, fake, live):
    on_server(fake, "Broker-A", 3675.0)
    cache.get_candles("GOLD", "15m", limit=100)
    on_server(fake, "Broker-B", 9999.0)

    assert closes(cache.get_candles("GOLD", "15m", limit=100)[0]) == {9999.0}
    by_server = "SELECT server, MIN(close), MAX(close) FROM ohlcv_candles GROUP BY server ORDER BY server"
    assert query(cache, by_server) == [("Broker-A", 3675.0, 3675.0), ("Broker-B", 9999.0, 9999.0)]
    counts = dict(query(cache, "SELECT server, COUNT(*) FROM ohlcv_candles GROUP BY server"))
    assert cache.get_total_cached_candles() == counts["Broker-B"]
    assert cache.get_cached_counts_by_symbol() == {"GOLD": counts["Broker-B"]}


def test_without_a_terminal_the_cache_shows_one_server_and_is_not_written(cache, fake, live):
    on_server(fake, "Broker-A", 3675.0)
    cache.get_candles("GOLD", "15m", limit=100)
    on_server(fake, "Broker-B", 9999.0)
    cache.get_candles("GOLD", "15m", limit=100)
    stored = cache.conn.execute("SELECT COUNT(*) FROM ohlcv_candles").fetchone()

    live.connected = False
    candles, _ = cache.get_candles("GOLD", "15m", limit=100)
    assert candles and len(closes(candles)) == 1
    cache.upsert_candles("GOLD", "15m", [{"timestamp": 1, "open": 1, "high": 1, "low": 1, "close": 1}])
    assert cache.conn.execute("SELECT COUNT(*) FROM ohlcv_candles").fetchone() == stored


def test_candles_fetched_before_an_account_switch_are_not_stored(cache, fake, live):
    candle = {"timestamp": 1000, "open": 1, "high": 1, "low": 1, "close": 1}
    fake.server = "Broker-B"
    cache.upsert_candles("GOLD", "15m", [candle], server="Broker-A")
    assert query(cache, "SELECT * FROM ohlcv_candles") == []
    cache.upsert_candles("GOLD", "15m", [candle], server="Broker-B")
    assert query(cache, "SELECT server FROM ohlcv_candles") == [("Broker-B",)]
