import {
  ParsedPineScript,
  PineHlineDef,
  PineInputDef,
  PineParamValue,
  PinePlotDef,
  PineRuntimeDiagnostic,
  PineScriptInfo,
  PineStarterTemplate,
  PineVersion,
  SavedPineIndicator,
} from './pine/pineTypes';
import { CompiledScript } from './pine/check';
import { PineSyntaxError } from './pine/lexer';
import { registerPineContextProvider, registerPineDataProvider, PineExecContext } from './pine/context';
import {
  clearPineRuntimeDiagnostic,
  getAllPineRuntimeDiagnostics,
  getPineRuntimeDiagnostic,
  subscribePineDiagnostics,
} from './pine/diagnostics';
import { deadlineIn, run } from './pine/interpreter';
import { compileCached } from './pine/protocol';
import { registerPineInstance, releasePineInstance, setPineRedraw } from './pine/renderer';
import { sampleBars } from './pine/sample';
import { hasVersionLine } from './pine/versions';

export type {
  ParsedPineScript,
  PineExecContext,
  PineHlineDef,
  PineInputDef,
  PineParamValue,
  PinePlotDef,
  PineRuntimeDiagnostic,
  PineScriptInfo,
  PineStarterTemplate,
  PineVersion,
  SavedPineIndicator,
};
export {
  clearPineRuntimeDiagnostic,
  getAllPineRuntimeDiagnostics,
  getPineRuntimeDiagnostic,
  registerPineContextProvider,
  registerPineDataProvider,
  subscribePineDiagnostics,
};

const LS_PINE_KEY = 'tv_custom_pine_indicators_v1';

export const PINE_STARTER_TEMPLATES: PineStarterTemplate[] = [
  {
    id: 'supertrend_v6',
    label: 'SuperTrend v6 Pro',
    version: 6,
    isMain: true,
    description: 'Dynamic green/red SuperTrend with translucent cloud fills & BUY/SELL signals',
    code: `//@version=6
indicator("SuperTrend v6 Pro", shorttitle="ST6", overlay=true)
factor = input.float(3.0, "Factor")
atrPeriod = input.int(10, "ATR Length")
[supertrend, direction] = ta.supertrend(factor, atrPeriod)
upTrend = plot(direction < 0 ? supertrend : na, "Up Trend", color = color.green, style = plot.style_linebr, linewidth = 2)
downTrend = plot(direction > 0 ? supertrend : na, "Down Trend", color = color.red, style = plot.style_linebr, linewidth = 2)
bodyMid = plot(hl2, "Mid", display = display.none)
fill(bodyMid, upTrend, color = color.new(color.green, 88))
fill(bodyMid, downTrend, color = color.new(color.red, 88))
plotshape(ta.crossunder(direction, 0), title="Buy", style=shape.triangleup, location=location.belowbar, color=color.green, text="BUY")
plotshape(ta.crossover(direction, 0), title="Sell", style=shape.triangledown, location=location.abovebar, color=color.red, text="SELL")`,
  },
  {
    id: 'ichimoku_v6',
    label: 'Ichimoku Cloud v6',
    version: 6,
    isMain: true,
    description: 'User function donchian(), +26/-26 offset shifts & dynamic green/red Kumo cloud',
    code: `//@version=6
indicator("Ichimoku Cloud v6", shorttitle="ICHI6", overlay=true)
convLen = input.int(9, "Conversion Line")
baseLen = input.int(26, "Base Line")
spanBLen = input.int(52, "Leading Span B")
donchian(len) => math.avg(ta.lowest(low, len), ta.highest(high, len))
tenkan = donchian(convLen)
kijun = donchian(baseLen)
lead1 = math.avg(tenkan, kijun)
lead2 = donchian(spanBLen)
plot(tenkan, "Tenkan", color=#2962ff, linewidth=1)
plot(kijun, "Kijun", color=#f23645, linewidth=1)
plot(close, "Chikou", color=#089981, offset=-26, linewidth=1)
p1 = plot(lead1, "Span A", color=color.new(#089981, 40), offset=26)
p2 = plot(lead2, "Span B", color=color.new(#f23645, 40), offset=26)
fill(p1, p2, color = lead1 > lead2 ? color.new(#089981, 82) : color.new(#f23645, 82))`,
  },
  {
    id: 'adaptive_ma_v6',
    label: 'Adaptive MA v6',
    version: 6,
    isMain: true,
    description: 'Pine v6 switch expression + input.string options + ta.hma slope coloring',
    code: `//@version=6
indicator("Adaptive MA v6", shorttitle="AMA6", overlay=true)
maType = input.string("HMA", "MA Type", options=["HMA", "EMA", "SMA", "WMA", "RMA"])
len = input.int(21, "Length")
src = input.source(close, "Source")
ma = switch maType
    "HMA" => ta.hma(src, len)
    "EMA" => ta.ema(src, len)
    "SMA" => ta.sma(src, len)
    "WMA" => ta.wma(src, len)
    => ta.rma(src, len)
plot(ma, "Adaptive MA", color = ma > ma[1] ? color.green : color.red, linewidth=2)`,
  },
  {
    id: 'smc_swing_v6',
    label: 'SMC Swing Levels v6',
    version: 6,
    isMain: true,
    description: 'Swing High/Low structure levels using ta.pivothigh, ta.pivotlow & fixnan',
    code: `//@version=6
indicator("SMC Swing Levels v6", shorttitle="SWING6", overlay=true)
leftLen = input.int(5, "Pivot Left")
rightLen = input.int(5, "Pivot Right")
ph = ta.pivothigh(high, leftLen, rightLen)
pl = ta.pivotlow(low, leftLen, rightLen)
lastHigh = fixnan(ph)
lastLow = fixnan(pl)
plot(lastHigh, "Swing High", color=color.red, style=plot.style_stepline, linewidth=1)
plot(lastLow, "Swing Low", color=color.green, style=plot.style_stepline, linewidth=1)`,
  },
  {
    id: 'macd_v6_pro',
    label: 'MACD v6 Pro',
    version: 6,
    isMain: false,
    description: '3-way tuple destructuring [macd, signal, hist] with 4-color momentum histogram',
    code: `//@version=6
indicator("MACD v6 Pro", shorttitle="MACD6", overlay=false)
fast = input.int(12, "Fast Length")
slow = input.int(26, "Slow Length")
sig = input.int(9, "Signal Length")
[macdLine, signalLine, histLine] = ta.macd(close, fast, slow, sig)
histColor = histLine >= 0 ? (histLine > histLine[1] ? #26a69a : #b2dfdb) : (histLine < histLine[1] ? #ff5252 : #ffcdd2)
plot(histLine, "Histogram", style=plot.style_columns, color=histColor)
plot(macdLine, "MACD", color=#2962ff, linewidth=2)
plot(signalLine, "Signal", color=#ff6d00, linewidth=1)
hline(0, "Zero", color=#787b86)`,
  },
  {
    id: 'rsi_cloud_v6',
    label: 'RSI Cloud v6',
    version: 6,
    isMain: false,
    description: 'RSI with dynamic OB/OS coloring, hline band fill & bgcolor zone highlights',
    code: `//@version=6
indicator("RSI Cloud v6", shorttitle="RSI6", overlay=false)
rsiLen = input.int(14, "RSI Length")
r = ta.rsi(close, rsiLen)
plot(r, "RSI", color = r > 70 ? color.red : r < 30 ? color.green : #9c27b0, linewidth=2)
hTop = hline(70, "Overbought", color=#f23645)
hline(50, "Midline", color=#787b86)
hBot = hline(30, "Oversold", color=#089981)
fill(hTop, hBot, color=color.new(#9c27b0, 90))
bgcolor(r > 70 ? color.new(color.red, 88) : r < 30 ? color.new(color.green, 88) : na)`,
  },
];

