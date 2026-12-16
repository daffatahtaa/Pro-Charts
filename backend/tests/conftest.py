import atexit
import os
import shutil
import sys
import tempfile

TESTS_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(TESTS_DIR))
sys.path.insert(0, TESTS_DIR)

import no_windows  # noqa: E402,F401  (first: nothing below may reach a real window)

# Tests never talk to a terminal and never use the real data directory. Both settings are
# forced, not defaulted, before `main` is imported, because they are read at import time.
_DATA_DIR = tempfile.mkdtemp(prefix="procharts-tests-")
os.environ["PROCHARTS_PROVIDER"] = "sim"
os.environ["PROCHARTS_DATA_DIR"] = _DATA_DIR
os.environ["MT5_HEADLESS"] = "0"

from main import app  # noqa: E402,F401
from cache_service import cache_service  # noqa: E402


def _cleanup() -> None:
    cache_service.close()
    shutil.rmtree(_DATA_DIR, ignore_errors=True)


atexit.register(_cleanup)
