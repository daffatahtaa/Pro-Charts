"""Importing the app must be inert: MT5 is only touched from the app lifespan."""
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

import mt5_service as mt5_module
from mt5_service import MT5Service

TESTS = Path(__file__).resolve().parent
BACKEND = TESTS.parent

PREAMBLE = "import json, no_windows\n"
IMPORT_ONLY = PREAMBLE + "import main, MetaTrader5\nprint(json.dumps(MetaTrader5.calls))\n"
BOOT = PREAMBLE + (
    "from fastapi.testclient import TestClient\n"
    "import main, MetaTrader5\n"
    "with TestClient(main.app):\n"
    "    pass\n"
    "print(json.dumps(MetaTrader5.calls))\n"
)


def run_python(code: str, tmp_path: Path, provider=None, with_package=True):
    """Run `code` in a fresh interpreter, optionally with a fake MetaTrader5 installed."""
    path = [str(TESTS), str(BACKEND)]
    if with_package:
        shim = tmp_path / "shim"
        shim.mkdir(exist_ok=True)
        (shim / "MetaTrader5.py").write_text(
            "import sys\nfrom fake_mt5 import FakeMT5\nsys.modules[__name__] = FakeMT5()\n"
        )
        path.insert(0, str(shim))
    env = dict(os.environ, PYTHONPATH=os.pathsep.join(path), MT5_HEADLESS="0")
    env["PROCHARTS_DATA_DIR"] = str(tmp_path / "data")
    env.pop("PROCHARTS_PROVIDER", None)
    if provider:
        env["PROCHARTS_PROVIDER"] = provider
    out = subprocess.run(
        [sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True, text=True, timeout=120
    )
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout.strip().splitlines()[-1])


@pytest.mark.parametrize("provider", ["auto", "mt5", "sim"])
def test_importing_the_app_never_touches_mt5(tmp_path, provider):
    assert run_python(IMPORT_ONLY, tmp_path, provider) == []


@pytest.mark.parametrize("provider", ["auto", "mt5"])
def test_startup_connects_to_mt5(tmp_path, provider):
    assert "initialize" in run_python(BOOT, tmp_path, provider)


def test_startup_in_sim_mode_never_touches_mt5(tmp_path):
    assert run_python(BOOT, tmp_path, "sim") == []


def test_the_test_process_never_loads_an_installed_package():
    # On a PC with MetaTrader5 installed, a test must still have no way to reach the terminal.
    assert mt5_module.mt5 is None and not mt5_module.MT5_IMPORTED


def test_auto_mode_without_the_package_is_simulation(tmp_path):
    code = (
        "import sys\nsys.modules['MetaTrader5'] = None\n"  # as if it were not installed
        + PREAMBLE
        + "from mt5_service import mt5_service\nprint(json.dumps(mt5_service.provider))\n"
    )
    assert run_python(code, tmp_path, with_package=False) == "sim"


def test_unknown_provider_is_rejected(tmp_path):
    with pytest.raises(AssertionError, match="PROCHARTS_PROVIDER"):
        run_python(PREAMBLE + "import config\nprint(1)\n", tmp_path, provider="simm")


def test_sim_mode_never_touches_terminal_windows(monkeypatch):
    def boom():
        raise AssertionError("looked for MT5 windows in sim mode")

    monkeypatch.setattr(mt5_module, "_find_mt5_hwnds", boom)
    result = MT5Service(provider="sim").set_terminal_window_hidden(True)
    assert result["hidden"] is False and result["hwnd_count"] == 0


def test_data_dir_setting_moves_every_output(tmp_path):
    code = PREAMBLE + (
        "import main, backtest_service, journal_service, cache_service\n"
        "print(json.dumps([cache_service.cache_service.db_path, main.SNAPSHOTS_DIR,"
        " backtest_service.BACKTESTS_DIR, journal_service.BACKTESTS_DIR]))\n"
    )
    paths = run_python(code, tmp_path, "sim")
    data = str(tmp_path / "data")
    assert all(os.path.normcase(p).startswith(os.path.normcase(data) + os.sep) for p in paths), paths


def test_data_dir_default_is_unchanged(tmp_path, monkeypatch):
    code = PREAMBLE + "import config\nprint(json.dumps([config.DATA_DIR, config.BACKTESTS_DIR]))\n"
    monkeypatch.delenv("PROCHARTS_DATA_DIR", raising=False)
    env = dict(os.environ, PYTHONPATH=os.pathsep.join([str(TESTS), str(BACKEND)]))
    out = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    data, backtests = json.loads(out.stdout)
    assert Path(data) == BACKEND / "data"
    assert Path(backtests) == BACKEND.parent / "backtests"
