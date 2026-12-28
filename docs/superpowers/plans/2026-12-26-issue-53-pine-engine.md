# Pine Script engine rewrite for v3–v6 (#53)

**Goal:** scripts written for Pine v1 to v6 compile and visibly draw on the chart. The regex-to-JavaScript
translation is replaced by a lexer, a parser and an interpreter that run the script tree directly.

**Constraints**

- `services/pineEngine.ts` stays the only entry point. Components keep calling the same functions.
- Nothing in `services/pine/` generates or evaluates JavaScript, and a name that is not Pine
  (`globalThis`, `process`, ...) is a compile error with a line number. A source scan test guards both.
- Test scripts are written for this repository. Scripts a user keeps in `__tests__/fixtures/user/` are
  ignored by git and run by the same tests when present.
- Delivered as three pull requests: Part 1 and 2 say `Part of #53`, Part 3 says `Closes #53`.
  Each has a `CHANGELOG.md` entry and a Release Note.
- `ChartContainer.tsx` and the pane components change only where the new renderer needs it.
- Everything is verified on the simulated provider (`PROCHARTS_PROVIDER=sim`, temporary data directory,
  backend on 8100, Vite on 5273 with `PROCHARTS_API`).

## Files (all under `frontend/src/services/pine/` unless noted)

| File | Job |
|------|-----|
| `ast.ts`, `lexer.ts`, `parser.ts` | Source → tokens → tree. Every error carries line and column. Blocks follow indentation; a line continues when it sits inside `( )`/`[ ]`, ends in an operator, or is indented by a number of spaces that is not a multiple of four. |
| `versions.ts` | `//@version` detection (none = v1; v1 and v2 share one mode), rename tables v1→v6, positional argument order per version, per-version behaviour switches (Appendix A of the design notes). |
| `v6Names.ts` | Generated list of every v6 function (with parameter names and types), variable and constant. Names, parameters and types only. |
| `builtins.ts` | One registry: each name is implemented, or marked unsupported with a reason. Binds positional and named arguments. |
| `check.ts` | Static pass: scopes, undeclared names, unknown functions, `:=` on undeclared names, self-reference rules per version, input and plot metadata. |
| `interpreter.ts` | Bar-by-bar evaluation, history `x[n]` on every expression, `var`/`varip`, state per call site, user functions, methods, types, enums, loops and conditionals as expressions. |
| `ta.ts` | Stateful `ta.*` functions, one state object per call site. |
| `outputs.ts` | `plot`, `plotshape`, `plotchar`, `plotarrow`, `hline`, `fill`, `bgcolor`, `barcolor` collectors and the "why is it empty" analysis. |
| `worker.ts`, `workerClient.ts` | Web Worker host with a time limit; in-process fallback with a cooperative deadline. |
| `renderer.ts` | One klinecharts indicator per instance (unique registration name), drawing for main pane, sub-pane and `force_overlay`. |
| Part 2: `request.ts`, `strategy.ts`, `drawings.ts` | Other timeframes/symbols, order simulator, label/line/box/table/polyline and their limits. |

## Part 1 — language core and rendering (`Part of #53`)

| # | Step | Proof |
|---|------|-------|
| 1 | At least 25 fixtures (v1–v6) and a harness that compiles and runs every file in `fixtures/` and `fixtures/user/` on generated bars. | Harness fails on every fixture before the engine exists. |
| 2 | Lexer: numbers, strings (`'`, `"`, `"""`), colours `#RRGGBB[AA]`, comments, operators, indentation and continuation rules. | Token tests, including wrapped lines in all three styles. |
| 3 | Parser: declarations with qualifiers and types (`var`, `varip`, `array<T>`, `T[]`), tuples with `_`, `:=` and compound assignment, functions, `method`, `type`, `enum`, `import`/`export`, `if`/`switch`/`for`/`for..in`/`while` as statements and expressions, ternary, history, generics, comma-separated statements. | Each syntax form in a test; every syntax error reports its line. |
| 4 | Versions: detection, rename tables, argument order per version, defaults per version (`bgcolor`/`fill` transparency, session days, `timeframe.period`). | One test per row of the behaviour table. |
| 5 | Generated v6 names, registry, static checker. | `x = globalThis.process` is rejected with its line; typos report the name. |
| 6 | Interpreter: history on all expressions, call-site state, user functions, UDT, enums, methods, collections (reusing the array/map/matrix/str/math/color objects of `pineTaLib.ts`). | Small scripts with known outputs, per version where behaviour differs. |
| 7 | Core `ta.*` and `math.*`, `input.*`, `nz`/`na`/`fixnan`, time and session variables. | Results equal the vector functions of `pineTaLib.ts` and `oakscriptjs` (dev dependency) on generated bars. |
| 8 | Output functions and the empty-chart analysis. | Test per output kind; each empty reason has a test. |
| 9 | Worker with time limit; fallback path. | A script with an endless loop stops at the limit and reports its line. |
| 10 | Renderer: bounds from `bounding`, price scale from plots, hlines and drawing extremes, unique registration name per instance. | Same script added twice gives two independent panes. |
| 11 | Legend states why nothing is drawn; runtime errors show the line number. | Component-level test of the message list. |
| 12 | `pineEngine.ts` switches to the new engine; starter templates and saved scripts compile. | Existing indicator and settings dialogs work unchanged. |
| 13 | Every fixture is added to a chart on the simulated instance, screenshotted, and the pane is checked to contain drawing. | Screenshots kept with the session notes. |

## Part 2 — data, strategies, drawings, editor (`Part of #53`)

`request.*` (resampling, other symbols, `lookahead`/`gaps`, 40 calls), `strategy.*` and the Strategy Tester panel
(reusing the backtest report look), `label`/`line`/`box`/`table`/`polyline`/`linefill` with count limits and oldest-first
deletion, recalculation of the running bar on every tick with state cloned at the last closed bar (`varip` excluded),
Pine Editor on CodeMirror 6 (highlighting, autocomplete, error marks per line, log), `alertcondition()` and `alert()`
feeding the alert dialog and the alert history.

## Part 3 — completeness and clean-up (`Closes #53`)

Every name of the v6 list is implemented or listed as unsupported with a reason (a test fails on a name that is
neither), the remaining `request.*` data sources answer `na` with a visible warning, and `pineParser.ts` and
`pineRuntime.ts` are deleted together with their tests.

## Verify before each pull request

`npm test`, `npx tsc --noEmit`, `npm run build`, `pytest tests` (simulated provider, worktree virtual environment
without the MetaTrader5 package), then a browser pass on the simulated instance: every fixture on a chart, a screenshot,
and a check that the pane holds drawing.
