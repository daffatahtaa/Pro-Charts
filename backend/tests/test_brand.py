"""Orders and the API carry the project's own name."""
from pathlib import Path

from models import PlaceOrderRequest

BACKEND = Path(__file__).resolve().parents[1]


def test_the_default_order_comment_is_the_project_name_and_fits_the_mt5_limit():
    req = PlaceOrderRequest(symbol="EURUSD", side="BUY")
    assert req.comment == "Pro-Charts"
    assert len(req.comment) <= 31  # MT5 cuts a comment at 31 characters
    assert len("Pro-Charts Close") <= 31


def test_no_backend_module_still_uses_the_old_order_comment_or_api_title():
    for path in BACKEND.glob("*.py"):
        text = path.read_text(encoding="utf-8")
        assert "TV-Web" not in text, path.name
        assert "TradingView Clone" not in text, path.name
