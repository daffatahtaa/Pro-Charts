# Shell, theme and watchlist by asset class

**Goal:** the app looks and behaves like a modern professional charting terminal under its own
brand, in three themes, with a watchlist grouped by asset class.

**Issue:** #46, delivered as three pull requests (Part 1 and 2 say `Part of #46`, Part 3 `Closes #46`).

**Constraints**
- Test first, one commit per step. Colours, sizes and spacing live in tokens, so the style can be
  changed without touching components.
- Icons are drawn here (`lucide-react` or small inline SVG). No third-party artwork, markup or text.
- The body of an order request (symbol, volume, type, price, SL/TP) does not change when a trading
  component moves or changes colour. Moving one adds a test that pins its payload. The order
  comment `TV-Web` becomes `Pro-Charts` (31 characters at most).
- `tv_*` browser keys and `/api/state` keep their names.
- Part 1 does not edit `ChartContainer.tsx`, `SecondaryChartPane.tsx`, `overlays/index.ts` or
  `utils/overlayPoints.ts` (pending changes that are not on `main` yet). What that leaves behind is
  listed in the pull request and finished in Part 2.
- Pine Editor and Strategy Tester only change colour and get a place in the right rail. Their
  content belongs to the Pine engine issue.
- Public text (issue, commits, PR, tests, screenshots) names no broker, server, balance or position.
  Screenshots come from the `sim` instance (backend 8100, frontend 5273, temporary data directory).

## Part 1: look and feel

| # | Change | Main files | Proof |
|---|--------|------------|-------|
| 1 | **Colour tokens and three themes.** `--c-<name>` variables (RGB triples) per theme on `<html data-theme>`: Dark (default), Light, Navy (today's look). Tailwind colours read them, so `bg-accent/20` works. A codemod turns the ~2,400 `[#hex]` classes into token classes; the few strays move to tokens or a constants file. `services/theme.ts` applies, stores (`tv_theme`) and syncs the chart canvas fields of the settings, unless the user changed them. | `index.css`, `tailwind.config.js`, `index.html`, `services/theme.ts`, `types/chart.ts`, `main.tsx`, all components | every theme defines every token; text on panel meets 4.5:1; canvas sync test; `grep` finds no raw hex in `components/` |
| 2 | **One `Dialog`** on the native `<dialog>` (focus trap, Esc, ARIA, click outside) for the 13 dialog components. | `components/ui/Dialog.tsx`, the modal components | Tab cycle, Esc and Enter in a browser pass; helper test |
| 3 | **Shell.** 38 px header in the intended order, 52 px drawing toolbar, 4 px gaps on the canvas colour, right panel (default 302 px, resizable, remembered) with a 44 px icon rail (watchlist, alerts, objects, Pine editor, ready for calendar / screener / EA), bottom range bar (1D..All, go to date, time zone). | `App.tsx`, `TopToolbar.tsx`, `LeftDrawingBar.tsx`, `WorkspaceTabsBar.tsx`, `BottomStatusBar.tsx`, `RightWatchlist.tsx` (split), store | panel width test; order payload test if a trading control moves; screenshots in 3 themes |
| 4 | **Watchlist by asset class.** Default sections come from what the broker offers (FOREX, METALS, OIL & GAS, INDICES, STOCKS, ETFS, FUTURES, CRYPTO), at most 8 popular symbols each, picked by the backend with the alias rules. "+" on a section opens every symbol of that class. Old broker-named sections are migrated and added symbols stay. Sortable Last / Chg / Chg%, colour flags, several lists. No broker name in watchlist, legend, search or snapshot. | `backend/symbols.py`, `backend/main.py`, `utils/watchlist.ts`, store, watchlist panel, `SymbolSearchModal.tsx`, legend | backend table test; migration tests with invented broker names |
| 5 | **Symbol detail panel** under the watchlist: price, session, day and 52-week range, 1W to 1Y performance, news. | `components/SymbolDetail.tsx`, `utils/performance.ts` | performance maths test; screenshot |
| 11 | **Brand.** The third-party product name leaves the app, the API title, the launcher and the order comment. README keeps "alternative" and gains a not-affiliated note. | `index.html`, `backend/main.py`, `backend/models.py`, `backend/mt5_service.py`, `start-dev.bat`, comments, README | `grep` finds none in `components/`; order comment test |
| 12 | **Follow-ups from the data-integrity work.** Drawings and alerts saved under `XAUUSD` show under the broker's name for gold (alias group, not exact name). A first quote of 0 shows "—". Weekend and synthetic variants (`*365`, `*.SynthX`) take the class of the original. A page opened before the backend is ready starts syncing by itself. | `backend/cache_service.py`, `backend/symbols.py`, `backend/mt5_service.py`, `services/userState.ts`, `main.tsx` | backend tests; retry test |

## Part 2: chart (starts after Part 1 is merged)

6. One `ChartPane` for every pane, replacing `SecondaryChartPane.tsx`; layouts up to 16 panes with
   symbol, interval, crosshair and time sync. 7. 18 chart types, compare with percent scale.
   8. Dialogs: symbol search with class tabs, 7-tab settings, indicators with categories and
   favourites, named layouts and templates, quick search. 10. Alerts checked for every symbol at
   app level; one undo handler. Canvas colours read the theme tokens. The `overlayPoints` logic is
   used in every pane.

## Part 3: built-in indicators (after the Pine engine is merged)

9. Built-in indicators, candlestick patterns and example strategies written as scripts.

**Verify:** `npm test`, `npx tsc --noEmit`, `npm run build`, `pytest tests` (sim, venv without the
`MetaTrader5` package, temporary data directory), then a browser pass on the `sim` instance:
three themes at 1600x900, every dialog from the keyboard.
