"""Symbol names and asset classes: the one place that interprets what a broker calls things."""
import json
import logging
import os
import re
from types import SimpleNamespace
from typing import Any, Dict, List, Optional, Sequence, Tuple

import config

logger = logging.getLogger("symbols")

FOREX, METALS, ENERGY, COMMODITIES, INDICES = "Forex", "Metals", "Oil & Gas", "Commodities", "Indices"
STOCKS, ETFS, FUTURES, CRYPTO, OTHER = "Stocks", "ETFs", "Futures", "Crypto", "Other"
CLASSES = (FOREX, METALS, ENERGY, COMMODITIES, INDICES, STOCKS, ETFS, FUTURES, CRYPTO)

# Suffixes set off by punctuation are unambiguous. Bare letters count only in lower case
# after an upper-case name (XAUUSDm), so tickers such as AMC or names like Platinum stay whole.
_SEPARATED_SUFFIXES = (".raw", ".pro", ".ecn", ".cash", "_i", ".o", ".n")
_BARE_SUFFIXES = ("raw", "pro", "ecn", "c", "m")

ALIAS_GROUPS: Tuple[Tuple[str, Tuple[str, ...]], ...] = (
    (METALS, ("XAUUSD", "GOLD")),
    (METALS, ("XAGUSD", "SILVER")),
    (INDICES, ("US30", "#US30", "DJ30", "WS30")),
    (INDICES, ("NAS100", "#USNDAQ100", "USTEC", "US100")),
    (INDICES, ("SPX500", "#USSPX500", "US500")),
    (CRYPTO, ("BTCUSD", "BITCOIN")),
    (ENERGY, ("WTI", "USOIL", "XTIUSD")),
    (ENERGY, ("BRENT", "UKOIL", "XBRUSD")),
    (ENERGY, ("NATGAS", "NAT.GAS", "XNGUSD")),
)


def split_suffix(name: str) -> Tuple[str, str]:
    """('XAUUSD', 'm') for 'XAUUSDm'; names without a known broker suffix come back whole."""
    lower = name.lower()
    for suffix in _SEPARATED_SUFFIXES:
        if lower.endswith(suffix) and len(name) > len(suffix):
            return name[: -len(suffix)], name[-len(suffix):]
    for suffix in _BARE_SUFFIXES:
        base = name[: -len(suffix)]
        if name.endswith(suffix) and len(base) >= 3 and base == base.upper():
            return base, suffix
    return name, ""


# --- Asset class ---------------------------------------------------------------------------

_FIAT = {
    "USD", "EUR", "GBP", "JPY", "CHF", "AUD", "NZD", "CAD", "CNH", "CNY", "HKD", "SGD", "NOK",
    "SEK", "DKK", "ZAR", "TRY", "MXN", "PLN", "CZK", "HUF", "THB", "RUB", "INR", "KRW", "BRL",
}
_METAL_CODES = {"XAU", "XAG", "XPT", "XPD"}
_METAL_NAMES = {"GOLD", "SILVER", "PLATINUM", "PALLADIUM", "COPPER", "ALUMINIUM", "ALUMINUM", "NICKEL", "ZINC"}
_ENERGY_NAMES = {
    "WTI", "BRENT", "USOIL", "UKOIL", "XTIUSD", "XBRUSD", "XNGUSD", "NATGAS", "NGAS", "NATURALGAS",
    "CRUDEOIL", "OIL", "GASOLINE", "HEATINGOIL",
}
_COMMODITY_NAMES = {"COCOA", "COFFEE", "CORN", "WHEAT", "SUGAR", "COTTON", "SOYBEAN", "SOYBEANS", "RICE", "OATS"}
_INDEX_NAMES = {
    "US30", "DJ30", "WS30", "US100", "NAS100", "NDX100", "USTEC", "USNDAQ100", "SPX500", "US500",
    "USSPX500", "SP500", "US2000", "GER30", "GER40", "DE30", "DE40", "DAX40", "UK100", "FTSE100",
    "JP225", "JPN225", "HK50", "AUS200", "EU50", "EUSTX50", "STOXX50", "FRA40", "F40", "ESP35",
    "SWI20", "CHINA50", "CN50", "DXY", "USDX", "DOW", "NDX", "STOXX", "DAX", "FTSE", "GBR100",
    "NIKKEI", "ASX200", "HSI",
}
_CRYPTO_CODES = {"BTC", "ETH", "SOL", "XRP", "LTC", "DOGE", "ADA", "BNB", "AVAX", "DOT", "BCH", "LINK", "XLM"}
_CRYPTO_NAMES = {"BITCOIN", "ETHEREUM", "LITECOIN", "RIPPLE", "DOGECOIN", "SOLANA", "CARDANO"}
_CRYPTO_QUOTES = _FIAT | {"USDT", "USDC", "BTC", "ETH"}

