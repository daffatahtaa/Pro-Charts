"""In-memory stand-in for the MetaTrader5 package. It never talks to a terminal."""
import time
from types import SimpleNamespace

import numpy as np

_DTYPE = [
    ("time", "i8"), ("open", "f8"), ("high", "f8"), ("low", "f8"),
    ("close", "f8"), ("tick_volume", "i8"), ("spread", "i4"),
]


def make_symbol(name, path="", bid=100.0, description="", calc_mode=4, visible=True, trade_mode=4, digits=2):
    return SimpleNamespace(
        name=name, path=path, description=description or name, bid=bid, ask=round(bid + 0.1, digits),
        digits=digits, point=10.0 ** -digits, trade_mode=trade_mode, trade_calc_mode=calc_mode,
        visible=visible, trade_tick_size=10.0 ** -digits, trade_tick_value=1.0,
        trade_tick_value_profit=1.0, trade_tick_value_loss=1.0, trade_contract_size=100.0,
        currency_profit="USD", volume_min=0.01, volume_max=100.0, volume_step=0.01,
        filling_mode=1, trade_stops_level=0,
    )


def broker_symbols():
    """A broker that names instruments very differently from the app's defaults."""
    return [
        make_symbol("GOLD", "Metals\\GOLD", bid=3675.0),
        make_symbol("SILVER", "Metals\\SILVER", bid=42.0),
        make_symbol("WTI", "Energies\\WTI", bid=63.0),
        make_symbol("BRENT", "Energies\\BRENT", bid=67.0),
        make_symbol("NAT.GAS", "Energies\\NAT.GAS", bid=3.1),
        make_symbol("#US30", "Indices\\#US30", bid=45900.0),
        make_symbol("#USNDAQ100", "Indices\\#USNDAQ100", bid=24100.0),
        make_symbol("#USSPX500", "Indices\\#USSPX500", bid=6600.0),
        make_symbol("BITCOIN", "Crypto\\BITCOIN", bid=116000.0),
        make_symbol("AMC.N", "Shares\\US\\AMC.N", bid=2.9),
        make_symbol("AMD.O", "Shares\\US\\AMD.O", bid=160.0),
        make_symbol("IBM.N", "Shares\\US\\IBM.N", bid=255.0),
        make_symbol("IBIT.O", "ETFs\\IBIT.O", bid=66.0),
    ]


def make_position(ticket, symbol, magic=0, side=0, volume=0.01, price=100.0, reason=0):
    return SimpleNamespace(
        ticket=ticket, symbol=symbol, magic=magic, type=side, volume=volume, price_open=price,
        price_current=price, sl=0.0, tp=0.0, profit=0.0, swap=0.0, commission=0.0,
        time=int(time.time()), time_msc=int(time.time() * 1000), comment="", reason=reason,
    )


