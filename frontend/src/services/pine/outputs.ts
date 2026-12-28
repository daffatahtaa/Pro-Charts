// What a script draws: plots, hlines, fills, shapes, background and bar colours, custom candles.
// Collected per call site while the script runs, then handed to the renderer as plain data (typed
// arrays and string arrays only, so the result can cross the worker boundary).

import { DrawingLimits, DrawingStore, DrawingsOut, emptyDrawings, hasDrawings } from './drawings';
import type { RequestNeed } from './requests';
import type { Marker } from './strategyBroker';
import type { StrategyReport } from './strategyTypes';
import { AlertEventOut, AlertFreq, AlertsOut, emptyAlerts, fillPlaceholders } from './scriptAlerts';
import { PineError } from './values';

/** what a message placeholder can name, without the plots (those are read when the run ends) */
export type AlertFacts = Omit<import('./scriptAlerts').PlaceholderFacts, 'plot'>;

export type PlotStyle =
  | 'line' | 'linebr' | 'stepline' | 'stepline_diamond' | 'histogram' | 'columns' | 'circles' | 'cross' | 'area' | 'areabr';

export interface PlotOut {
  site: number;
  title: string;
  style: PlotStyle;
  linewidth: number;
  /** colour used when a bar has no colour of its own */
  color: string;
  offset: number;
  /** false for display.none */
  visible: boolean;
  histbase: number;
  forceOverlay: boolean;
  values: Float64Array;
  colors: Array<string | undefined>;
}

export interface HlineOut {
  site: number;
  title: string;
  price: number;
  color: string;
  linestyle: 'solid' | 'dashed' | 'dotted';
  linewidth: number;
  visible: boolean;
}

export interface FillOut {
  site: number;
  /** `plot:<site>` or `hline:<site>` */
  a: string;
  b: string;
  title: string;
  colors: Array<string | undefined>;
  /** gradient fills: price levels and colours at the top and bottom, per bar */
  gradient?: { topValue: Float64Array; bottomValue: Float64Array; topColor: Array<string | undefined>; bottomColor: Array<string | undefined> };
  visible: boolean;
}

export type ShapeKind = 'shape' | 'char' | 'arrow';

export interface ShapeOut {
  site: number;
  kind: ShapeKind;
  title: string;
  /** shape.* name without the prefix, or the character for plotchar */
  style: string;
  location: string;
  size: string;
  offset: number;
  visible: boolean;
  forceOverlay: boolean;
  /** 1 where the shape is drawn; for arrows -1/1 gives the direction through `values` */
  flags: Uint8Array;
  values: Float64Array;
  colors: Array<string | undefined>;
  texts: Array<string | undefined>;
  textColors: Array<string | undefined>;
  minheight: number;
  maxheight: number;
}

export interface ColorBarsOut {
  site: number;
  offset: number;
  forceOverlay: boolean;
  colors: Array<string | undefined>;
}

export interface CandleOut {
  site: number;
  kind: 'candle' | 'bar';
  title: string;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  colors: Array<string | undefined>;
  wickColors: Array<string | undefined>;
  borderColors: Array<string | undefined>;
  forceOverlay: boolean;
}

export interface RunResult {
  n: number;
  plots: PlotOut[];
  hlines: HlineOut[];
  fills: FillOut[];
  shapes: ShapeOut[];
  bgcolors: ColorBarsOut[];
  barcolors: ColorBarsOut[];
  candles: CandleOut[];
  /** labels, lines, boxes, tables, polylines and linefills that are alive at the end of the run */
  drawings: DrawingsOut;
  /** alertcondition() declarations and the alert events of the last bars */
  alerts: AlertsOut;
  /** series of other symbols or timeframes the script asked for and the run did not have */
  requests: RequestNeed[];
  /** the run stopped before its last bar for want of those series, to be run again once it has them (what it drew is only the start) */
  partial?: boolean;
  /** what the Strategy Tester shows, for a script declared with strategy() */
  strategy: StrategyReport | null;
  /** where the strategy's orders were filled, for the chart */
  orders: Marker[];
  warnings: string[];
  /** why the chart shows nothing; empty when something is drawn */
  explain: string[];
}

const MAX_PLOT_COUNT = 64;

const blankColors = (n: number) => new Array<string | undefined>(n).fill(undefined);
const nanArray = (n: number) => new Float64Array(n).fill(NaN);

