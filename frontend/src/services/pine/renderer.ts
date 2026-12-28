// Draws what a script produced onto a klinecharts pane.
//
// Every copy of a script on a chart gets its own klinecharts indicator with a name of its own, so the
// same script can be added twice, each with its own inputs and its own result. klinecharts takes the
// price scale of a pane from the `figures` of its indicators; the scripts' drawings are painted by
// `draw`, so each bar also carries two hidden figures (`__lo`, `__hi`) that hold the lowest and highest
// value anything of the script reaches on that bar. That is what keeps plots, hlines and absolute shapes
// inside the visible scale, and it needs nothing from the axis objects except `convertToPixel`.

import { registerIndicator } from 'klinecharts';
import type { IndicatorDrawParams, IndicatorSeries, IndicatorTooltipData, KLineData, TooltipLegend } from 'klinecharts';
import { execContextFor, fetchRequestedBars } from './context';
import { clearPineRuntimeDiagnostic, setPineRuntimeDiagnostic } from './diagnostics';
import { paintDrawings } from './drawPaint';
import { paintGlyph } from './glyphs';
import type { ColorBarsOut, FillOut, HlineOut, PlotOut, RunResult, ShapeOut } from './outputs';
import type { Bar } from './values';
import type { PineVer } from './versions';
import { pineColorNew, pineColorT } from './pineTaLib';
import { plainMessage } from './protocol';
import { paintOrders } from './orderMarks';
import { setScriptAlertSource } from './scriptAlerts';
import { setStrategyReport } from './strategyReports';
import { dropLive, runScript, type RunInput } from './workerClient';

// ---------------------------------------------------------------- what is drawn where

/**
 * `home` is the pane the script lives in (the main chart for an overlay script); `main` is the part a
 * script with a pane of its own draws on the main chart (force_overlay outputs and barcolor).
 */
export type Scope = 'home' | 'main';

export const owns = (scope: Scope, overlayScript: boolean, forceOverlay: boolean): boolean =>
  scope === 'main' ? forceOverlay && !overlayScript : overlayScript || !forceOverlay;

/** rows of the klinecharts result: the two scale figures per bar, and the run they came from */
export interface PineRows extends Array<{ __lo?: number; __hi?: number }> {
  __run?: RunResult;
}

const NO_ROW: { __lo?: number; __hi?: number } = Object.freeze({});

/** lowest and highest value any output of the script owned by `scope` reaches on each bar */
export function priceBounds(run: RunResult, scope: Scope, overlayScript: boolean): { lo: Float64Array; hi: Float64Array } {
  const n = run.n;
  const lo = new Float64Array(n).fill(Infinity);
  const hi = new Float64Array(n).fill(-Infinity);
  const put = (d: number, v: number) => {
    if (d < 0 || d >= n || !Number.isFinite(v)) return;
    if (v < lo[d]) lo[d] = v;
    if (v > hi[d]) hi[d] = v;
  };
  for (const p of run.plots) {
    if (!p.visible || !owns(scope, overlayScript, p.forceOverlay)) continue;
    const filled = p.style === 'histogram' || p.style === 'columns' || p.style === 'area' || p.style === 'areabr';
    for (let j = 0; j < n; j++) {
      const v = p.values[j];
      if (v !== v) continue;
      put(j + p.offset, v);
      if (filled) put(j + p.offset, p.histbase);
    }
  }
  if (scope === 'home') {
    for (const h of run.hlines) if (h.visible) for (let d = 0; d < n; d++) put(d, h.price);
  }
  for (const c of run.candles) {
    if (!owns(scope, overlayScript, c.forceOverlay)) continue;
    for (let j = 0; j < n; j++) { put(j, c.high[j]); put(j, c.low[j]); }
  }
  for (const s of run.shapes) {
    if (!s.visible || s.kind === 'arrow' || s.location !== 'absolute' || !owns(scope, overlayScript, s.forceOverlay)) continue;
    for (let j = 0; j < n; j++) if (s.flags[j]) put(j + s.offset, s.values[j]);
  }
  drawingBounds(run, scope, overlayScript, put);
  return { lo, hi };
}

/**
 * What labels, lines, boxes and polylines add to the scale: each point counts on the bar it sits on, a box on
 * every bar it spans. Anything further out than a few bars past the data is left out, as it is not on screen.
 */
