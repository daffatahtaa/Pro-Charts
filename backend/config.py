"""Runtime settings, read once from the environment."""
import os

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))

PROVIDERS = ("auto", "mt5", "sim")
PROVIDER = (os.environ.get("PROCHARTS_PROVIDER") or "auto").strip().lower()
if PROVIDER not in PROVIDERS:
    raise ValueError(f"PROCHARTS_PROVIDER must be one of {', '.join(PROVIDERS)}, not {PROVIDER!r}")

_data_override = os.environ.get("PROCHARTS_DATA_DIR")
DATA_DIR = os.path.abspath(_data_override) if _data_override else os.path.join(BACKEND_DIR, "data")
BACKTESTS_DIR = (
    os.path.join(DATA_DIR, "backtests")
    if _data_override
    else os.path.join(os.path.dirname(BACKEND_DIR), "backtests")
)