export class Outputs {
  readonly plots = new Map<number, PlotOut>();
  readonly hlines = new Map<number, HlineOut>();
  readonly fills = new Map<number, FillOut>();
  readonly shapes = new Map<number, ShapeOut>();
  readonly bgcolors = new Map<number, ColorBarsOut>();
  readonly barcolors = new Map<number, ColorBarsOut>();
  readonly candles = new Map<number, CandleOut>();
  readonly warnings: string[] = [];
  readonly drawings: DrawingStore;
  readonly alerts: AlertsOut = emptyAlerts();
  readonly requests: RequestNeed[] = [];
  private readonly alertDrafts: Array<Omit<AlertEventOut, 'message'> & { template: string; facts: AlertFacts }> = [];
  constructor(readonly n: number, drawingLimits: Partial<DrawingLimits> = {}) {
    this.drawings = new DrawingStore(drawingLimits);
  }

  declareAlert(title: string, message: string): void {
    if (!this.alerts.conditions.some((c) => c.title === title)) this.alerts.conditions.push({ title, message });
  }
  /** an alert that fired on `bar`; its message is completed when the run ends, once every plot has its value */
  alertEvent(e: Omit<AlertEventOut, 'message' | 'freq'> & { message: string; freq?: AlertFreq }, facts: AlertFacts): void {
    this.alertDrafts.push({ title: e.title, bar: e.bar, time: e.time, price: e.price, freq: e.freq ?? 'bar', template: e.message, facts });
  }

  warn(message: string): void {
    if (!this.warnings.includes(message) && this.warnings.length < 50) this.warnings.push(message);
  }

  plot(site: number, init: () => Omit<PlotOut, 'site' | 'values' | 'colors'>): PlotOut {
    let p = this.plots.get(site);
    if (!p) {
      p = { site, ...init(), values: nanArray(this.n), colors: blankColors(this.n) };
      this.plots.set(site, p);
    }
    return p;
  }

  shape(site: number, init: () => Omit<ShapeOut, 'site' | 'flags' | 'values' | 'colors' | 'texts' | 'textColors'>): ShapeOut {
    let s = this.shapes.get(site);
    if (!s) {
      s = {
        site, ...init(), flags: new Uint8Array(this.n), values: nanArray(this.n), colors: blankColors(this.n),
        texts: blankColors(this.n), textColors: blankColors(this.n),
      };
      this.shapes.set(site, s);
    }
    return s;
  }

  colorBars(map: Map<number, ColorBarsOut>, site: number, offset: number, forceOverlay: boolean): ColorBarsOut {
    let c = map.get(site);
    if (!c) {
      c = { site, offset, forceOverlay, colors: blankColors(this.n) };
      map.set(site, c);
    }
    return c;
  }

  candle(site: number, kind: 'candle' | 'bar', title: string, forceOverlay: boolean): CandleOut {
    let c = this.candles.get(site);
    if (!c) {
      c = {
        site, kind, title, open: nanArray(this.n), high: nanArray(this.n), low: nanArray(this.n), close: nanArray(this.n),
        colors: blankColors(this.n), wickColors: blankColors(this.n), borderColors: blankColors(this.n), forceOverlay,
      };
      this.candles.set(site, c);
    }
    return c;
  }

  private finishAlerts(): AlertsOut {
    const plots = [...this.plots.values()].sort((a, b) => a.site - b.site);
    const events = this.alertDrafts.map((d): AlertEventOut => {
      const plot = (key: string): number => {
        const slot = /^plot_(\d+)$/.exec(key);
        const p = slot ? plots[Number(slot[1])] : plots.find((x) => x.title === key);
        return p ? p.values[d.bar] ?? NaN : NaN;
      };
      const message = fillPlaceholders(d.template, { ...d.facts, plot });
      return { title: d.title, message, bar: d.bar, time: d.time, price: d.price, freq: d.freq };
    });
    return { conditions: this.alerts.conditions, events, anyCall: this.alerts.anyCall };
  }

  /**
   * A script may have 64 plot counts. The reference counts more than one for a call with series colours (up to
   * seven for plotcandle) and for a fill with a series colour; counting one for each call is the least it can be,
   * so a script refused here is refused there too.
   */
  private checkPlotCount(): void {
    const count = this.plots.size + this.shapes.size + this.candles.size + this.bgcolors.size + this.barcolors.size + this.alerts.conditions.length;
    if (count > MAX_PLOT_COUNT) throw new PineError(`The script uses ${count} plot counts; a script can have at most ${MAX_PLOT_COUNT}.`);
  }

