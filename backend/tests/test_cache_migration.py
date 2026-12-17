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

    monkeypatch.setattr(CacheService, "_copy_database", fail)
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


SECRET = "Zq9-made-up-password-7731"


def save_plaintext_account(path):
    """An account as an older version saved it: the password in the database."""
    with duckdb.connect(path) as conn:
        conn.execute(
            "INSERT INTO saved_mt5_accounts (login, password, server, updated_at) VALUES (1000, ?, 'Broker-Demo', 1)",
            [SECRET],
        )


def files_with_the_password(tmp_path):
    return sorted(p.name for p in tmp_path.iterdir() if SECRET.encode() in p.read_bytes())


def start_app_on(path):
    cache = CacheService(path)
    cache.migrate_saved_passwords()  # the app does this on startup
    return cache


def test_no_password_bytes_stay_in_the_database_or_its_backup(tmp_path, keyring_store):
    path = make_old_cache(tmp_path)
    save_plaintext_account(path)
    assert files_with_the_password(tmp_path) == ["market_cache.duckdb"]

    cache = start_app_on(path)
    try:
        assert cache.get_saved_account_password(1000) == (SECRET, "Broker-Demo")
        assert query(cache, "SELECT symbol, close FROM ohlcv_candles_legacy") == [("XAUUSD", 1.5)]
        assert_drawings_and_alerts_survive(cache)
    finally:
        cache.close()

    assert files_with_the_password(tmp_path) == []
    assert len(list(tmp_path.glob("market_cache.backup-*"))) == 1


def test_without_a_keyring_the_password_keeps_working_but_stays_out_of_the_backup(tmp_path):
    path = make_old_cache(tmp_path)
    save_plaintext_account(path)
    cache = start_app_on(path)
    try:
        assert cache.get_saved_account_password(1000) == (SECRET, "Broker-Demo")
    finally:
        cache.close()

    assert files_with_the_password(tmp_path) == ["market_cache.duckdb"]
    [backup] = tmp_path.glob("market_cache.backup-*")
    with duckdb.connect(str(backup), read_only=True) as old:
        assert old.execute("SELECT login, password FROM saved_mt5_accounts").fetchall() == [(1000, "")]


def test_a_keyring_that_appears_later_also_cleans_the_database(tmp_path, keyring_store):
    path = str(tmp_path / "market_cache.duckdb")
    CacheService(path).close()  # already on the current schema
    save_plaintext_account(path)
    start_app_on(path).close()
    assert files_with_the_password(tmp_path) == []


def test_a_database_from_before_saved_accounts_migrates_too(tmp_path):
    path = make_old_cache(tmp_path)
    with duckdb.connect(path) as conn:
        conn.execute("DROP TABLE saved_mt5_accounts")
    cache = start_app_on(path)
    try:
        assert cache.candle_cache_enabled and cache.get_saved_accounts() == []
        assert_drawings_and_alerts_survive(cache)
    finally:
        cache.close()


class FullDisk:
    """A connection on which copying the second table fails."""

    def __init__(self, conn):
        self.conn, self.copied = conn, 0

    def execute(self, sql, *args):
        if sql.startswith("INSERT INTO pc_copy"):
            self.copied += 1
            if self.copied == 2:
                raise OSError("disk full")
        return self.conn.execute(sql, *args)

    def __getattr__(self, name):
        return getattr(self.conn, name)


def test_a_backup_that_fails_halfway_loses_nothing(tmp_path, monkeypatch, keyring_store):
    path = make_old_cache(tmp_path)
    save_plaintext_account(path)
    connect = duckdb.connect
    monkeypatch.setattr(cache_module.duckdb, "connect", lambda *args: FullDisk(connect(*args)))
    cache = CacheService(path)
    try:
        assert not cache.candle_cache_enabled
        assert query(cache, "SELECT symbol, close FROM ohlcv_candles") == [("XAUUSD", 1.5)]
        assert cache.get_saved_account_password(1000) == (SECRET, "Broker-Demo")
        assert_drawings_and_alerts_survive(cache)
        assert list(tmp_path.glob("market_cache.backup-*")) == []  # no half a backup left behind
    finally:
        cache.close()


def test_a_rewrite_that_fails_keeps_the_migrated_database(tmp_path, monkeypatch, keyring_store):
    path = make_old_cache(tmp_path)
    save_plaintext_account(path)

    refused = []

    def fail(source, target):
        refused.append(target)
        raise OSError("the file is in use")

    monkeypatch.setattr(cache_module.os, "replace", fail)
    cache = start_app_on(path)
    try:
        assert cache.candle_cache_enabled
        assert query(cache, "SELECT symbol, close FROM ohlcv_candles_legacy") == [("XAUUSD", 1.5)]
        assert cache.get_saved_account_password(1000) == (SECRET, "Broker-Demo")
        assert_drawings_and_alerts_survive(cache)
        cache.upsert_alert(PriceAlertModel(id="a2", symbol="XAUUSD", price=3800.0))
        assert len(cache.get_alerts("XAUUSD")) == 2  # still writable
    finally:
        cache.close()
    assert refused and list(tmp_path.glob("*.rewrite*")) == []  # it was tried, and cleaned up


def cache_without_checkpoints(tmp_path):
    """A cache whose writes stay in the write-ahead log, as when the checkpoint on DETACH fails
    (DuckDB does not report that)."""
    cache = CacheService(str(tmp_path / "market_cache.duckdb"))
    cache.upsert_drawing(DrawingModel(id="d1", symbol="XAUUSD", timeframe="15m", name="segment"))
    cache.upsert_alert(PriceAlertModel(id="a1", symbol="XAUUSD", price=3700.0))
    cache.conn.execute("PRAGMA disable_checkpoint_on_shutdown")
    cache.conn.execute("SET wal_autocheckpoint='10GB'")
    return cache


def test_a_copy_left_in_its_write_ahead_log_is_rejected(tmp_path):
    cache = cache_without_checkpoints(tmp_path)
    try:
        with pytest.raises(OSError):
            cache._copy_database(str(tmp_path / "copy.duckdb"))
        assert list(tmp_path.glob("copy.duckdb*")) == []
    finally:
        cache.close()


def test_a_rewrite_never_swaps_in_an_incomplete_copy(tmp_path):
    cache = cache_without_checkpoints(tmp_path)
    cache._drop_old_values()
    try:
        assert_drawings_and_alerts_survive(cache)
        assert list(tmp_path.glob("*.rewrite*")) == []
    finally:
        cache.close()
    reopened = CacheService(str(tmp_path / "market_cache.duckdb"))
    try:
        assert_drawings_and_alerts_survive(reopened)
    finally:
        reopened.close()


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
