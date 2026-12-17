import atexit
import os
import shutil
import sys
import tempfile

import pytest

TESTS_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(TESTS_DIR))
sys.path.insert(0, TESTS_DIR)

import no_windows  # noqa: E402,F401  (first: nothing below may reach a real window)

# An installed MetaTrader5 package (CI, a trader's PC) must not be importable here: with it
# loaded, a test could reach a real terminal and a live account. Tests use FakeMT5 instead.
sys.modules["MetaTrader5"] = None

# Tests never talk to a terminal and never use the real data directory. Both settings are
# forced, not defaulted, before `main` is imported, because they are read at import time.
_DATA_DIR = tempfile.mkdtemp(prefix="procharts-tests-")
os.environ["PROCHARTS_PROVIDER"] = "sim"
os.environ["PROCHARTS_DATA_DIR"] = _DATA_DIR
os.environ["MT5_HEADLESS"] = "0"
# Tests (and the subprocesses they start) never read or write the real credential store.
os.environ["PYTHON_KEYRING_BACKEND"] = "keyring.backends.null.Keyring"

import keyring  # noqa: E402

from main import app  # noqa: E402,F401
import cache_service as cache_module  # noqa: E402
import main as app_main  # noqa: E402
import mt5_service as mt5_module  # noqa: E402
from cache_service import cache_service  # noqa: E402
from fake_mt5 import FakeMT5  # noqa: E402
from memory_keyring import MemoryKeyring  # noqa: E402


def _cleanup() -> None:
    cache_service.close()
    shutil.rmtree(_DATA_DIR, ignore_errors=True)


atexit.register(_cleanup)


def use(monkeypatch, service):
    """Point the API and the cache at `service` for one test."""
    monkeypatch.setattr(app_main, "mt5_service", service)
    monkeypatch.setattr(cache_module, "mt5_service", service)
    return service


@pytest.fixture
def keyring_store():
    """A working in-memory keyring for one test."""
    previous = keyring.get_keyring()
    store = MemoryKeyring()
    keyring.set_keyring(store)
    yield store
    keyring.set_keyring(previous)


@pytest.fixture
def fake(monkeypatch):
    fake = FakeMT5()
    monkeypatch.setattr(mt5_module, "mt5", fake)
    monkeypatch.setattr(mt5_module, "MT5_IMPORTED", True)
    monkeypatch.setattr(mt5_module, "_find_mt5_hwnds", lambda: [])
    return fake


@pytest.fixture
def live(fake, monkeypatch):
    service = mt5_module.MT5Service(provider="mt5")
    assert service.initialize()
    return use(monkeypatch, service)


@pytest.fixture
def offline(fake, monkeypatch):
    fake.initialize = lambda *a, **k: False
    service = mt5_module.MT5Service(provider="mt5")
    assert not service.initialize()
    return use(monkeypatch, service)