function drawingBounds(run: RunResult, scope: Scope, overlayScript: boolean, put: (d: number, v: number) => void): void {
  const n = run.n;
  const d = run.drawings;
  if (!d || n === 0) return;
  const mine = (forceOverlay: boolean) => owns(scope, overlayScript, forceOverlay);
  const bar = (x: number): number => (x >= -0.5 && x <= n + 10 ? Math.min(n - 1, Math.max(0, Math.round(x))) : -1);
  const at = (x: number, v: number) => { const j = bar(x); if (j >= 0) put(j, v); };
  for (const l of d.labels) if (mine(l.forceOverlay) && l.yloc === 'price') at(l.x, l.y);
  for (const l of d.lines) {
    if (!mine(l.forceOverlay)) continue;
    at(l.x1, l.y1);
    at(l.x2, l.y2);
  }
  for (const p of d.polylines) if (mine(p.forceOverlay)) for (const q of p.points) at(q.index, q.price);
  for (const b of d.boxes) {
    if (!mine(b.forceOverlay)) continue;
    const lo = Math.min(b.left, b.right);
    const hi = Math.max(b.left, b.right);
    const from = b.extend === 'left' || b.extend === 'both' ? 0 : Math.max(0, Math.round(lo));
    const to = b.extend === 'right' || b.extend === 'both' ? n - 1 : Math.min(n - 1, Math.round(hi));
    for (let j = from; j <= to; j++) { put(j, b.top); put(j, b.bottom); }
  }
}

export function buildRows(run: RunResult, scope: Scope, overlayScript: boolean, length = run.n): PineRows {
  const { lo, hi } = priceBounds(run, scope, overlayScript);
  const rows: PineRows = new Array(Math.max(length, run.n));
  for (let i = 0; i < rows.length; i++) rows[i] = i < run.n && lo[i] <= hi[i] ? { __lo: lo[i], __hi: hi[i] } : NO_ROW;
  Object.defineProperty(rows, '__run', { value: run, enumerable: false });
  return rows;
}

// ---------------------------------------------------------------- painting

interface View {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** first and last bar index to paint */
  from: number;
  to: number;
  /** distance between bars, and width of a candle body */
  bar: number;
  gap: number;
  data: KLineData[];
  /** the y axis is the price axis, so a bar's high and low are positions on it */
  price: boolean;
  x(i: number): number;
  y(v: number): number;
}

const at = (a: ArrayLike<number>, j: number): number => (j >= 0 && j < a.length ? a[j] : NaN);
const DASH = { solid: [] as number[], dashed: [6, 4], dotted: [2, 3] };
const SHAPE_SIZE: Record<string, number> = { tiny: 6, small: 9, auto: 10, normal: 12, large: 16, huge: 22 };

/** line from the previous valid point to each valid point; `bridge` joins across na, otherwise na breaks the line */
function strokeLine(v: View, p: PlotOut, bridge: boolean, step: boolean): void {
  const { ctx } = v;
  ctx.lineWidth = p.linewidth;
  ctx.lineJoin = 'round';
  let px = NaN;
  let py = NaN;
  let color: string | undefined;
  let open = false;
  const flush = () => {
    if (open) {
      ctx.strokeStyle = color as string;
      ctx.stroke();
      open = false;
    }
    ctx.beginPath();
  };
  ctx.beginPath();
  for (let d = v.from; d <= v.to; d++) {
    const j = d - p.offset;
    const val = at(p.values, j);
    if (val !== val) {
      if (!bridge) { flush(); px = NaN; }
      continue;
    }
    const x = v.x(d);
    const y = v.y(val);
    if (px === px) {
      const col = p.colors[j];
      if (col === undefined) flush();
      else {
        if (!open || col !== color) {
          flush();
          color = col;
          ctx.moveTo(px, py);
          open = true;
        }
        if (step) ctx.lineTo(x, py);
        ctx.lineTo(x, y);
      }
    }
    px = x;
    py = y;
  }
  flush();
}

/**
 * Fill between two edges bar by bar. The piece between two bars takes the colour of its right-hand bar;
 * neighbouring pieces of one colour are filled in one go so no seams show.
 */