# Checked in this order, so "Stock Indices" is an index and "Index Futures" a future.
_PATH_WORDS = (
    (FUTURES, {"futures", "future"}),
    (ETFS, {"etfs", "etf"}),
    (CRYPTO, {"crypto", "cryptos", "cryptocurrency", "cryptocurrencies"}),
    (METALS, {"metals", "metal", "bullion"}),
    (ENERGY, {"energies", "energy", "oil", "oils", "gas"}),
    (INDICES, {"indices", "index", "indexes"}),
    (STOCKS, {"stocks", "stock", "shares", "share", "equities", "equity"}),
    (COMMODITIES, {"commodities", "commodity", "softs", "agriculture", "agriculturals"}),
    (FOREX, {"forex", "fx", "currencies", "majors", "minors", "exotics", "crosses"}),
)

# ENUM_SYMBOL_CALC_MODE values. The plain CFD modes (2, 4) say nothing about the asset.
_CALC_MODES = {0: FOREX, 5: FOREX, 1: FUTURES, 33: FUTURES, 34: FUTURES, 3: INDICES, 32: STOCKS, 38: STOCKS}

_EXCHANGE_TAIL = re.compile(r"\.(o|n|l|de|pa|as|mi|mc|hk|t)$", re.IGNORECASE)
_WEEKEND_OR_SYNTH = re.compile(r"(365|\.synthx)$", re.IGNORECASE)


def _from_name(name: str, description: str) -> Optional[str]:
    bare = name.lstrip("#")
    # GOLD365 (weekend trading) and EURUSD.SynthX are other feeds of the instrument they are named after.
    original = _WEEKEND_OR_SYNTH.sub("", bare)
    if len(original) >= 3:
        bare = original
    whole, stem = (re.sub(r"[^A-Z0-9]", "", n.upper()) for n in (bare, split_suffix(bare)[0]))
    candidates = {whole, stem}
    # GOLD.N is a listed company, not the metal: with an exchange suffix the stem is no commodity word.
    words = {whole} if _EXCHANGE_TAIL.search(bare) else candidates
    for table, asset_class in (
        (_ENERGY_NAMES, ENERGY), (_METAL_NAMES, METALS), (_INDEX_NAMES, INDICES), (_CRYPTO_NAMES, CRYPTO),
    ):
        if words & table:
            return asset_class
    for compact in candidates:
        if compact[:3] in _METAL_CODES and compact[3:] in _FIAT:
            return METALS
        if any(compact.startswith(code) and compact[len(code):] in _CRYPTO_QUOTES for code in _CRYPTO_CODES):
            return CRYPTO
        if len(compact) == 6 and compact[:3] in _FIAT and compact[3:] in _FIAT:
            return FOREX
    if words & _COMMODITY_NAMES:
        return COMMODITIES
    if re.search(r"\bETF\b", description or "", re.IGNORECASE):
        return ETFS
    if _EXCHANGE_TAIL.search(bare):
        return STOCKS
    return None


def _from_path(path: str, name: str) -> Optional[str]:
    folders = [p for p in re.split(r"[\\/]", path or "") if p]
    if folders and folders[-1].upper() == name.upper():
        folders.pop()  # MT5 ends the path with the symbol itself
    for folder in folders:
        words = set(re.findall(r"[a-z]+", folder.lower()))
        for asset_class, keywords in _PATH_WORDS:
            if words & keywords:
                return asset_class
    return None


