# Changelog

All notable changes to **Pro-Charts** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Changed
- **Symbol details (#62, part 1):** the panel under the watchlist has a new header with a badge, a note per symbol and an actions menu, then the price with its currency, time of the last quote and bid/ask, a day's range that expands to the 52-week range, and performance as a coloured 3×2 grid. The split between the watchlist and the details can be dragged, and is remembered.

## [3.0.0] — Pine Script Engine for v1–v6, New Interface & Local API Security

**Upgrade notes:**
- `start-dev.bat` installs the backend and frontend packages added since an existing copy was set up. Without the launcher, run `pip install -r backend/requirements.txt` and `npm install` in `frontend`.
- The backend only answers on this computer (`127.0.0.1`): opening the app from another device on the network no longer works.
- The one-click SELL and BUY buttons start switched off (Chart settings > Trading).
- Pine scripts run on a new engine that follows the Pine reference, so some results differ from earlier builds (see the entries marked #53).

### Changed
- **No invented prices:** with MetaTrader 5 unavailable, or for a symbol the broker does not have, the app shows "—" instead of generated prices. The simulation runs only in `sim` mode (`PROCHARTS_PROVIDER=auto|mt5|sim`), is labelled "Simulated" and is never cached.
- **Other Expert Advisors are left alone:** the app no longer edits MT5 chart profiles or switches Algo Trading on by itself. The ALGO button asks for confirmation, orders are refused while Algo Trading is off, positions show their source (App, Manual, EA; an EA without a magic number is recognised by the position's reason), and bulk actions skip other EAs' positions unless included.
- **Local API:** the backend listens on `127.0.0.1`, accepts only `localhost` / `127.0.0.1`, refuses write requests and WebSockets from other origins and grants no CORS access. The frontend uses relative URLs.
- **Passwords:** saved account passwords are kept in the operating system's credential store instead of the database. Passwords saved by earlier versions are moved there, are left out of the database backup, and the database file is rewritten without their old bytes.
- **Candle cache per broker server:** an existing cache is backed up and kept as `ohlcv_candles_legacy`.
- **UI state is stored by the backend** (watchlist, Pine scripts, layouts, settings), so opening the app from another address keeps it. A browser that syncs for the first time with different settings asks which to keep, and saves the other as a backup.
- MetaTrader 5 is contacted when the backend starts, not when it is imported. `PROCHARTS_DATA_DIR` moves all stored data.
- **New interface shell and themes (#46, part 1):** colours come from one set of tokens with three themes: Dark (the new default), Light and Navy (the previous look), chosen in the toolbar. The 12 dialogs use the browser's native `<dialog>` (focus stays inside, Esc closes). The right panel can be resized by dragging its edge (240–560 px) and has a rail that switches between the watchlist, alerts and the object tree and opens the Pine editor and the strategy tester.
- **Watchlist by asset class (#46, part 1):** a new watchlist gets one section per asset class (FOREX, METALS, OIL & GAS, INDICES, STOCKS, CRYPTO, …) with up to eight popular symbols the connected broker offers. Sections named after a broker are regrouped by class and the symbols you added stay. The "+" on a section opens the symbol search on that class and adds to that section. Columns are Symbol, Last, Chg and Chg%; click a header to sort within each section. Each symbol can carry a colour flag.
- **No broker name on the chart (#46, part 1):** the watchlist, the chart legend and the snapshot header no longer show the broker. The account stays reachable from the toolbar and the trading panel.
- **Name (#46, part 1):** the API title, the dev launcher's window title, the page title and meta tags use the Pro-Charts name, and orders are commented `Pro-Charts` (closing orders `Pro-Charts Close`) instead of `TV-Web`; request bodies are otherwise unchanged. The README says the project is not affiliated with TradingView or MetaQuotes.
- **Own icon set (#46, part 2a):** the toolbars, drawing tools and menus use icons drawn for Pro-Charts on a 28 px grid (thin outlines, hollow anchor points) instead of the `lucide-react` library, which is removed. The drawing toolbar shows each tool group with a small arrow that opens its flyout, with names, shortcuts and a star to pin favourites.
- **Indicators dialog (#46, part 2a):** a sidebar with All, Favorites, My scripts and the groups Trend, Momentum, Volatility and Volume (with counts), a star on every row (favorites are kept under `tv_fav_indicators`), highlighted search matches and keyboard use (Up/Down, Enter adds the active row). Typing searches the whole catalog.
- **Symbol search (#46, part 2a):** one tab per asset class the broker offers (new `GET /api/mt5/symbols/classes`, with symbol counts), bold match highlighting, arrow-key navigation and a row of recently chosen symbols.
- **Chart settings in seven tabs (#46, part 2a):** Symbol, Status line, Scales and lines, Canvas, Trading, Alerts and Events. UI scale and theme presets moved to Canvas; the one-click buy/sell switch sits with the running-trade lines under Trading.
- **One-click trading is off by default (#46, part 2b):** the SELL and BUY buttons on the chart now start switched off and are turned on in Chart settings > Trading (new setting `oneClickTrading`; the old `showQuickTradeButtons` is ignored, so anyone who used the buttons switches them on again). Orders ask for confirmation by default, and moving a stop-loss or take-profit line of an open position always asks first. The order request itself is unchanged.
- **One chart pane for every pane (#46, part 2b):** the multi-chart layouts (1, 2, 3, 4, 6, 8, 9, 12 and 16 charts) use the same chart as a single chart, so every pane has the tools, shortcuts, context menu, alerts, compare symbols and chart type. Each pane keeps its own symbol, interval and drawings; "Sync in layout" shares the symbol, interval, crosshair and time range between panes. The live stream takes up to 16 symbols. Replay still runs on the first pane, and the chart type is shared by all panes.
- **Price scale per pane (#46, part 2b):** normal, logarithmic, percent and inverted, chosen for the active pane (the old global `log` button is gone). Double-click the price scale to fit it to the bars, the time scale to reset the zoom.
- **Shortcuts (#46, part 2b):** every shortcut is in one list that the chart panes, the global handler, the tooltips and the new shortcuts dialog (Shift+/ or the toolbar button) read. Keys are matched by the physical key, so the Alt shortcuts work with Option on a Mac. No existing shortcut changed: Alt+S (copy a snapshot link) and Alt+Shift+S / Alt+Shift+B (pending orders at the cursor) are different keys.
- **Favorites toolbar (#46, part 2b):** it sits inside the chart area, below the status line, no longer covers the SELL and BUY buttons, and its position is saved as `tv_fav_pos_v2`.
- **Deleting a drawing that has an alert asks first (#46, part 2c):** deleting a line or channel, or clearing all drawings, while an alert follows it asks whether the alert goes too ("Delete both" is the default). "Keep alert" turns the alert of a line into a plain price alert at the line's price at that moment; the alert of a channel always goes with it. Undoing a deletion brings the drawing back, not its alert.
- **New Pine Script engine (#53, part 1):** scripts for Pine v1 to v6 are read by a lexer and a parser and run bar by bar by an interpreter written for Pro-Charts, instead of being rewritten into JavaScript with regular expressions. `//@version` is detected (a script without one is v1), the names of older versions map to the v6 names, and the argument order and defaults of each version are kept. Nothing is evaluated as JavaScript: a name that is not Pine (for example `globalThis.process`) fails to compile with its line number. Runtime errors (an array index out of bounds, a missing value where a number is needed) show their line in the legend.
- **Scripts run in a Web Worker (#53, part 1):** a script that runs for more than 5 seconds is stopped and reported instead of freezing the page. If the worker cannot start, scripts run in the page with a cooperative time limit.
- **New renderer for Pine output (#53, part 1):** `plot` (every style, offsets, per-bar colours), `plotshape`, `plotchar`, `plotarrow`, `plotcandle`, `plotbar`, `hline`, `fill` (also gradients), `bgcolor` and `barcolor` are painted by one renderer that no longer depends on chart-library internals. The price scale takes plots, horizontal lines and shapes at absolute prices into account. Every copy of an indicator is registered under its own name, so adding the same script twice gives two independent panes. In a script with its own pane, outputs with `force_overlay=true` and `barcolor()` are drawn on the candle pane.
- **The legend says why a script draws nothing (#53, part 1):** a red "Runtime Error · line N" chip when a script fails, and an amber "Nothing drawn" chip when it compiles but draws nothing (for example a condition that is never true, or a plot of only missing values), or lists what it uses that is not available yet. The tooltip has the details.
- **Bigger header icons (#46):** the icons on the right of the header (quick search, keyboard shortcuts, layouts and templates, settings, theme, fullscreen, snapshot, right panel) were too small to see well. They now use the whole 28 px grid they are drawn on, like the drawing toolbar, with a 34 px click area in the 38 px header. The three theme buttons became one button that shows the current theme and opens a list (Dark, Light, Navy), so the header still fits at 1600 px wide, also with a four-chart layout.

### Added
- **Quick search (#46, part 2a):** Ctrl/Cmd+K (or the toolbar button) opens one search box for symbols, indicators, drawing tools, saved layouts and templates, and actions such as settings, the panels, themes and fullscreen. Results are grouped and ranked, and the keyboard drives it.
- **Named layouts and chart templates (#46, part 2a):** a "Layouts & templates" dialog saves the workspace (symbol, timeframe, chart type, multi-chart arrangement, indicators) or the chart's look and indicators under a name, then loads or applies it, renames it or deletes it. Saving under an existing name replaces it. Layouts are kept under `tv_saved_layouts_v1`; templates keep `tv_chart_templates_v1`, so existing ones remain.
- **Alert settings (#46, part 2a):** a switch for the alert chime, its volume with a test button, and a switch for the on-screen message, under Chart settings > Alerts.
- Broker symbol aliases (for example `XAUUSD` and `GOLD`, `US30` and `#US30`) limited to the same asset class, a single asset-class classifier (with an optional `asset_classes.json` override) and a paginated symbol list.
- **Symbol detail (#46, part 1):** under the watchlist, the selected symbol's price and change, whether the market is open, the day's and 52-week range, performance over 1W, 1M, 3M, 6M, YTD and 1Y from daily candles (a dash where the history does not reach back) and the three news items or events closest in time.
- `POST /api/watchlist/organize` builds the default watchlist sections and regroups broker-named ones.
- **18 chart types (#46, part 2b):** candles (solid, hollow, up-hollow, down-hollow), volume candles, Heikin Ashi, OHLC and HLC bars, high-low, columns, line, line with markers, step line, area, baseline, Renko, range bars and line break. Renko, range and line-break bars are built from the loaded candles and rebuild when a bar opens; they do not load deeper history. Colouring candles by the previous close is not possible with the chart library (klinecharts 9.8).
- **Compare symbols (#46, part 2b):** up to three symbols per pane on a percent scale from the left edge of the chart, with removable chips in the legend. "Indexed to 100" is not available with the chart library.
- **Alerts on lines (#46, part 2b):** right-click a trend line, ray, extended line or horizontal line > "Alert on this line" (up, either way or down). The alert follows the line's price over time and follows the drawing when it is moved; deleting the drawing leaves the alert where the line last was. Channel alerts (enter and exit) are not part of this change.
- **Alert history (#46, part 2b):** a History tab in the alerts panel lists every alert that fired (time, symbol, condition, price, "Open chart"), kept in `tv_alert_history`.
- **Chart (#46, part 2b):** cursor types (cross, dot, arrow), Shift then two clicks to measure, arrow keys to move the chart, a "back to the last bar" button that shows only when the chart is scrolled back, a Symbol tab in Chart settings (body, border and wick colours, decimals), and a clear message with "Try again" when candles cannot be loaded.
- **Watchlist (#46, part 2b):** Up and Down arrows open the previous or next symbol, Ctrl/Cmd+click and Shift+click select several rows, a right-click menu (add alert, flag, move to section, remove), and prices flash green or red. Selectable columns are not part of this change.
- **Drawings (#46, part 2b):** a copied drawing can be pasted into any pane, and removing all drawings asks first.
- **Alerts on channels (#46, part 2c):** right-click a parallel channel or a flat top/bottom channel > "Alert on this channel": when the price enters it, exits it, or crosses its upper or lower line. The alert moves with the channel when you drag it, and the alerts panel shows both levels. The borders count past the drawn ends, and levels are interpolated linearly in price (also on a logarithmic scale). Disjoint, regression and Fibonacci channels and pitchforks are not supported yet.
- **Indexed to 100 scale (#46, part 2c):** a "100" button next to "%" and "log" in the bottom bar: the first bar in view is 100, and the price scale and the crosshair label show the index. The Ask and Bid labels keep real prices.
- **Lock the price to bar ratio (#46, part 2c):** a lock next to "auto" keeps the price scale in proportion to the bar width while you zoom the time scale (it switches auto-fit off; not available on the percent and indexed scales or with compared symbols).
- **Watchlist columns (#46, part 2c):** the button next to "+" chooses between Last, Chg, Chg% and the new Ask and Spread (in points) columns, saved as `tv_watchlist_columns`. A panel too narrow for the choice scrolls sideways with the header in place.
- **Pine language coverage (#53, part 1):** user-defined types and methods, enums, `switch`, `for` and `for … in`, `while`, `break` and `continue`, `var` and `varip`, tuples, history `x[n]` on any expression, named arguments, wrapped lines, `if`/`switch`/loops as expressions, arrays, maps and matrices, `str.*`, `math.*`, `color.*`, every `input.*` kind, calendar and symbol variables and the core `ta.*` functions, whose results equal the existing `pineTaLib` functions in tests.
- **Test scripts for the Pine engine (#53, part 1):** 35 scripts for v1 to v6 (including three that must fail with their line) in `frontend/src/services/pine/__tests__/fixtures/`, compiled and run by one test. Scripts kept in `fixtures/user/` are ignored by git and run by the same test.
- **Drawing objects in Pine (#53, part 2):** `label`, `line`, `box`, `table`, `polyline` and `linefill` are created, changed and deleted by scripts (`label.new`, `line.set_xy1`, `box.delete`, `table.cell`, ...). Each kind keeps at most the number the script declared (default 50, up to 500; 100 for tables), deleting the oldest first, as Pine does. They are painted on the chart and count towards the price scale, so a line or label at a far price no longer falls outside it.
- **`request.security` and `request.security_lower_tf` get data (#53, part 2):** a longer timeframe of the chart's own symbol is built from the chart's bars; other symbols and the daily, weekly and monthly bars are fetched from the backend and the script runs again with them (up to three rounds, kept for a minute). `lookahead`, `gaps`, tuple results and `request.security_lower_tf` arrays work, a script may make at most 40 `request.*` calls, and data that cannot be fetched gives `na` with a warning in the legend instead of an error.
- **Strategies (#53, part 2):** `strategy()` scripts place orders (`entry`, `order`, `exit` with limit, stop, ticks and trailing levels, `close`, `close_all`, `cancel`), with pyramiding, order groups (`oca`), commission, slippage, default order size, `process_orders_on_close` and `strategy.risk.allow_entry_in`. Orders fill on the next bar at the price path of the bar, as in a broker emulator; the position, the equity and the lists of trades are available to the script (`strategy.position_size`, `strategy.closedtrades.profit(n)`, ...). The fills are marked on the price chart. Settings that are not simulated (`calc_on_order_fills`, `use_bar_magnifier`, margin, `strategy.risk.max_*`) are listed as notices in the Strategy Tester instead of being ignored silently.
- **Strategy Tester (#53, part 2):** a panel below the chart, opened from the rail, with an overview (key figures, equity curve with drawdown), a performance summary for all, long and short trades, and the list of trades. The paper account report is still one button away.
- **Alerts from scripts (#53, part 2):** `alertcondition()` and `alert()` calls appear in the alert form of the right panel (once per bar or at the bar close, with a note and sound). A fired alert uses the existing sound and toast and is listed in the alert history as a script alert. Script alerts are kept in the browser like the price alerts.
- **Recalculation of the forming bar (#53, part 2):** while the last candle forms, a script's state at the last closed bar is kept and only the forming bar is calculated on every tick, with variables, indicator state, arrays, drawings and the strategy rolled back first as in Pine. `varip` variables are not rolled back and carry over to the next bar, and `barstate.isnew` is false after the first tick of a bar. The newest tick of a burst is now always calculated and drawn, after the previous result has aged.
- **Pine editor on CodeMirror 6 (#53, part 2):** syntax highlighting, autocomplete for the built-in names and the script's own, errors marked on their line with the engine's message, a problems list and Ctrl+Enter to compile. The editor loads when the Pine tab is opened, and a plain text area takes its place if it cannot load.
- **More test scripts (#53, part 2):** 13 more scripts for drawings, alerts, other timeframes and strategies, 48 in all.
- **Every name of Pine v6 is accounted for (#53, part 3):** a test goes through the function, variable and constant names of the Pine v6 reference and fails for one that is neither implemented nor listed in `frontend/src/services/pine/unsupported.ts` with its reason. A name that is listed compiles, gives `na` and the legend warns with the reason (for example "'request.dividends' is not available: this build has no dividend data; it returns na"). Listed: footprint and volume-row data, the `request.*` sources for dividends, earnings, splits, financials, economic data, Quandl, seeds and currency rates, the Renko, Kagi, Line Break, Point and Figure and Heikin Ashi tickers, company and analyst fields of `syminfo.*`, futures contract fields and the visible-range times of `chart.*`.
- **New functions (#53, part 3):** `array.abs`, `range`, `mode`, `every`, `some`, `covariance`, `standardize`, `percentrank`, `percentile_nearest_rank`, `percentile_linear_interpolation`, `sort_indices` and the three `binary_search` forms; the whole `matrix` family (`det`, `inv`, `pinv`, `rank`, `trace`, `pow`, `mult`, `kron`, `diff`, `concat`, `reshape`, `reverse`, `sort`, `submatrix`, `swap_rows`, `swap_columns`, `median`, `mode`, the `is_*` tests and `eigenvalues` / `eigenvectors` of a symmetric matrix); `ta.max`, `ta.min`, `ta.mode`, `ta.rci`, `ta.pivot_point_levels` (Traditional, Fibonacci, Woodie, Classic, DM, Camarilla, also developing) and the `ta.vwap` variable; `time_close()`, `syminfo.prefix()` and `syminfo.ticker()` with a symbol, `ticker.new`, `standard`, `inherit` and `modify`, `max_bars_back()`, `display.pine_screener` and the casts `label(na)`, `line(na)`, `box(na)`, `table(na)`, `linefill(na)`.
- **Changed in the same pass (#53, part 3):** `matrix.sum(id1, id2)` adds a number or a matrix and returns a new matrix, as Pine does (it used to add up all the elements of one matrix). `ta.vwap(source, anchor, stdev_mult)` starts again where `anchor` is true and returns `[vwap, upper, lower]` with a multiplier.
- **Old Pine engine removed (#53, part 3):** `pineParser.ts`, `pineRuntime.ts` and their test are deleted, and the test that no engine file calls `eval` or `new Function` covers every file of the folder. The README describes the new engine.
- **More test scripts (#53, part 3):** day pivots and VWAP, a regression channel by matrix, a percentile channel, a rank correlation index, and one that uses data this build does not have; 53 in all.

### Fixed
- **Drawing tool flyouts (#46, part 2a):** the flyouts of the drawing toolbar were cut off or hidden behind the bottom panel in the first version of the new shell; they open above it again. Dialog panels also no longer shrink to the width of their content.
- Partial symbol names no longer resolve to a different instrument (`AMC` can no longer show `AMD.O`), and orders use the same symbol as the prices.
- Metal, oil, index and crypto names such as `GOLD` or `WTI` never resolve to a company with the same ticker (a company listed as exactly `GOLD` or `WTI` cannot be opened).
- Switching accounts inside the MT5 terminal no longer keeps the previous broker's symbol names.
- No contract values are made up for symbols the broker does not have.
- Report file names are built from a sanitised session id.
- Drawings placed in the empty space after the last candle (or before the first loaded candle) keep their time position after switching timeframe, loading more history, using replay or jumping to a date, and clicking one without dragging no longer saves it again (#47).
- **Follow-ups from #44 (#46, part 1):** drawings and alerts saved under one name of an instrument (`XAUUSD`) show under its other names (`GOLD`, `XAUUSDm`), matched by alias group, and saving moves them to the name in use. A symbol just added to Market Watch (bid 0) shows "—" until its first quote. `GOLD365`, `SILVER365`, `WTI365`, `NAT.GAS365`, `NDX365` and `*.SynthX` get the asset class of the instrument they are named after instead of Other. A page opened before the backend was ready retries the state sync in the background and reloads when the backend's values replaced its own.
- **Alerts for every symbol (#46, part 2b):** price alerts are checked for all symbols, not only the one on the chart, and an alert on a line is checked against the line's price at the time.
- **Undo and redo (#46, part 2b):** Ctrl/Cmd+Z and Ctrl/Cmd+Y run once per key press (they ran twice) and wait while a dialog is open.
- **Chart names in multi-chart layouts (#46, part 2b):** a pane opened on its own symbol showed the first symbol's name (a EURUSD pane was titled "Gold / U.S. Dollar"); each pane now shows its own. In percent scale the Ask and Bid labels are no longer cut off, and the shortcuts dialog keeps keys such as Alt+1…9 on one line.
- **Chart opens on the active tab (#46, part 2c):** after a reload the chart always started on XAUUSD 15m whatever the active workspace tab held. It now opens on the tab's symbol, interval and chart type, and the tab keeps what you change.
- **Compare mode (#46, part 2c):** faint coloured text behind the legend name is gone (the chart library printed the last value of the compared line at the top left of the pane).
- **Pine panes no longer collapse or lose their scale (#53, part 1):** the old renderer called a method the chart library does not have (`yAxis.getExtremum`), which shrank panes with drawing output to one pixel, and a pane with only `hline` or `plotshape` output had no price scale. Both are gone. Scripts the old translation could not compile (`switch`, `for … in`, methods, enums, wrapped arguments, `while` with `continue`) now compile and draw.
- **Two Pine scripts saved within one millisecond got the same name (#53, part 3):** the name and id of a new script came from the clock alone, so a second script saved in the same millisecond replaced the first one's entry. The stamp now never repeats.
- **Input defaults of a Pine script were wrong, and the app fed them back (#53, part 3 review):** the default recorded for an `input()` was a placeholder for a source (`input(close)`), for a constant expression (`7 * 2`, a named constant, `color.new(color.red, 80)`) and for older `input(type = input.source)`, and the app passes the recorded defaults back to the script as its inputs, so a freshly added script drew something else than the same script run without inputs. Defaults are now the real values, and every test script gives the same chart with its own defaults as without.
- **Pine `ta.*` calls take the parameters of the reference and agree with its results (#53, part 3 review):** `ta.correlation(source1, source2, length)`, `ta.kcw(series, length, mult, useTrueRange)` and `ta.alma(..., floor)` were refused, `ta.cmo` and `ta.mfi` named their first parameter `source`, `plotarrow(force_overlay)`, `fill(hline1, hline2)` and the names of the `math.*` angle parameters differed; a test now compares the parameter list of every function with the reference. `ta.tsi` is a ratio between -1 and 1 (it was 100 times too large), `ta.alma` floors its offset only when `floor` is true, `ta.kc`, `ta.kcw` and `ta.dmi` start from the true range with `na` on the first bar, `ta.sar` follows the algorithm of the reference, the linear-interpolation percentiles use the closest ranks, and `ta.pivothigh` / `ta.pivotlow` called by name without a source use the highs and lows.
- **Weeks, `tr` and `vwap`, and positional arguments of old Pine versions (#53, part 3 review):** `timeframe.change("W")` and `time("W")` open a week on Monday, as `request.security()` does (they used epoch weeks, which start on Thursday). In v3 and v4 `tr` and `vwap` are variables again (`rma(tr, 14)` was an undeclared identifier), `strategy.close(id, when)`, `strategy.close_all(when)` and the `when` of `strategy.entry`, `order` and `exit` take their positional place (a positional condition became the comment and the call ran on every bar), and `rsi(close, len)` reads a length that is a function parameter or a calculation as a length.
- **Saved Pine scripts without a version line (#53, part 3 review):** a script saved by an earlier build has no `//@version` line and was read as version 6; it now runs as the version of its record (6 when the record has none). A new script without the line stays version 1, as in the reference; when it fails as version 1 but works as version 6 the editor says so and asks for `//@version=6`. A byte order mark in front of the first line no longer breaks the script or hides its version line.
- **Pine strategies start from the defaults of their version (#53, part 3 review):** `strategy()` without settings starts with 100000 and sizes an entry at 100 % of the equity in v6, 100000 and one unit in v4, 1000000 and one unit in v5 and before. In v6 an exit that gives both a price and a distance in ticks for the same level uses the one the price reaches first. `close_entries_rule` is read: with `FIFO` (the default) `strategy.close(id)` takes the size of the entry it names from the oldest open trades, with `"ANY"` it closes that entry's trades. Margin is mentioned as not simulated only when the script sets one.
- **Pine limits (#53, part 3 review):** a script with more than 64 plot counts is refused (one count per plot call, the least the reference counts), arrays and matrices stop at 100000 elements, the clock is read between bars so a script that does one heavy thing per bar is stopped on time in the editor check, and an `alert()` with `alert.freq_all` fires on every call. Scripts go to the worker one at a time: the time limit of a script starts when it runs, one that hangs no longer takes the ones waiting behind it with it, and a worker that crashes is replaced instead of moving every script into the page.
- **A Pine script removed while it calculates leaves nothing behind (#53, part 3 review):** the strategy report, the alert source and the diagnostic of a script taken off the chart are cleared and stay cleared when its last calculation finishes.
- **Saving a Pine script again keeps its version (#53, part 3 re-review):** a text without a `//@version` line was checked and saved as version 1 even when it replaced a saved script of another version, so the same code gave another result after it was edited and saved (`5 / 2` was 2.5, then 2). The editor and the save now read such a text as the version of the script they replace (6 for a record that has none); a new script is still version 1.
- **`rsi(a, b)` of Pine v4 and older tells a length from a series by what it gets (#53, part 3 re-review):** a copy of a length, `max(len, 2)`, `input(14)` and `round(14.0)` were taken for series, and the parameter of a function was taken for a length (`g(u, d) => rsi(u, d)` gave na). The first bar now decides: a whole number from 1 up is a length, and when it then changes the run starts again with that call as a ratio. Every call of a function decides on its own.
- **Strategies tell when they take a position beyond their funds (#53, part 3 re-review):** from version 6 the margin is 100 % unless the script sets another, and the reference does not open an entry that needs more funds than the strategy has. This build still opens every entry, so an entry that takes the position beyond the funds at that margin now leaves a notice in the Strategy Tester (a strategy that pyramids at 100 % of the equity held twice what the reference allows with nothing to say so). Nothing is refused.
- **The editor's check of a Pine script cannot be frozen (#53, part 3 re-review):** `str.repeat` built an array of the repeat count, so `str.repeat("abc", 100000000)` hung the tab, and `str.match` ran any pattern, so one that backtracks without end could not be stopped. A string is limited to the 40960 characters of the reference, before `str.repeat` builds it, and the check reads a regular expression without running it. The run on the chart is unchanged.
- **A Pine script waiting for bars that never come shows why (#53, part 3 re-review):** while a `request.security()` lacked the bars of another symbol, a failure of the script was held back, and when the bars never came the error was never shown. The bars are waited for at most 15 seconds, and a run that stopped for want of bars that did not come is made once more without them: it gives na where it needed them, and when it fails, the error is shown in the legend.
- **Header menus cut off (#46):** the layout picker and the snapshot menu opened below the header, where the box around the header hid them (since the interface shell of part 1): the button turned active and nothing showed. The box no longer clips, and the toolbar keeps its rounded bottom corners.
- **The ruler can be removed again (#59):** a finished measurement (the ruler in the drawing bar, or Shift + click) stayed on the chart for good. It is not a saved drawing, so Esc, Delete, the trash button, the right-click menu and the object tree all passed it by, and only a new symbol or a page reload took it off. It now goes with Esc, Delete or Backspace, a click anywhere else on the chart, the trash button (it asks nothing when the measurement is all there is, also with the drawings locked), "Remove drawings" in the right-click menu (which counts it), and a change of symbol or interval. A new measurement replaces the old one. As in TradingView it stays a transient measurement: it is not saved and not listed in the object tree.
- **The launcher installs new frontend packages:** `start-dev.bat` ran `npm install` only when `frontend/node_modules` was missing, so a copy set up before this release lacked the packages of the new Pine editor. It now installs them when they are missing, as it already did for the backend.

---

## [2.6.0] — Bulk Order Management, Pine v6 Full Compatibility, Pair-Correlated News & Multi-Chart Drawing Suite

### Added
- **Pine Script v6 Engine Compatibility Upgrade (#4):** Added `method`, `enum`, `map`, and `matrix` support, multi-timeframe `request.security()`, dynamic `ta.*` functions, expanded Pine drawing primitives, compiler diagnostics in `IndicatorsModal.tsx`, and a Vitest compatibility test suite (`pineV6Compat.test.ts`).
- **Pair-Correlated Bottom Chart News & Economic Events (#17):** Added `ChartNewsOverlay.tsx` and `backend/news_service.py` with DuckDB caching, automatic broker affix stripping (`XAUUSDm`, `EURUSD.raw`, `GBPUSDc`), High/Medium/Low impact filters, configurable correlation scope in `ChartSettingsModal.tsx`, quick toggle in `BottomStatusBar.tsx`, and Bar Replay lookahead protection.
- **Bulk Set SL/TP & Bulk Close (#13, #15, #16):** Added `BulkSlTpEditor.tsx`, per-symbol scoped bulk SL/TP management with cross-pair safety guards, drag-to-bulk on-chart SL/TP lines, bulk close with confirmation dialog, Paper/Bar Replay support, and backend endpoints `POST /api/mt5/trade/bulk/modify` & `/bulk/close` backed by pytest coverage.
- **Interactive Secondary Multi-Chart Panes (#1):** Enabled full drawing tools, live Bid/Ask lines & price labels, and unambiguous active-pane selection on secondary split-screen charts.
- **Drawing Engine Enhancements (#2, #6, #8, #9, #10, #12, #14):** Added universal opacity controls across all drawing tools, 8-handle rectangle resizing, unlimited Path points until cancelled, strict lock protection preventing move/delete, z-order preservation when hiding/showing drawings, full drawing grouping, and safe right-click context menus.
- **UI Scale & Running-Trade Line Styling (#7, #11):** Added canvas-safe UI scaling setting and configurable running-trade line styling in `ChartSettingsModal.tsx`.
- **R:R Position Tool & Custom Timeframe UX:** Added hover/select-only R:R statistics, horizontal-only right-middle expander, entry-hit trade execution visual, and delete button for custom timeframes.
- **CI & Automated Testing:** Added GitHub Actions CI workflow (`.github/workflows/pr.yml`) covering backend `pytest` (17 tests), frontend `vitest` (6 tests), `tsc && vite build`, and isolated stack smoke checks.

### Fixed
- **Clean Default Watchlist & Price Precision (#3, #5):** Removed hardcoded broker defaults (`IC Market` / `Exness Cent`) from the default watchlist and added thousands separators + symbol-digit precision to position SL/TP prices.
- **Windows Launcher Auto-Bootstrap:** Upgraded `start-dev.bat` to automatically create `backend/.venv`, install Python & npm dependencies on fresh clones, and surface setup errors cleanly.
- **Timeframe & Label Fixes:** Fixed `1m` vs `1M` timeframe parsing, label text color picker, and saved preset loading.

---

## [2.5.3] — Pine v6 `xloc.bar_time` Canvas Projection & Auto Chart-TF Detection

### Fixed
- Fixed `box.new(..., xloc = xloc.bar_time)` and `label.new(..., xloc = xloc.bar_time)` coordinate mapping via binary-search timestamp interpolation so sub-pane strip cells render pixel-accurately under every candle.

### Added
- Added automatic chart timeframe detection (`detectedChartSec`) for `timeframe.in_seconds()` and `box.set_text` / `label.new` Canvas rendering.

---

## [2.5.2] — Pine v6 Performance Optimization (13.4x Speedup & 60 FPS Live Ticks)

### Changed
- Added `calcCache` memoization with adaptive live-tick throttling in `registerSavedPineWithKLine` (`0 ms` on intermediate ticks).
- Added zero-allocation `BarExecCtx` and 550-bar tail windowing for heavy nested-loop scripts (*Support Resistance Channels* 2,000 bars in ~285 ms).

### Fixed
- Fixed main-pane KLineCharts indicator tooltip collision with `ChartLegend.tsx` and resolved real Pine script titles in the active indicators legend.

---

## [2.5.1] — Persistent Multi-Select Handles & Pine v6 Built-in Compatibility

### Fixed
- Fixed selection box handles so circle/square dots remain continuously lit (`selectedOverlayIds.length > 0`) after `mouseup` for both single and multi-selected drawings, tracking live moves and deselecting cleanly on empty canvas click.

### Added
- Added `chart.*` namespace, `color.r/g/b`, inline `input.*(...)` expression extraction, type-cast helpers (`bool()`, `int()`, `float()`, `string()`, `color()`), and recursive nested `if`/`break`/`continue` support.

---

## [2.5.0] — Shift-Hold Angle Lock, Fullscreen Mode & HiDPI Chart Snapshot

### Added
- Global `Shift`-hold `0° / 45° / 90°` angle snapping across directional drawing tools and anchor handle dragging.
- TradingView Fullscreen Mode (`Shift + F` / `Esc`) with native browser fullscreen sync and floating top-right hover controls.
- `CHART SNAPSHOT` dropdown and composite HiDPI PNG exporter (`Download image`, `Copy image`, `Copy link` backed by `POST /api/snapshots`, `Open in new tab`, `Post image` to X) with TradingView keyboard shortcuts.

---

## [2.4.0] — Pine Script v6 (`//@version=6`) Engine & Indicator Settings Modal

### Added
- Modular 4-file Pine Script v6 engine (`pineTypes.ts`, `pineTaLib.ts`, `pineParser.ts`, `pineRuntime.ts`) with 40+ `ta.*` functions, tuple destructuring, User-Defined Types (`type`), `if`/`switch`/`for`/`while`, `array.*` negative indexing, `box.new` & `label.new` Canvas rendering, and 6 ready-to-run `//@version=6` starter templates.
- TradingView-style **Indicator Settings** modal with grouped typed controls (`int`, `float`, `bool`, `string` options, `source`, `color`) accessible from the chart legend.

---

## [2.3.0] — TradingView Bar Replay Pro (Deep History, Intra-Bar & Lookahead-Free MTF)

### Added
- Backend `/api/mt5/candles/window` and `/api/mt5/candles/earliest` endpoints for arbitrary historical date jumps.
- Universal `replayTimeMs` clock, intra-bar sub-candle aggregation (`1h` chart stepping by `15m`/`5m`/`1m`), auto-extending forward buffer, lookahead-free timeframe switching during Replay, split-screen secondary pane sync, and the `SELECT STARTING POINT` toolbar & `Date...` modal.

---

## [2.2.0] — Multi-Select Marquee, Drawing Grouping & Boxless Labels

### Added
- `Ctrl + Drag` blue translucent marquee selection box with live TradingView circle/square handles, `Ctrl + G` / `Ctrl + Shift + G` grouping, collapsible group folders in Object Tree, and batch move/style/delete.
- Boxless TradingView drawing typography with centered line-splitting on horizontal lines and 1px hairline rendering.

---

## [2.1.0] — TradingView Context Menu, Top-Left Header, 3-Pill R:R Tool & 80+ Drawing Suite

### Added
- Right-click chart context menu, Order Ticket modal, OHLCV Table View, Chart Templates, and outlined One-Click `SELL / BUY` legend header with live status pills.
- 3-pill Risk/Reward position overlays with edge-locked handles, all 7 left-sidebar flyouts, and drag-reorderable Watchlist rows.