function fillRuns(v: View, top: (d: number) => number, bottom: (d: number) => number, colorAt: (d: number) => string | undefined): void {
  const { ctx } = v;
  let run: number[] = [];
  let color: string | undefined;
  const flush = () => {
    if (run.length >= 2 && color !== undefined) {
      ctx.beginPath();
      ctx.moveTo(v.x(run[0]), top(run[0]));
      for (let k = 1; k < run.length; k++) ctx.lineTo(v.x(run[k]), top(run[k]));
      for (let k = run.length - 1; k >= 0; k--) ctx.lineTo(v.x(run[k]), bottom(run[k]));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    run = [];
  };
  let prevValid = false;
  for (let d = v.from; d <= v.to; d++) {
    const t = top(d);
    const b = bottom(d);
    if (!(t === t && b === b)) { flush(); prevValid = false; continue; }
    const c = colorAt(d);
    if (prevValid && c !== undefined) {
      if (run.length === 0 || c !== color) {
        flush();
        run = [d - 1];
        color = c;
      }
      run.push(d);
    } else flush();
    prevValid = true;
  }
  flush();
}

const softer = (c: string): string => pineColorNew(c, Math.max(70, pineColorT(c))) ?? c;

function paintPlot(v: View, p: PlotOut): void {
  const { ctx } = v;
  const valueAt = (d: number) => at(p.values, d - p.offset);
  const colorAt = (d: number) => p.colors[d - p.offset];
  const base = v.y(p.histbase);
  switch (p.style) {
    case 'line': strokeLine(v, p, true, false); break;
    case 'linebr': strokeLine(v, p, false, false); break;
    case 'stepline': strokeLine(v, p, true, true); break;
    case 'stepline_diamond':
      strokeLine(v, p, true, true);
      for (let d = v.from; d <= v.to; d++) {
        const val = valueAt(d);
        const col = colorAt(d);
        if (val !== val || col === undefined) continue;
        const x = v.x(d);
        const y = v.y(val);
        const r = 2 + p.linewidth;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case 'histogram':
      ctx.lineWidth = Math.max(1, p.linewidth);
      for (let d = v.from; d <= v.to; d++) {
        const val = valueAt(d);
        const col = colorAt(d);
        if (val !== val || col === undefined) continue;
        const x = v.x(d);
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, base);
        ctx.lineTo(x, v.y(val));
        ctx.stroke();
      }
      break;
    case 'columns':
      for (let d = v.from; d <= v.to; d++) {
        const val = valueAt(d);
        const col = colorAt(d);
        if (val !== val || col === undefined) continue;
        const y = v.y(val);
        ctx.fillStyle = col;
        ctx.fillRect(v.x(d) - v.gap / 2, Math.min(y, base), v.gap, Math.max(1, Math.abs(y - base)));
      }
      break;
    case 'circles':
      for (let d = v.from; d <= v.to; d++) {
        const val = valueAt(d);
        const col = colorAt(d);
        if (val !== val || col === undefined) continue;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(v.x(d), v.y(val), 1 + p.linewidth * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'cross':
      ctx.lineWidth = 1;
      for (let d = v.from; d <= v.to; d++) {
        const val = valueAt(d);
        const col = colorAt(d);
        if (val !== val || col === undefined) continue;
        const x = v.x(d);
        const y = v.y(val);
        const r = 2 + p.linewidth * 1.5;
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
        ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
        ctx.stroke();
      }
      break;
    case 'area':
    case 'areabr':
      fillRuns(v, (d) => { const val = valueAt(d); return val === val ? v.y(val) : NaN; }, (d) => (valueAt(d) === valueAt(d) ? base : NaN),
        (d) => { const c = colorAt(d); return c === undefined ? undefined : softer(c); });
      strokeLine(v, p, p.style === 'area', false);
      break;
  }
}

function paintFill(v: View, f: FillOut, plots: Map<number, PlotOut>, hlines: Map<number, HlineOut>): void {
  const edge = (key: string): { y: (d: number) => number; offset: number } | null => {
    const [kind, site] = key.split(':');
    if (kind === 'plot') {
      const p = plots.get(Number(site));
      if (!p) return null;
      return { offset: p.offset, y: (d) => { const val = at(p.values, d - p.offset); return val === val ? v.y(val) : NaN; } };
    }
    const h = hlines.get(Number(site));
    if (!h || h.price !== h.price) return null;
    const y = v.y(h.price);
    return { offset: 0, y: () => y };
  };
  const a = edge(f.a);
  const b = edge(f.b);
  if (!a || !b) return;
  if (!f.gradient) {
    fillRuns(v, a.y, b.y, (d) => f.colors[d - a.offset]);
    return;
  }
  const g = f.gradient;
  const { ctx } = v;
  for (let d = v.from + 1; d <= v.to; d++) {
    const j = d - a.offset;
    const topColor = g.topColor[j];
    const bottomColor = g.bottomColor[j];
    const y0 = a.y(d - 1), y1 = a.y(d), y2 = b.y(d), y3 = b.y(d - 1);
    if (topColor === undefined || bottomColor === undefined || !(y0 === y0 && y1 === y1 && y2 === y2 && y3 === y3)) continue;
    const gradient = ctx.createLinearGradient(0, v.y(at(g.topValue, j)), 0, v.y(at(g.bottomValue, j)));
    gradient.addColorStop(0, topColor);
    gradient.addColorStop(1, bottomColor);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(v.x(d - 1), y0); ctx.lineTo(v.x(d), y1); ctx.lineTo(v.x(d), y2); ctx.lineTo(v.x(d - 1), y3);
    ctx.closePath();
    ctx.fill();
  }
}

function paintCandle(v: View, d: number, o: number, h: number, l: number, c: number, body: string, wick: string, border: string | undefined): void {
  if (!(o === o && h === h && l === l && c === c)) return;
  const { ctx } = v;
  const x = v.x(d);
  const yo = v.y(o), yc = v.y(c);
  ctx.strokeStyle = wick;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, v.y(h));
  ctx.lineTo(x, v.y(l));
  ctx.stroke();
  const top = Math.min(yo, yc);
  const height = Math.max(1, Math.abs(yo - yc));
  ctx.fillStyle = body;
  ctx.fillRect(x - v.gap / 2, top, v.gap, height);
  if (border) {
    ctx.strokeStyle = border;
    ctx.strokeRect(x - v.gap / 2 + 0.5, top + 0.5, Math.max(0, v.gap - 1), Math.max(0, height - 1));
  }
}

function paintOhlcBar(v: View, d: number, o: number, h: number, l: number, c: number, color: string): void {
  if (!(o === o && h === h && l === l && c === c)) return;
  const { ctx } = v;
  const x = v.x(d);
  const half = Math.max(2, v.gap / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, v.y(h)); ctx.lineTo(x, v.y(l));
  ctx.moveTo(x - half, v.y(o)); ctx.lineTo(x, v.y(o));
  ctx.moveTo(x, v.y(c)); ctx.lineTo(x + half, v.y(c));
  ctx.stroke();
}

/** a text bubble with a pointer; `pointUp` puts the pointer on its top edge */
function paintLabel(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, h: number, pointUp: boolean, color: string, textColor: string): void {
  const w = Math.max(h * 1.4, ctx.measureText(text).width + 8);
  const x = cx - w / 2;
  const y = cy - h / 2;
  const tip = 4;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  if (pointUp) { ctx.moveTo(cx - tip, y); ctx.lineTo(cx, y - tip); ctx.lineTo(cx + tip, y); }
  else { ctx.moveTo(cx - tip, y + h); ctx.lineTo(cx, y + h + tip); ctx.lineTo(cx + tip, y + h); }
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.fillText(text, cx, cy);
}

function paintShapes(v: View, s: ShapeOut, stack: Map<string, number>): void {
  const { ctx } = v;
  const size = SHAPE_SIZE[s.size] ?? SHAPE_SIZE.auto;
  const r = size / 2;
  for (let d = v.from; d <= v.to; d++) {
    const j = d - s.offset;
    if (j < 0 || j >= s.flags.length || !s.flags[j]) continue;
    const color = s.colors[j];
    if (color === undefined) continue;
    const bar = v.data[d];
    // where the shape sits, and which side of that point it grows towards
    let y: number;
    let side: 'above' | 'below' | 'center';
    switch (s.location) {
      case 'abovebar': if (v.price && bar) { y = v.y(bar.high) - 3; side = 'above'; } else { y = 4; side = 'below'; } break;
      case 'belowbar': if (v.price && bar) { y = v.y(bar.low) + 3; side = 'below'; } else { y = v.h - 4; side = 'above'; } break;
      case 'top': y = 4; side = 'below'; break;
      case 'bottom': y = v.h - 4; side = 'above'; break;
      default: {
        const val = s.values[j];
        if (!Number.isFinite(val)) continue;
        y = v.y(val);
        side = 'center';
      }
    }
    const key = `${d}:${s.location}`;
    const used = side === 'center' ? 0 : stack.get(key) ?? 0;
    if (side !== 'center') stack.set(key, used + size + 3);
    const cy = side === 'above' ? y - used - r : side === 'below' ? y + used + r : y;
    const x = v.x(d);
    const label = s.texts[j];
    ctx.font = `${Math.max(9, Math.round(size * 0.9))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (s.kind === 'char') {
      ctx.fillStyle = color;
      ctx.fillText(s.style, x, cy);
    } else if (s.style === 'labelup' || s.style === 'labeldown') {
      paintLabel(ctx, label ?? '', x, cy, size + 4, s.style === 'labelup', color, s.textColors[j] ?? '#FFFFFF');
      continue;
    } else paintGlyph(ctx, s.style, x, cy, r, color);
    if (label) {
      ctx.fillStyle = s.textColors[j] ?? color;
      ctx.fillText(label, x, side === 'above' ? cy - r - 7 : cy + r + 7);
    }
  }
}

function paintArrows(v: View, s: ShapeOut): void {
  const { ctx } = v;
  let maxAbs = 0;
  for (let j = 0; j < s.values.length; j++) if (s.flags[j]) maxAbs = Math.max(maxAbs, Math.abs(s.values[j]));
  if (!(maxAbs > 0)) return;
  for (let d = v.from; d <= v.to; d++) {
    const j = d - s.offset;
    if (j < 0 || j >= s.flags.length || !s.flags[j]) continue;
    const color = s.colors[j];
    const bar = v.data[d];
    if (color === undefined || !bar) continue;
    const val = s.values[j];
    const len = s.minheight + (s.maxheight - s.minheight) * (Math.abs(val) / maxAbs);
    const x = v.x(d);
    const up = val > 0;
    // a pane without a price scale has no bar high or low to hang from: up arrows rest on its bottom edge, down arrows on its top
    const tail = v.price ? (up ? v.y(bar.low) + 3 : v.y(bar.high) - 3) : up ? v.h - 4 - len : 4 + len;
    const tip = up ? tail + len : tail - len;
    ctx.fillStyle = color;
    ctx.beginPath();
    const head = 4;
    const toward = up ? 1 : -1;
    ctx.moveTo(x, tail);
    ctx.lineTo(x + head, tail + toward * head);
    ctx.lineTo(x + head / 2, tail + toward * head);
    ctx.lineTo(x + head / 2, tip);
    ctx.lineTo(x - head / 2, tip);
    ctx.lineTo(x - head / 2, tail + toward * head);
    ctx.lineTo(x - head, tail + toward * head);
    ctx.closePath();
    ctx.fill();
  }
}

function paintColorBars(v: View, b: ColorBarsOut, background: boolean): void {
  const { ctx } = v;
  for (let d = v.from; d <= v.to; d++) {
    const col = b.colors[d - b.offset];
    if (col === undefined) continue;
    if (background) {
      ctx.fillStyle = col;
      ctx.fillRect(v.x(d) - v.bar / 2, 0, v.bar + 0.5, v.h);
    } else {
      const k = v.data[d];
      if (k) paintCandle(v, d, k.open, k.high, k.low, k.close, col, col, col);
    }
  }
}

/** paint everything of `run` that belongs to `scope` */
export function paintRun(params: IndicatorDrawParams, run: RunResult, scope: Scope, overlayScript: boolean): void {
  const { ctx, bounding, xAxis, yAxis, barSpace, visibleRange, kLineDataList } = params;
  const w = bounding.width;
  const h = bounding.height;
  if (!(w > 0 && h > 0)) return;
  const from = Number.isFinite(visibleRange.realFrom) ? Math.floor(visibleRange.realFrom) - 2 : visibleRange.from - 2;
  const to = Number.isFinite(visibleRange.realTo) ? Math.ceil(visibleRange.realTo) + 2 : visibleRange.to + 2;
  const v: View = {
    ctx, w, h, from, to, data: kLineDataList,
    bar: barSpace.bar,
    gap: Math.max(1, barSpace.gapBar),
    price: scope === 'main' || overlayScript,
    x: (i) => xAxis.convertToPixel(i),
    y: (val) => yAxis.convertToPixel(val),
  };
  const mine = (forceOverlay: boolean) => owns(scope, overlayScript, forceOverlay);
  const plots = new Map(run.plots.map((p) => [p.site, p] as const));
  const hlines = new Map(run.hlines.map((hl) => [hl.site, hl] as const));

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  // klinecharts leaves the dash pattern of its grid lines set when it calls `draw`
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (v.price) for (const b of run.barcolors) paintColorBars(v, b, false);
  for (const b of run.bgcolors) if (mine(b.forceOverlay)) paintColorBars(v, b, true);
  for (const f of run.fills) {
    if (!f.visible) continue;
    const first = f.a.startsWith('plot:') ? plots.get(Number(f.a.slice(5))) : undefined;
    if (mine(first?.forceOverlay ?? false)) paintFill(v, f, plots, hlines);
  }
  if (scope === 'home') {
    for (const hl of run.hlines) {
      if (!hl.visible || hl.price !== hl.price) continue;
      const y = Math.round(v.y(hl.price)) + 0.5;
      ctx.strokeStyle = hl.color;
      ctx.lineWidth = hl.linewidth;
      ctx.setLineDash(DASH[hl.linestyle]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const c of run.candles) {
    if (!mine(c.forceOverlay)) continue;
    for (let d = from; d <= to; d++) {
      const col = c.colors[d];
      if (col === undefined || d < 0 || d >= c.open.length) continue;
      if (c.kind === 'bar') paintOhlcBar(v, d, c.open[d], c.high[d], c.low[d], c.close[d], col);
      else paintCandle(v, d, c.open[d], c.high[d], c.low[d], c.close[d], col, c.wickColors[d] ?? col, c.borderColors[d]);
    }
  }
  for (const p of run.plots) if (p.visible && mine(p.forceOverlay)) paintPlot(v, p);
  const stack = new Map<string, number>();
  for (const s of run.shapes) {
    if (!s.visible || !mine(s.forceOverlay)) continue;
    if (s.kind === 'arrow') paintArrows(v, s);
    else paintShapes(v, s, stack);
  }
  paintDrawings(v, run.drawings, mine);
  // the fills of a strategy belong to the price chart
  if (mine(true)) paintOrders(v, run.orders ?? []);
  ctx.restore();
}

// ---------------------------------------------------------------- one indicator per mounted copy

export interface PineInstanceSpec {
  /** saved script name (`PINE_...`), the key the store and the diagnostics use */
  savedName: string;
  code: string;
  /** the version of a script that has no `//@version` line */
  version?: PineVer;
  title: string;
  shortTitle: string;
  /** overlay script: everything is drawn on the main chart */
  isMain: boolean;
  defaults: unknown[];
}

/** a forming bar changes on every tick; recalculating the whole script that often would starve the page */
const TICK_MIN_MS = 250;
/** how long fetched bars of another symbol are used before they are fetched again, and how many rounds of fetching a run may take */
const REQUEST_TTL_MS = 60000;
const REQUEST_ROUNDS = 3;
/** how long the bars of another symbol are waited for; without them the script runs with na where it needed them */
const REQUEST_FETCH_MS = 15000;

/** what `p` gives, or null when it fails or `ms` pass without an answer */
const orNull = <T,>(p: Promise<T | null>, ms: number): Promise<T | null> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, () => { clearTimeout(timer); resolve(null); });
  });