export function getSavedPineIndicators(): SavedPineIndicator[] {
  try {
    const raw = localStorage.getItem(LS_PINE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePineList(list: SavedPineIndicator[]) {
  try {
    localStorage.setItem(LS_PINE_KEY, JSON.stringify(list));
  } catch {}
}

// ------------------------------------------------------------------ checking a script

export interface PineValidation {
  ok: boolean;
  parsed?: PineScriptInfo;
  error?: string;
  /** `parse`: the script does not compile; `runtime`: it compiles but fails on sample bars */
  phase?: 'parse' | 'runtime';
  warnings: string[];
}

const placeholders = (n: number) => new Array(n).fill(null);

function infoOf(script: CompiledScript): PineScriptInfo {
  const m = script.meta;
  const warnings = [...script.warnings];
  if (script.kind === 'indicator' && m.plots + m.hlines + m.shapes + m.candles + m.bgcolors + m.barcolors + m.fills === 0) {
    warnings.push('The script has no plot, hline, plotshape, plotchar, plotcandle, bgcolor or similar call, so it draws nothing.');
  }
  return {
    version: script.version,
    title: script.title || 'Untitled script',
    shortTitle: script.shortTitle,
    isMain: script.overlay,
    inputs: script.inputs,
    plots: m.plotInfo.map((p) => ({ title: p.title })),
    fills: placeholders(m.fills),
    shapes: placeholders(m.shapes),
    plotCandles: placeholders(m.candles),
    hlines: placeholders(m.hlines),
    warnings,
    // a strategy marks its fills on the price chart
    needsMainPane: !script.overlay && (m.forceOverlay || m.barcolors > 0 || script.kind === 'strategy'),
  };
}

/** run the script over generated bars so mistakes that only show at run time surface in the editor */
function dryRun(script: CompiledScript): string | null {
  try {
    run(script, sampleBars(300), { symbol: 'SAMPLE', description: 'Sample', digits: 2, point: 0.01, timeframe: '15', timezone: 'UTC' }, { deadline: deadlineIn(150), checking: true });
    return null;
  } catch (err) {
    const message = String((err as Error)?.message ?? err);
    // a script too slow for a keystroke check is not a failing script
    return /took too long to calculate/.test(message) ? null : message;
  }
}

/** the checks of the editor: the script compiles, and it runs over sample bars; a script without a version line is read as `assumed` */
function checkScript(code: string, assumed?: PineVersion): PineValidation {
  let script: CompiledScript;
  try {
    script = compileCached(code, assumed);
  } catch (err) {
    const known = err instanceof PineSyntaxError || (err as Error)?.name === 'PineError';
    return { ok: false, phase: 'parse', error: known ? (err as Error).message : `Could not read the script: ${(err as Error)?.message ?? err}`, warnings: [] };
  }
  if (script.kind === 'library') {
    return { ok: false, phase: 'parse', error: 'A library only exports functions for other scripts and cannot be added to a chart.', warnings: [] };
  }
  const parsed = infoOf(script);
  const failure = dryRun(script);
  if (failure) return { ok: false, parsed, phase: 'runtime', error: failure, warnings: parsed.warnings };
  return { ok: true, parsed, warnings: parsed.warnings };
}

/** the version of the saved script `id`, which a text without a `//@version` line replaces: 6 for a record that has none; undefined for a new script */
function versionOfSaved(id?: string): PineVersion | undefined {
  const saved = id ? getSavedPineIndicators().find((s) => s.id === id) : undefined;
  return saved ? saved.version ?? 6 : undefined;
}

/**
 * Check a script for the editor. `existingId` is the saved script the text will replace: a text without a
 * version line is read as the version that script has, so saving it again does not change what it does.
 */
export function validatePineScript(code: string, existingId?: string): PineValidation {
  const assumed = versionOfSaved(existingId);
  const result = checkScript(code, assumed);
  if (result.ok || hasVersionLine(code) || assumed === 6) return result;
  // a new script without a version line is version 1, which is not what a script written today expects
  if (!checkScript(code, 6).ok) return result;
  return { ...result, error: `${result.error} The script has no //@version line, so it is read as version 1. It works as version 6: add //@version=6 as its first line.` };
}

// ------------------------------------------------------------------ saved scripts

let lastStamp = 0;
/** milliseconds since 1970 that are never the same twice: two scripts saved within one millisecond still get names of their own */
const uniqueStamp = (): number => (lastStamp = Math.max(Date.now(), lastStamp + 1));

export function compileAndRegisterPineScript(code: string, existingId?: string): SavedPineIndicator {
  const check = validatePineScript(code, existingId);
  if (!check.ok || !check.parsed) {
    throw new Error(check.error || 'Failed to compile Pine Script');
  }
  const parsed = check.parsed;

  const list = getSavedPineIndicators();
  const existing = existingId ? list.find((s) => s.id === existingId) : undefined;
  const stamp = existing ? 0 : uniqueStamp();
  const id = existing?.id || `pine_${stamp}`;
  const name = existing?.name || `PINE_${stamp.toString(36).toUpperCase()}`;

  const saved: SavedPineIndicator = {
    id,
    name,
    version: parsed.version,
    title: parsed.title,
    shortTitle: parsed.shortTitle,
    isMain: parsed.isMain,
    code,
    inputs: parsed.inputs,
    plots: parsed.plots,
    hlines: parsed.hlines.map((_, i) => ({ title: `Level ${i + 1}` })),
    warnings: parsed.warnings,
    needsMainPane: parsed.needsMainPane,
    updatedAt: Date.now(),
  };

  savePineList(existing ? list.map((s) => (s.id === id ? saved : s)) : [saved, ...list]);
  return saved;
}

export function deleteSavedPineIndicator(id: string) {
  const list = getSavedPineIndicators().filter((s) => s.id !== id);
  savePineList(list);
}

// ------------------------------------------------------------------ putting a script on a chart

/**
 * True when a script with a pane of its own also draws on the main chart (`force_overlay` outputs,
 * `barcolor`), which takes a second klinecharts indicator on the main pane.
 */
export function hasPineForceOverlay(name: string): boolean {
  const saved = getSavedPineIndicators().find((p) => p.name === name);
  if (!saved || saved.isMain) return false;
  if (saved.needsMainPane !== undefined) return saved.needsMainPane;
  try {
    const compiled = compileCached(saved.code, saved.version ?? 6);
    return compiled.meta.forceOverlay || compiled.meta.barcolors > 0 || compiled.kind === 'strategy';
  } catch {
    return false;
  }
}

/**
 * Register the klinecharts indicator for one copy of a saved script. Returns the names to pass to
 * `createIndicator`, or null when `savedName` is not a saved script (a built-in indicator).
 */
export function mountPine(savedName: string): { name: string; mainName?: string } | null {
  const saved = getSavedPineIndicators().find((p) => p.name === savedName);
  if (!saved) return null;
  return registerPineInstance(
    { savedName, code: saved.code, version: saved.version ?? 6, title: saved.title, shortTitle: saved.shortTitle, isMain: saved.isMain, defaults: saved.inputs.map((i) => i.defaultVal) },
    hasPineForceOverlay(savedName)
  );
}

/** forget the result of a copy taken off the chart */
export const unmountPine = releasePineInstance;

/** `redraw` makes the chart calculate its indicators again, for the last tick a copy had no time to calculate */
export const setPineRedrawer = setPineRedraw;