  finish(extraWarnings: string[] = [], timeAt: (i: number) => number = () => NaN, strategy: { report: StrategyReport; orders: Marker[] } | null = null): RunResult {
    this.checkPlotCount();
    const sorted = <T extends { site: number }>(m: Map<number, T>) => [...m.values()].sort((a, b) => a.site - b.site);
    const result: RunResult = {
      n: this.n,
      plots: sorted(this.plots),
      hlines: sorted(this.hlines),
      fills: sorted(this.fills),
      shapes: sorted(this.shapes),
      bgcolors: sorted(this.bgcolors),
      barcolors: sorted(this.barcolors),
      candles: sorted(this.candles),
      drawings: this.drawings.snapshot(this.n, timeAt),
      alerts: this.finishAlerts(),
      requests: this.requests,
      strategy: strategy?.report ?? null,
      orders: strategy?.orders ?? [],
      warnings: [...this.warnings, ...extraWarnings],
      explain: [],
    };
    result.explain = explainEmpty(result);
    return result;
  }
}

// ------------------------------------------------------------ "why is it empty"

/** colour string with alpha zero ("rgba(...,0)" or "#RRGGBB00") */
export function isFullyTransparent(c: string | undefined): boolean {
  if (!c) return false;
  const m = /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/i.exec(c);
  if (m) return Number(m[1]) <= 0;
  return /^#[0-9a-f]{6}00$/i.test(c);
}

const drawnColors = (colors: Array<string | undefined>) => colors.some((c) => c !== undefined && !isFullyTransparent(c));

/**
 * Reasons nothing is visible, in plain words. Returns an empty list when at least one output has
 * something to draw. Calls that draw nothing on their own (title or plot count) are listed too when
 * other outputs are visible, but only as individual notes through `warnings`.
 */
export function explainEmpty(r: RunResult): string[] {
  const reasons: string[] = [];
  let visible = false;
  for (const p of r.plots) {
    if (!p.visible) {
      reasons.push(`"${p.title}" is hidden by display.none.`);
      continue;
    }
    let anyValue = false;
    for (let i = 0; i < r.n; i++) if (p.values[i] === p.values[i]) { anyValue = true; break; }
    if (!anyValue) {
      reasons.push(`"${p.title}" is na on every bar (not enough bars for its length, or its condition is never met).`);
      continue;
    }
    if (!drawnColors(p.colors)) {
      reasons.push(`"${p.title}" has values but its colour is na or fully transparent on every bar.`);
      continue;
    }
    visible = true;
  }
  for (const s of r.shapes) {
    if (!s.visible) {
      reasons.push(`"${s.title}" is hidden by display.none.`);
      continue;
    }
    let any = false;
    for (let i = 0; i < r.n; i++) if (s.flags[i]) { any = true; break; }
    if (!any) {
      reasons.push(`"${s.title}" never fired: its condition was false on every bar.`);
      continue;
    }
    if (!drawnColors(s.colors)) {
      reasons.push(`"${s.title}" fired but its colour is fully transparent.`);
      continue;
    }
    visible = true;
  }
  for (const h of r.hlines) {
    if (h.visible && h.price === h.price && !isFullyTransparent(h.color)) visible = true;
    else reasons.push(`hline "${h.title}" is hidden, na or transparent.`);
  }
  for (const b of [...r.bgcolors, ...r.barcolors]) {
    if (drawnColors(b.colors)) visible = true;
    else reasons.push('bgcolor/barcolor never sets a visible colour.');
  }
  for (const c of r.candles) {
    let any = false;
    for (let i = 0; i < r.n; i++) if (c.open[i] === c.open[i] && c.close[i] === c.close[i]) { any = true; break; }
    if (any && drawnColors(c.colors)) visible = true;
    else reasons.push(`"${c.title}" candles are all na or transparent.`);
  }
  if (visible || hasDrawings(r.drawings ?? emptyDrawings()) || (r.orders?.length ?? 0) > 0) return [];
  const empty = r.plots.length + r.shapes.length + r.hlines.length + r.bgcolors.length + r.barcolors.length + r.candles.length === 0;
  if (r.strategy && empty) return ['The strategy placed no orders on these bars, so there is nothing to mark on the chart and the Strategy Tester has no trades.'];
  if (r.plots.length + r.shapes.length + r.hlines.length + r.bgcolors.length + r.barcolors.length + r.candles.length === 0 && r.alerts && (r.alerts.conditions.length > 0 || r.alerts.anyCall)) {
    return ['The script only sets alerts, so nothing is drawn. Create an alert on it from the Alerts panel.'];
  }
  if (r.plots.length + r.shapes.length + r.hlines.length + r.bgcolors.length + r.barcolors.length + r.candles.length === 0) {
    return ['The script ran but never called plot, plotshape, plotchar, plotarrow, plotcandle, hline, fill, bgcolor, label.new, line.new, box.new, table.new or polyline.new, so nothing is drawn.'];
  }
  return reasons;
}