let liveSeq = 0;

const spacingSeconds = (data: KLineData[]): number => {
  let best = Infinity;
  for (let i = Math.max(1, data.length - 100); i < data.length; i++) {
    const d = (data[i].timestamp - data[i - 1].timestamp) / 1000;
    if (d > 0 && d < best) best = d;
  }
  return Number.isFinite(best) ? best : 0;
};

/** identity of the data a run was made from; `shape` leaves out the forming bar */
function dataKeys(data: KLineData[], params: unknown[]): { sig: string; shape: string } {
  const n = data.length;
  const last = data[n - 1];
  const first = data[0];
  const mid = data[n >> 1];
  const shape = `${n}|${first.timestamp}|${first.close}|${mid.timestamp}|${mid.close}|${last.timestamp}|${JSON.stringify(params)}`;
  return { shape, sig: `${shape}|${last.open}|${last.high}|${last.low}|${last.close}|${last.volume ?? 0}` };
}

/** the result of one copy of a script, shared by its pane part and its main-chart part */
export class PineInstance {
  private done: { sig: string; shape: string; run: RunResult; at: number } | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private lastMs = 0;
  private views = new Map<Scope, PineRows>();
  /** bars fetched for request.security(), by `symbol|seconds`; kept for a while so a recalculation does not fetch again */
  private fetched = new Map<string, { bars: Bar[]; at: number }>();
  /** what the worker keeps for the forming bar of this copy is kept under this name */
  private readonly session = `pine${++liveSeq}`;
  /** the newest data a call was given while the last result was still fresh, and the timer that calculates it */
  private latest: { data: KLineData[]; params: unknown[] } | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** makes the chart calculate its indicators again; set by the chart that shows this copy */
  onStale: (() => void) | undefined;
  disposed = false;

