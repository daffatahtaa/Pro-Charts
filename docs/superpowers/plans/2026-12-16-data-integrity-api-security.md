# Data integrity and local API security

**Goal:** prices shown as live always come from the broker, the local API only serves the local
app, and the app leaves other Expert Advisors alone.

**Constraints:** all live behaviour is tested against a fake `MetaTrader5` module. Test first,
one commit per step. `ChartContainer.tsx`, `SecondaryChartPane.tsx`, `overlays/index.ts` and
`useChartStore.ts` are not edited.

| # | Change | Main files | Proof |
|---|--------|------------|-------|
| 1 | Connect to MT5 in `lifespan`, not at import. `PROCHARTS_PROVIDER=auto\|mt5\|sim` (`auto` = `sim` only when the package is missing). One `PROCHARTS_DATA_DIR`. | `config.py`, `mt5_service.py`, `main.py`, services | importing `main` never calls `mt5.initialize` |
| 2 | Outside `sim`, a missing symbol or terminal means "unavailable": no synthetic ticks, candles, account or fills. Simulated data is labelled and never cached. | `mt5_service.py`, `cache_service.py`, `main.py`, legend, toolbar | unknown symbol yields nothing |
| 3 | Symbol aliases, accepted only within one asset class. Suffix matching limited to known broker suffixes. Failed lookups cached briefly. `place_order` uses the same resolver. | `mt5_service.py`, `asset_class.py` | `AMC` never resolves to `AMD.O` |
| 4 | One classifier (path, calc mode, whole-word name, user override). Symbol list is paginated. | `asset_class.py`, services, search modal | table test per class |
| 5 | `server` column in the candle primary key. Back up first, keep the old table as `ohlcv_candles_legacy`. | `cache_service.py` | migration test on an old-schema database |
| 6 | Bind to loopback, drop wildcard CORS, check `Host` and `Origin`, relative URLs in the frontend, account passwords in the OS keyring, sanitised report file names. | `main.py`, `security.py`, `secrets_store.py`, `api.ts`, `ws.ts` | foreign origin gets 403 |
| 7 | Never edit chart profiles. Algo Trading is only turned on by the confirmed button. Positions carry `magic` and source; bulk close skips other EAs unless ticked. | `mt5_service.py`, `main.py`, dock, toolbar | chart profile bytes unchanged |
| 8 | `user_state` table and `GET/PUT /api/state`, filled from the `tv_*` browser keys before the app loads. | `main.py`, `cache_service.py`, `userState.ts`, `main.tsx` | round-trip and merge tests |

**Verify:** `pytest tests` (sim), `npm test`, `npx tsc --noEmit`, `npm run build`, then a browser pass on
a `sim` instance (ports 8100/5273, temporary data directory).
