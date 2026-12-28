// Pieces of request.security(): naming the symbol and timeframe, building higher-timeframe bars out of the
// chart's own, and laying a series of another timeframe over the bars of the chart.

import { isNa, NA, type Bar } from './values';

/** a series the script asked for and the run did not have: the key it is stored under in `requestData` */
export interface RequestNeed { symbol: string; timeframe: string; key: string }

/** "FX:EURUSD" is EURUSD; nothing at all means the symbol of the chart (returned as an empty text) */
export function normalizeSymbol(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  const i = s.lastIndexOf(':');
  return i >= 0 ? s.slice(i + 1) : s;
}

/** Pine's timeframe ("15", "240", "D", "3D", "W", "M") in the names the app and its server use; none for seconds */
export function pineTfToApp(tf: string): string | undefined {
  const m = /^(\d*)([SDWM]?)$/i.exec(String(tf).trim());
  if (!m) return undefined;
  const n = m[1] === '' ? 1 : Number(m[1]);
  if (!(n > 0)) return undefined;
  switch (m[2].toUpperCase()) {
    case '':
      if (n % 1440 === 0) return `${n / 1440}D`;
      return n % 60 === 0 && n <= 720 ? `${n / 60}h` : `${n}m`;
    case 'D': return `${n}D`;
    case 'W': return `${n}W`;
    case 'M': return `${n}M`;
    default: return undefined;
  }
}

const DAY = 86400000;
const MONTH_SECONDS = 2592000;

/** open time of the bar of `periodSec` that `t` falls in: days from midnight UTC, weeks from Monday, months from the 1st */
export function bucketStart(t: number, periodSec: number): number {
  if (periodSec === MONTH_SECONDS) {
    const d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  }
  const ms = periodSec * 1000;
  if (periodSec % 604800 === 0) {
    // 1970-01-05 was a Monday
    const origin = 4 * DAY;
    return Math.floor((t - origin) / ms) * ms + origin;
  }
  return Math.floor(t / ms) * ms;
}

/** the bars merged into bars of `periodSec`: first open, highest high, lowest low, last close, summed volume */
export function resampleBars(bars: Bar[], periodSec: number): Bar[] {
  const out: Bar[] = [];
  let cur: Bar | undefined;
  for (const b of bars) {
    const start = bucketStart(b.time, periodSec);
    if (cur && cur.time === start) {
      if (b.high > cur.high) cur.high = b.high;
      if (b.low < cur.low) cur.low = b.low;
      cur.close = b.close;
      cur.volume += b.volume;
    } else {
      cur = { time: start, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume };
      out.push(cur);
    }
  }
  return out;
}

export interface AlignInput {
  /** open times of the bars the values belong to, oldest first, and the length of the last one */
  childTimes: number[];
  childPeriodMs: number;
  values: any[];
  chartTimes: number[];
  chartPeriodMs: number;
  /** keep the values only on the chart bar where they appear, and na between */
  gaps: boolean;
  /** show the value of the bar that contains the chart bar even though it has not closed yet */
  lookahead: boolean;
  /** the last chart bar is still forming: it shows the forming bar of the other series */
  live: boolean;
}

/**
 * One value per chart bar from a series on another timeframe. Without lookahead a bar's value is shown from the
 * chart bar at whose close it is known, so history looks the way it did live; the forming bar of a live chart
 * shows the forming value. Gaps leave na between new values, no gaps carries the last value that was not na.
 */
export function alignSeries(o: AlignInput): any[] {
  const n = o.chartTimes.length;
  const c = o.childTimes.length;
  const out = new Array<any>(n);
  const childClose = (j: number) => (j + 1 < c ? o.childTimes[j + 1] : o.childTimes[j] + o.childPeriodMs);
  let started = -1; // last child bar that opened at or before the chart bar
  let closed = -1; // last child bar that has closed by the end of the chart bar
  let previous = -2;
  let held: any = NA;
  for (let i = 0; i < n; i++) {
    const open = o.chartTimes[i];
    const close = i + 1 < n ? o.chartTimes[i + 1] : open + o.chartPeriodMs;
    while (started + 1 < c && o.childTimes[started + 1] <= open) started++;
    while (closed + 1 < c && childClose(closed + 1) <= close) closed++;
    const idx = o.lookahead || (o.live && i === n - 1) ? started : closed;
    let v = idx >= 0 && o.values[idx] !== undefined ? o.values[idx] : NA;
    if (o.gaps) {
      out[i] = idx >= 0 && idx !== previous ? v : NA;
    } else {
      if (isNa(v)) v = held;
      else held = v;
      out[i] = v;
    }
    previous = idx;
  }
  return out;
}

export interface LowerInput {
  childTimes: number[];
  values: any[];
  chartTimes: number[];
  chartPeriodMs: number;
}

/** for each chart bar the values of the shorter bars that opened inside it, oldest first */
export function lowerTfSeries(o: LowerInput): any[][] {
  const n = o.chartTimes.length;
  const c = o.childTimes.length;
  const out = new Array<any[]>(n);
  let a = 0;
  for (let i = 0; i < n; i++) {
    const open = o.chartTimes[i];
    const close = i + 1 < n ? o.chartTimes[i + 1] : open + o.chartPeriodMs;
    while (a < c && o.childTimes[a] < open) a++;
    let b = a;
    while (b < c && o.childTimes[b] < close) b++;
    out[i] = o.values.slice(a, b).map((v) => (v === undefined ? NA : v));
  }
  return out;
}

/** a tuple, [a, b], is a plain array; a Pine array is one with the tag */
export const isTuple = (v: any): v is any[] => Array.isArray(v) && !(v as any).__isPineArray;

const pineArray = (items: any[]): any[] => {
  (items as any).__isPineArray = true;
  return items;
};

/** na, or a tuple of na when the expression is a tuple of `arity` values */
export const missing = (arity: number): any => (arity > 0 ? new Array(arity).fill(NA) : NA);

/** what security_lower_tf gives: an array of the values, or a tuple of arrays for a tuple expression */
export function lowerResult(values: any[], arity: number): any {
  if (arity === 0) return pineArray(values.map((v) => (v === undefined ? NA : v)));
  return Array.from({ length: arity }, (_, k) => pineArray(values.map((t) => (Array.isArray(t) && t[k] !== undefined ? t[k] : NA))));
}