  constructor(readonly spec: PineInstanceSpec) {}

  /** rows for klinecharts; resolves at once when only the forming bar moved and a result is fresh enough */
  async rows(data: KLineData[], params: unknown[], scope: Scope): Promise<PineRows> {
    const run = await this.run(data, params);
    if (!run) return buildRowsEmpty(data.length);
    const cached = this.views.get(scope);
    if (cached && cached.__run === run && cached.length >= data.length) return cached;
    const rows = buildRows(run, scope, this.spec.isMain, data.length);
    this.views.set(scope, rows);
    return rows;
  }

  run(data: KLineData[], params: unknown[]): Promise<RunResult | null> {
    if (this.disposed || data.length === 0) return Promise.resolve(null);
    const { sig, shape } = dataKeys(data, params);
    const done = this.done;
    if (done && done.sig === sig) return Promise.resolve(done.run);
    if (done && done.shape === shape && Date.now() - done.at < Math.max(TICK_MIN_MS, this.lastMs * 2)) {
      this.refreshLater(data, params);
      return Promise.resolve(done.run);
    }
    const job = this.chain.then(() => this.calculate(data, params));
    this.chain = job.catch(() => undefined);
    return job;
  }

  /**
   * The forming bar moved while the last result was still fresh and was answered with it. Calculate the newest
   * data once that time is over and have the chart draw it, so the last tick of a burst is never left out.
   */
  private refreshLater(data: KLineData[], params: unknown[]): void {
    this.latest = { data, params };
    if (this.timer !== undefined || !this.onStale || !this.done) return;
    const wait = Math.max(TICK_MIN_MS, this.lastMs * 2) - (Date.now() - this.done.at);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const l = this.latest;
      this.latest = undefined;
      if (!l || this.disposed) return;
      this.run(l.data, l.params).then(() => { if (!this.disposed) this.onStale?.(); }, () => undefined);
    }, Math.max(20, wait + 10));
  }

  private async calculate(data: KLineData[], params: unknown[]): Promise<RunResult | null> {
    if (this.disposed || data.length === 0) return null;
    const { sig, shape } = dataKeys(data, params);
    if (this.done?.sig === sig) return this.done.run;
    const spacing = spacingSeconds(data);
    const bars = data.map((k) => ({ time: k.timestamp, open: k.open, high: k.high, low: k.low, close: k.close, volume: k.volume ?? 0 }));
    const started = Date.now();
    try {
      const ctx = execContextFor(spacing, bars[bars.length - 1].time);
      const run = await this.runWithRequests({ code: this.spec.code, version: this.spec.version, bars, ctx, inputs: params as any[], session: this.session });
      // the copy was taken off the chart while it ran: its reports were cleared and must stay cleared
      if (this.disposed) return null;
      this.lastMs = Date.now() - started;
      this.done = { sig, shape, run, at: Date.now() };
      report(this.spec.savedName, run);
      setStrategyReport(this.spec.savedName, run.strategy ? { ...run.strategy, title: run.strategy.title || this.spec.title } : null);
      setScriptAlertSource(this.spec.savedName, {
        script: this.spec.savedName, title: this.spec.title, symbol: ctx.symbol ?? '', alerts: run.alerts,
        periodMs: bars.length > 1 ? bars[bars.length - 1].time - bars[bars.length - 2].time : 0,
        lastBarTime: bars[bars.length - 1].time,
      });
      return run;
    } catch (err) {
      this.done = null;
      if (this.disposed) return null;
      const e = err as { message?: string; line?: number };
      setPineRuntimeDiagnostic(this.spec.savedName, { level: 'error', message: plainMessage(String(e?.message ?? err)), line: e?.line, timestamp: Date.now() });
      return null;
    }
  }

  /**
   * Run the script; when it asked for bars it did not have (another symbol, a shorter timeframe), fetch them and
   * run it again, up to a few rounds because what a script asks for can depend on what it got.
   */
  private async runWithRequests(input: RunInput): Promise<RunResult> {
    const span = input.bars[input.bars.length - 1].time - input.bars[0].time;
    const fresh = () => {
      const data: Record<string, Bar[]> = {};
      const now = Date.now();
      for (const [key, v] of this.fetched) {
        const sec = Number(key.slice(key.lastIndexOf('|') + 1));
        if (now - v.at < Math.min(REQUEST_TTL_MS, (sec * 1000) / 2)) data[key] = v.bars;
        else this.fetched.delete(key);
      }
      return data;
    };
    let requestData = fresh();
    let run = await runScript({ ...input, requestData });
    for (let round = 0; round < REQUEST_ROUNDS && run.requests.length > 0; round++) {
      const missing = run.requests.filter((r) => !(r.key in requestData));
      const got = await Promise.all(missing.map(async (r) => [r.key, await orNull(fetchRequestedBars(r, span), REQUEST_FETCH_MS)] as const));
      let any = false;
      for (const [key, bars] of got) {
        if (!bars) continue;
        this.fetched.set(key, { bars, at: Date.now() });
        requestData = { ...requestData, [key]: bars };
        any = true;
      }
      if (!any) break;
      run = await runScript({ ...input, requestData });
    }
    // a run that stopped for want of bars that did not come is made once more without them: it gives na where it
    // needed them, and when it fails, the failure is shown, not held back to wait for bars that are not coming
    if (run.partial) run = await runScript({ ...input, requestData, giveUp: true });
    return run;
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.latest = undefined;
    this.onStale = undefined;
    dropLive(this.session);
    this.fetched.clear();
    this.done = null;
    this.views.clear();
  }
}