class FakeMT5:
    # Timeframe constants are the bar length in seconds; the code only passes them back.
    TIMEFRAME_M1, TIMEFRAME_M2, TIMEFRAME_M3, TIMEFRAME_M4, TIMEFRAME_M5 = 60, 120, 180, 240, 300
    TIMEFRAME_M6, TIMEFRAME_M10, TIMEFRAME_M12, TIMEFRAME_M15 = 360, 600, 720, 900
    TIMEFRAME_M20, TIMEFRAME_M30, TIMEFRAME_H1, TIMEFRAME_H2 = 1200, 1800, 3600, 7200
    TIMEFRAME_H3, TIMEFRAME_H4, TIMEFRAME_H6, TIMEFRAME_H8 = 10800, 14400, 21600, 28800
    TIMEFRAME_H12, TIMEFRAME_D1, TIMEFRAME_W1, TIMEFRAME_MN1 = 43200, 86400, 604800, 2592000
    ORDER_TYPE_BUY, ORDER_TYPE_SELL, ORDER_TYPE_BUY_LIMIT, ORDER_TYPE_SELL_LIMIT = 0, 1, 2, 3
    ORDER_TYPE_BUY_STOP, ORDER_TYPE_SELL_STOP, ORDER_TYPE_BUY_STOP_LIMIT, ORDER_TYPE_SELL_STOP_LIMIT = 4, 5, 6, 7
    POSITION_TYPE_BUY, POSITION_TYPE_SELL = 0, 1
    TRADE_ACTION_DEAL, TRADE_ACTION_PENDING, TRADE_ACTION_SLTP = 1, 5, 6
    TRADE_ACTION_MODIFY, TRADE_ACTION_REMOVE = 7, 8
    ORDER_TIME_GTC = 0
    ORDER_FILLING_FOK, ORDER_FILLING_IOC, ORDER_FILLING_RETURN = 0, 1, 2
    TRADE_RETCODE_PLACED, TRADE_RETCODE_DONE = 10008, 10009
    DEAL_TYPE_BUY, DEAL_TYPE_SELL, DEAL_TYPE_BALANCE = 0, 1, 2
    DEAL_ENTRY_IN, DEAL_ENTRY_OUT, DEAL_ENTRY_INOUT, DEAL_ENTRY_OUT_BY = 0, 1, 2, 3

    def __init__(self, symbols=None, server="Broker-Demo", login_id=1000, trade_allowed=True, data_path=""):
        self.symbols = {s.name: s for s in (broker_symbols() if symbols is None else symbols)}
        self.server = server
        self.login_id = login_id
        self.trade_allowed = trade_allowed
        self.data_path = data_path
        self.positions = []
        self.calls = []
        self.requests = []

    # --- terminal / account ---
    def initialize(self, *args, **kwargs):
        self.calls.append("initialize")
        return True

    def login(self, *args, **kwargs):
        self.calls.append("login")
        self.server = kwargs.get("server", self.server)
        self.login_id = kwargs.get("login", self.login_id)
        return True

    def shutdown(self):
        self.calls.append("shutdown")

    def last_error(self):
        return (1, "ok")

    def terminal_info(self):
        return SimpleNamespace(company="Fake Broker", data_path=self.data_path, trade_allowed=self.trade_allowed)

    def account_info(self):
        return SimpleNamespace(
            login=self.login_id, server=self.server, currency="USD", balance=1000.0, equity=1000.0,
            margin=0.0, margin_free=1000.0, profit=0.0, leverage=100, name="Tester", company="Fake Broker",
        )

    # --- symbols ---
    def symbols_get(self):
        self.calls.append("symbols_get")
        return tuple(self.symbols.values())

    def symbol_info(self, name):
        return self.symbols.get(name)

    def symbol_select(self, name, enable=True):
        return name in self.symbols

    def symbol_info_tick(self, name):
        s = self.symbols.get(name)
        if s is None:
            return None
        return SimpleNamespace(bid=s.bid, ask=s.ask, time=int(time.time()), time_msc=int(time.time() * 1000))

    def _rates(self, name, tf, end_sec, count):
        s = self.symbols.get(name)
        if s is None or count <= 0:
            return None
        end = int(end_sec) // tf * tf
        arr = np.zeros(count, dtype=_DTYPE)
        arr["time"] = np.arange(end - (count - 1) * tf, end + tf, tf)
        for field in ("open", "high", "low", "close"):
            arr[field] = s.bid
        arr["tick_volume"] = 1
        return arr

    def copy_rates_from_pos(self, name, tf, start_pos, count):
        return self._rates(name, tf, time.time() - start_pos * tf, count)

    def copy_rates_from(self, name, tf, date_from, count):
        return self._rates(name, tf, date_from.timestamp(), count)

    def copy_rates_range(self, name, tf, date_from, date_to):
        count = min(5000, int((date_to.timestamp() - date_from.timestamp()) // tf))
        return self._rates(name, tf, date_to.timestamp(), count)

    # --- trading ---
    def order_calc_profit(self, *args):
        return None

    def order_send(self, request):
        self.requests.append(dict(request))
        if request.get("action") == self.TRADE_ACTION_DEAL and "position" in request:
            self.positions = [p for p in self.positions if p.ticket != request["position"]]
        return SimpleNamespace(
            retcode=self.TRADE_RETCODE_DONE, order=500 + len(self.requests),
            price=request.get("price", 0.0), volume=request.get("volume", 0.0), comment="done",
        )

    def positions_get(self, ticket=None):
        return tuple(p for p in self.positions if ticket is None or p.ticket == ticket)

    def orders_get(self, ticket=None):
        return ()

    def history_deals_get(self, *args):
        return ()