def classify(
    name: str,
    path: str = "",
    calc_mode: Optional[int] = None,
    description: str = "",
    override: Optional[str] = None,
) -> str:
    """Asset class from the broker's folder, then its calc mode, then the name; a user override wins."""
    if override in CLASSES:
        return override
    by_name = _from_name(name, description)
    by_path = _from_path(path, name)
    if by_path:
        # Brokers file metals, oil, crypto and indices under "Forex" or "Commodities".
        if by_path == FOREX and by_name in (METALS, ENERGY, CRYPTO, INDICES):
            return by_name
        if by_path == COMMODITIES and by_name in (METALS, ENERGY):
            return by_name
        if by_path == STOCKS and by_name == ETFS:
            return ETFS
        return by_path
    by_mode = _CALC_MODES.get(calc_mode) if calc_mode is not None else None
    if by_mode:
        if by_mode == FOREX and by_name:
            return by_name
        if by_mode == STOCKS and by_name == ETFS:
            return ETFS
        return by_mode
    return by_name or OTHER


def classify_info(info: Any, override: Optional[str] = None) -> str:
    """classify() for an MT5 symbol record."""
    return classify(
        info.name,
        getattr(info, "path", ""),
        getattr(info, "trade_calc_mode", None),
        getattr(info, "description", ""),
        override,
    )


_overrides: Tuple[Optional[Tuple[str, int]], Dict[str, str]] = (None, {})


def user_overrides() -> Dict[str, str]:
    """{SYMBOL: class} from asset_classes.json in the data directory, re-read when it changes."""
    global _overrides
    path = os.path.join(config.DATA_DIR, "asset_classes.json")
    try:
        stamp = (path, os.stat(path).st_mtime_ns)
    except OSError:
        return {}
    if _overrides[0] != stamp:
        try:
            with open(path, encoding="utf-8") as fh:
                table = {str(k).upper(): v for k, v in json.load(fh).items()}
        except (OSError, ValueError, AttributeError) as exc:
            logger.warning("Ignoring %s: %s", path, exc)
            table = {}
        _overrides = (stamp, table)
    return _overrides[1]


# --- Matching ------------------------------------------------------------------------------

def _alias_group(name: str) -> Optional[Tuple[str, Tuple[str, ...]]]:
    stem = split_suffix(name)[0].upper()
    return next((g for g in ALIAS_GROUPS if stem in g[1]), None)


def instrument_key(name: str) -> str:
    """The same for every name a broker may give one instrument (XAUUSD, GOLD, XAUUSDm), so that
    drawings and alerts saved under one name are found under another. GOLD.N stays the company."""
    group = None if _EXCHANGE_TAIL.search(name) else _alias_group(name)
    return group[1][0] if group else split_suffix(name)[0].upper()


def fits(requested: str, info: Any) -> bool:
    """False when the broker record is another asset class than the name stands for. GOLD and WTI
    are company tickers too, and a price or an order for the metal must never reach the company."""
    # ponytail: a company listed as exactly "GOLD" or "WTI" cannot be opened. Telling the two apart
    # would need the UI to keep the asset class next to every saved symbol name.
    group = _alias_group(requested)
    if group is None:
        return True
    same_class = classify_info(info, user_overrides().get(info.name.upper())) == group[0]
    if _EXCHANGE_TAIL.search(requested):  # GOLD.N asks for the listed company, not the metal
        return info.name.upper() == requested.upper() or not same_class
    return same_class


def match_symbol(requested: str, symbols: Sequence[Any]) -> Optional[Any]:
    """The broker record that means `requested`, or None. Never a merely similar instrument."""
    wanted = requested.upper()
    stem = split_suffix(requested)[0].upper()
    group = None if _EXCHANGE_TAIL.search(requested) else _alias_group(requested)

    def stem_of(info: Any) -> str:
        return split_suffix(info.name)[0].upper()

    def tiers(pool):
        yield [s for s in pool if s.name.upper() == wanted]
        yield [s for s in pool if stem_of(s) == stem]
        if group:
            for alias in group[1]:
                yield [s for s in pool if stem_of(s) == alias]

    tradable = [s for s in symbols if getattr(s, "trade_mode", 0) != 0]
    for pool in (tradable, symbols):  # view-only records are the last resort
        for found in tiers(pool):
            # The name asked for and the name handed back are both looked up again for prices.
            found = [s for s in found if fits(requested, s) and fits(s.name, s)]
            if found:
                return min(found, key=lambda s: (not getattr(s, "visible", False), len(s.name), s.name))
    return None


# --- Watchlist by asset class --------------------------------------------------------------