const buildRowsEmpty = (n: number): PineRows => new Array(n).fill(NO_ROW) as PineRows;

function report(name: string, run: RunResult): void {
  const warnings = run.warnings;
  if (run.explain.length) setPineRuntimeDiagnostic(name, { level: 'warning', message: run.explain.join(' '), timestamp: Date.now(), warnings, explain: run.explain });
  else if (warnings.length) setPineRuntimeDiagnostic(name, { level: 'warning', message: warnings.join(' '), timestamp: Date.now(), warnings });
  else clearPineRuntimeDiagnostic(name);
}

const instances = new Map<string, { inst: PineInstance; mainName?: string }>();
const copies = new Map<string, number>();
let counter = 0;

const HIDDEN_FIGURES = [
  { key: '__lo', title: '', type: 'line' },
  { key: '__hi', title: '', type: 'line' },
];

function formatValue(v: number, precision: number): string {
  if (v !== v) return 'n/a';
  return Math.abs(v) >= 1e9 ? v.toExponential(3) : v.toFixed(Math.min(8, Math.max(2, precision)));
}

/** decimals that show the size of the script's values in a pane of its own */
function precisionFor(run: RunResult): number {
  let max = 0;
  for (const p of run.plots) for (let i = 0; i < run.n; i++) { const a = Math.abs(p.values[i]); if (a > max && a < 1e12) max = a; }
  for (const h of run.hlines) if (Number.isFinite(h.price)) max = Math.max(max, Math.abs(h.price));
  return max > 0 ? Math.min(8, Math.max(2, 3 - Math.floor(Math.log10(max)))) : 2;
}

/** the klinecharts indicator template for one part of a copy */
export function indicatorTemplate(name: string, inst: PineInstance, scope: Scope) {
  const { spec } = inst;
  const overlay = spec.isMain || scope === 'main';
  return {
    name,
    shortName: scope === 'main' ? '' : spec.shortTitle || spec.title,
    series: (overlay ? 'price' : 'normal') as IndicatorSeries,
    calcParams: spec.defaults as any[],
    shouldOhlc: false,
    shouldFormatBigNumber: false,
    figures: HIDDEN_FIGURES,
    calc: async (data: KLineData[], indicator: { calcParams: any[]; precision?: number }) => {
      const rows = await inst.rows(data, indicator.calcParams, scope);
      if (!overlay && rows.__run) indicator.precision = precisionFor(rows.__run);
      return rows;
    },
    draw: (params: IndicatorDrawParams): boolean => {
      const run = (params.indicator.result as PineRows | undefined)?.__run;
      if (run) {
        try {
          paintRun(params, run, scope, spec.isMain);
        } catch (err) {
          // a drawing mistake must not take the chart down; the script's own errors are reported elsewhere
          console.warn('[Pine] could not draw', spec.title, err);
        }
      }
      return true;
    },
    createTooltipDataSource: ({ indicator, crosshair, kLineDataList }: { indicator: { result: unknown; precision: number }; crosshair: { dataIndex?: number }; kLineDataList: KLineData[] }): IndicatorTooltipData => {
      const run = (indicator.result as PineRows | undefined)?.__run;
      const index = crosshair.dataIndex ?? kLineDataList.length - 1;
      const values: TooltipLegend[] = [];
      if (run && scope === 'home' && !spec.isMain) {
        for (const p of run.plots) {
          if (!p.visible || p.forceOverlay) continue;
          const j = index - p.offset;
          const color = p.colors[j] ?? p.color;
          values.push({ title: { text: `${p.title}: `, color }, value: { text: formatValue(at(p.values, j), indicator.precision), color } });
        }
      }
      return { name: scope === 'main' ? '' : spec.shortTitle || spec.title, calcParamsText: '', icons: [], values };
    },
  };
}