SECTION = "###SECTION:"
_LABELS = {
    FOREX: "FOREX", METALS: "METALS", ENERGY: "OIL & GAS", COMMODITIES: "COMMODITIES", INDICES: "INDICES",
    STOCKS: "STOCKS", ETFS: "ETFS", FUTURES: "FUTURES", CRYPTO: "CRYPTO", OTHER: "OTHER",
}
_POPULAR = (
    (FOREX, ("EURUSD", "GBPUSD", "USDJPY", "AUDUSD", "USDCAD", "USDCHF", "NZDUSD", "EURJPY")),
    (METALS, ("XAUUSD", "XAGUSD", "XPTUSD", "XPDUSD")),
    (ENERGY, ("WTI", "BRENT", "NATGAS")),
    (INDICES, ("US30", "NAS100", "SPX500", "GER40", "UK100", "JP225", "FRA40", "AUS200")),
    (STOCKS, ("AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "META", "NFLX")),
    (CRYPTO, ("BTCUSD", "ETHUSD", "SOLUSD", "XRPUSD", "LTCUSD", "DOGEUSD")),
)
MAX_PER_SECTION = 8


def _as_info(row: Dict[str, Any]) -> Any:
    """A row of /api/mt5/symbols shaped like an MT5 record, which is what match_symbol reads."""
    return SimpleNamespace(
        name=row["symbol"], description=row.get("description", ""), path="", trade_calc_mode=None,
        trade_mode=4, visible=True,
    )


def count_classes(rows: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The asset classes a broker offers with their symbol counts, in the order the search tabs show them."""
    counts: Dict[str, int] = {}
    for row in rows:
        name = row.get("category") or OTHER
        counts[name] = counts.get(name, 0) + 1
    order = [*CLASSES, OTHER]
    names = [c for c in order if c in counts] + sorted(c for c in counts if c not in order)
    return [{"name": c, "count": counts[c]} for c in names]


def default_watchlist(rows: Sequence[Dict[str, Any]]) -> List[str]:
    """One section per asset class with the popular symbols this broker offers, named the usual way."""
    infos = [_as_info(r) for r in rows]
    items: List[str] = []
    for asset_class, names in _POPULAR:
        found = [n for n in names if match_symbol(n, infos)][:MAX_PER_SECTION]
        if found:
            items += [SECTION + _LABELS[asset_class], *found]
    return items


def organize_watchlist(
    items: Sequence[str], rows: Sequence[Dict[str, Any]], broker_names: Sequence[str] = ()
) -> Tuple[List[str], bool]:
    """(new list, changed). An empty list gets the default. Sections named after a broker are
    regrouped by asset class; every other section and symbol stays where it is."""
    if not items:
        fresh = default_watchlist(rows)
        return fresh, bool(fresh)
    squash = lambda text: re.sub(r"[^a-z0-9]", "", text.lower())  # noqa: E731
    keys = [k for k in map(squash, broker_names) if len(k) >= 3]
    prelude: List[str] = []
    sections: List[List[Any]] = []  # [label, symbols, named after a broker]
    for entry in items:
        if entry.startswith(SECTION):
            label = entry[len(SECTION):]
            sections.append([label, [], any(k in squash(label) for k in keys)])
        else:
            (sections[-1][1] if sections else prelude).append(entry)
    if not any(s[2] for s in sections):
        return list(items), False

    infos = [_as_info(r) for r in rows]
    cats = {r["symbol"]: r["category"] for r in rows}

    def class_of(name: str) -> str:
        info = match_symbol(name, infos)
        return cats[info.name] if info else classify(name)

    kept = [s for s in sections if not s[2]]
    placed = {n.upper() for n in prelude} | {n.upper() for s in kept for n in s[1]}
    groups: Dict[str, List[str]] = {}
    for _, names, is_broker in sections:
        for name in names if is_broker else ():
            if name.upper() not in placed:
                placed.add(name.upper())
                groups.setdefault(_LABELS.get(class_of(name), "OTHER"), []).append(name)
    own = {s[0].upper(): s for s in kept}
    for label, names in groups.items():
        if label in own:
            own[label][1].extend(names)
    fresh = [[label, groups[label]] for label in _LABELS.values() if label in groups and label not in own]

    out = list(prelude)
    anchored = False
    for label, names, is_broker in sections:
        if is_broker:
            if not anchored:
                anchored = True
                for new in fresh:
                    out += [SECTION + new[0], *new[1]]
            continue
        out += [SECTION + label, *names]
    return out, out != list(items)