/**
 * Register the klinecharts indicator for one copy of a script on a chart. Returns the names to give to
 * `createIndicator`: `name` for the script's own pane, and `mainName` for the part that draws on the main
 * chart when `withMainPart` is set.
 */
export function registerPineInstance(spec: PineInstanceSpec, withMainPart: boolean): { name: string; mainName?: string } {
  const inst = new PineInstance(spec);
  const name = `${spec.savedName}#${++counter}`;
  registerIndicator(indicatorTemplate(name, inst, 'home') as any);
  let mainName: string | undefined;
  if (withMainPart && !spec.isMain) {
    mainName = `${name}~main`;
    registerIndicator(indicatorTemplate(mainName, inst, 'main') as any);
  }
  instances.set(name, { inst, mainName });
  copies.set(spec.savedName, (copies.get(spec.savedName) ?? 0) + 1);
  return { name, mainName };
}

/** forget the result of a copy that left the chart (klinecharts cannot unregister the indicator itself) */
/**
 * `redraw` makes the chart calculate its indicators again. A copy calls it when it has newer data than the chart
 * shows: ticks that came while its last result was still fresh.
 */
export function setPineRedraw(name: string, redraw: (() => void) | null): void {
  const entry = instances.get(name);
  if (entry) entry.inst.onStale = redraw ?? undefined;
}

export function releasePineInstance(name: string): void {
  const entry = instances.get(name);
  if (!entry) return;
  instances.delete(name);
  entry.inst.dispose();
  const saved = entry.inst.spec.savedName;
  const left = (copies.get(saved) ?? 1) - 1;
  if (left > 0) copies.set(saved, left);
  else {
    copies.delete(saved);
    clearPineRuntimeDiagnostic(saved);
    setScriptAlertSource(saved, null);
    setStrategyReport(saved, null);
  }
}
