// Stateful technical-analysis functions. Every call site of a ta.* function owns a state object `st`
// that keeps what the function needs from earlier bars, so a function is evaluated once per bar with the
// current value of its arguments.

import type { Rt } from './values';
import { calendarFields } from './values';

type St = Record<string, any>;
const nan = NaN;
const isN = (v: any) => v === undefined || v === null || v !== v;
const sub = (st: St, k: string): St => (st[k] ??= {});
const nz = (v: number, r = 0) => (isN(v) ? r : v);

/** append to the history of values this call site has seen; returns the history */
function hist(st: St, key: string, v: number): number[] {
  const b: number[] = (st[key] ??= []);
  b.push(v);
  return b;
}

// ------------------------------------------------------------ moving averages

export function smaStep(st: St, src: number, len: number): number {
  const b = hist(st, 'b', src);
  len = Math.trunc(len);
  if (!(len >= 1) || b.length < len) return nan;
  let s = 0;
  for (let i = b.length - len; i < b.length; i++) {
    const x = b[i];
    if (isN(x)) return nan;
    s += x;
  }
  return s / len;
}

function recursiveAvg(st: St, src: number, len: number, alpha: number): number {
  const seed = smaStep(sub(st, 'seed'), src, len);
  const prev = st.prev;
  const v = isN(prev) ? seed : alpha * src + (1 - alpha) * prev;
  st.prev = v;
  return v;
}
export const emaStep = (st: St, src: number, len: number) => recursiveAvg(st, src, len, 2 / (Math.trunc(len) + 1));
export const rmaStep = (st: St, src: number, len: number) => recursiveAvg(st, src, len, 1 / Math.trunc(len));

export function wmaStep(st: St, src: number, len: number): number {
  const b = hist(st, 'b', src);
  len = Math.trunc(len);
  if (!(len >= 1) || b.length < len) return nan;
  let s = 0;
  for (let k = 0; k < len; k++) {
    const x = b[b.length - len + k];
    if (isN(x)) return nan;
    s += x * (k + 1);
  }
  return s / ((len * (len + 1)) / 2);
}

function hmaStep(st: St, src: number, len: number): number {
  len = Math.trunc(len);
  const a = wmaStep(sub(st, 'a'), src, Math.trunc(len / 2));
  const b = wmaStep(sub(st, 'b2'), src, len);
  return wmaStep(sub(st, 'c'), 2 * a - b, Math.max(1, Math.round(Math.sqrt(len))));
}

function swmaStep(st: St, src: number): number {
  const b = hist(st, 'b', src);
  if (b.length < 4) return nan;
  const n = b.length;
  return (b[n - 4] * 1 + b[n - 3] * 2 + b[n - 2] * 2 + b[n - 1] * 1) / 6;
}

function almaStep(st: St, src: number, len: number, offset = 0.85, sigma = 6, floor = false): number {
  const b = hist(st, 'b', src);
  len = Math.trunc(len);
  if (b.length < len) return nan;
  const m = floor ? Math.floor(offset * (len - 1)) : offset * (len - 1);
  const s = len / sigma;
  let norm = 0;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.exp(-((i - m) * (i - m)) / (2 * s * s));
    norm += w;
    sum += b[b.length - len + i] * w;
  }
  return sum / norm;
}

// ------------------------------------------------------------- window stats

function windowOf(b: number[], len: number): number[] | null {
  len = Math.trunc(len);
  if (!(len >= 1) || b.length < len) return null;
  return b.slice(b.length - len);
}

function stdevStep(st: St, src: number, len: number, biased = true): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w) return nan;
  let m = 0;
  for (const x of w) {
    if (isN(x)) return nan;
    m += x;
  }
  m /= w.length;
  let s = 0;
  for (const x of w) s += (x - m) * (x - m);
  return Math.sqrt(s / (biased ? w.length : w.length - 1));
}

function varianceStep(st: St, src: number, len: number, biased = true): number {
  const v = stdevStep(st, src, len, biased);
  return v * v;
}

function devStep(st: St, src: number, len: number): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w) return nan;
  let m = 0;
  for (const x of w) {
    if (isN(x)) return nan;
    m += x;
  }
  m /= w.length;
  let s = 0;
  for (const x of w) s += Math.abs(x - m);
  return s / w.length;
}

function highestStep(st: St, src: number, len: number): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w) return nan;
  let m = -Infinity;
  let any = false;
  for (const x of w) if (!isN(x)) { any = true; if (x > m) m = x; }
  return any ? m : nan;
}
function lowestStep(st: St, src: number, len: number): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w) return nan;
  let m = Infinity;
  let any = false;
  for (const x of w) if (!isN(x)) { any = true; if (x < m) m = x; }
  return any ? m : nan;
}

function extremeBars(st: St, src: number, len: number, high: boolean): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w) return nan;
  let best = nan;
  let at = -1;
  for (let i = 0; i < w.length; i++) {
    const x = w[i];
    if (isN(x)) continue;
    if (at < 0 || (high ? x >= best : x <= best)) { best = x; at = i; }
  }
  return at < 0 ? nan : at - (w.length - 1);
}

function medianStep(st: St, src: number, len: number): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w || w.some(isN)) return nan;
  const s = [...w].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function changeStep(st: St, src: any, len = 1): any {
  const b: any[] = (st.b ??= []);
  b.push(src);
  const k = Math.trunc(len);
  if (b.length <= k) return typeof src === 'boolean' ? false : nan;
  const p = b[b.length - 1 - k];
  if (typeof src === 'boolean' || typeof p === 'boolean') return Boolean(src) !== Boolean(p);
  return src - p;
}

function linregStep(st: St, src: number, len: number, offset = 0): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w || w.some(isN)) return nan;
  const n = w.length;
  let sx = 0, sy = 0, sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) {
    const x = i + 1;
    sx += x; sy += w[i]; sxy += x * w[i]; sxx += x * x;
  }
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const icpt = (sy - slope * sx) / n;
  return icpt + slope * (n - offset);
}

function correlationStep(st: St, a: number, b: number, len: number): number {
  const wa = windowOf(hist(st, 'a', a), len);
  const wb = windowOf(hist(st, 'b', b), len);
  if (!wa || !wb || wa.some(isN) || wb.some(isN)) return nan;
  const n = wa.length;
  const ma = wa.reduce((s, x) => s + x, 0) / n;
  const mb = wb.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) {
    sab += (wa[i] - ma) * (wb[i] - mb);
    saa += (wa[i] - ma) ** 2;
    sbb += (wb[i] - mb) ** 2;
  }
  return sab / Math.sqrt(saa * sbb);
}

function percentRankStep(st: St, src: number, len: number): number {
  const b = hist(st, 'b', src);
  len = Math.trunc(len);
  if (b.length <= len) return nan;
  const cur = b[b.length - 1];
  let c = 0;
  for (let i = b.length - 1 - len; i < b.length - 1; i++) if (b[i] <= cur) c++;
  return (c / len) * 100;
}

function sumStep(st: St, src: number, len: number): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w) return nan;
  let s = 0;
  for (const x of w) {
    if (isN(x)) return nan;
    s += x;
  }
  return s;
}

function pivotStep(st: St, src: number, left: number, right: number, high: boolean): number {
  const b = hist(st, 'b', src);
  left = Math.trunc(left);
  right = Math.trunc(right);
  const i = b.length - 1 - right;
  if (i - left < 0) return nan;
  const c = b[i];
  if (isN(c)) return nan;
  for (let k = i - left; k <= i + right; k++) {
    if (k === i) continue;
    const x = b[k];
    if (isN(x)) return nan;
    if (high ? (k < i ? x >= c : x > c) : (k < i ? x <= c : x < c)) return nan;
  }
  return c;
}

// ---------------------------------------------------------------- composite

function trStep(st: St, rt: Rt, handleNa: boolean): number {
  const { bars, bar } = rt;
  const b = bars[bar];
  const prev = bar > 0 ? bars[bar - 1] : undefined;
  if (!prev) return handleNa ? b.high - b.low : nan;
  return Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close));
}

function atrStep(st: St, rt: Rt, len: number): number {
  return rmaStep(sub(st, 'r'), trStep(sub(st, 't'), rt, true), len);
}

function rsiStep(st: St, src: number, len: number): number {
  const prev = st.p;
  st.p = src;
  const ch = isN(prev) ? nan : src - prev;
  const up = rmaStep(sub(st, 'u'), isN(ch) ? nan : Math.max(ch, 0), len);
  const dn = rmaStep(sub(st, 'd'), isN(ch) ? nan : Math.max(-ch, 0), len);
  return 100 - 100 / (1 + up / dn);
}

function macdStep(st: St, src: number, fast: number, slow: number, sig: number): number[] {
  const m = emaStep(sub(st, 'f'), src, fast) - emaStep(sub(st, 's'), src, slow);
  const s = emaStep(sub(st, 'g'), m, sig);
  return [m, s, m - s];
}

function bbStep(st: St, src: number, len: number, mult: number): number[] {
  const basis = smaStep(sub(st, 'm'), src, len);
  const dev = mult * stdevStep(sub(st, 'd'), src, len, true);
  return [basis, basis + dev, basis - dev];
}

function kcStep(st: St, rt: Rt, src: number, len: number, mult: number, useTr = true): number[] {
  const basis = emaStep(sub(st, 'e'), src, len);
  const b = rt.bars[rt.bar];
  const range = useTr ? trStep(sub(st, 't'), rt, false) : b.high - b.low; // ta.tr: na on the first bar
  const r = emaStep(sub(st, 'r'), range, len);
  return [basis, basis + r * mult, basis - r * mult];
}

function stochStep(st: St, src: number, high: number, low: number, len: number): number {
  const hh = highestStep(sub(st, 'h'), high, len);
  const ll = lowestStep(sub(st, 'l'), low, len);
  return (100 * (src - ll)) / (hh - ll);
}

function cciStep(st: St, src: number, len: number): number {
  const ma = smaStep(sub(st, 'm'), src, len);
  const dv = devStep(sub(st, 'd'), src, len);
  return (src - ma) / (0.015 * dv);
}

function mfiStep(st: St, rt: Rt, src: number, len: number): number {
  const vol = rt.bars[rt.bar].volume;
  const prev = st.p;
  st.p = src;
  const ch = isN(prev) ? nan : src - prev;
  // on the first bar the change is na, both comparisons are false and the bar counts on both sides
  const up = sumStep(sub(st, 'u'), isN(ch) ? vol * src : ch <= 0 ? 0 : vol * src, len);
  const dn = sumStep(sub(st, 'd'), isN(ch) ? vol * src : ch >= 0 ? 0 : vol * src, len);
  return 100 - 100 / (1 + up / dn);
}

function cmoStep(st: St, src: number, len: number): number {
  const prev = st.p;
  st.p = src;
  const ch = isN(prev) ? nan : src - prev;
  const s1 = sumStep(sub(st, 'u'), isN(ch) ? nan : Math.max(ch, 0), len);
  const s2 = sumStep(sub(st, 'd'), isN(ch) ? nan : -Math.min(ch, 0), len);
  return (100 * (s1 - s2)) / (s1 + s2);
}

function tsiStep(st: St, src: number, shortLen: number, longLen: number): number {
  const prev = st.p;
  st.p = src;
  const ch = isN(prev) ? nan : src - prev;
  const num = emaStep(sub(st, 'n2'), emaStep(sub(st, 'n1'), ch, longLen), shortLen);
  const den = emaStep(sub(st, 'd2'), emaStep(sub(st, 'd1'), Math.abs(ch), longLen), shortLen);
  return num / den;
}

function dmiStep(st: St, rt: Rt, diLen: number, adxLen: number): number[] {
  const { bars, bar } = rt;
  const b = bars[bar];
  const p = bar > 0 ? bars[bar - 1] : undefined;
  const up = p ? b.high - p.high : nan;
  const down = p ? p.low - b.low : nan;
  const plusDm = isN(up) ? nan : up > down && up > 0 ? up : 0;
  const minusDm = isN(down) ? nan : down > up && down > 0 ? down : 0;
  const tr = rmaStep(sub(st, 'tr'), trStep(sub(st, 't'), rt, false), diLen); // ta.tr: na on the first bar, like plusDm
  const plus = (100 * rmaStep(sub(st, 'p'), plusDm, diLen)) / tr;
  const minus = (100 * rmaStep(sub(st, 'm'), minusDm, diLen)) / tr;
  const sum = plus + minus;
  const adx = 100 * rmaStep(sub(st, 'a'), Math.abs(plus - minus) / (sum === 0 ? 1 : sum), adxLen);
  return [plus, minus, adx];
}

function supertrendStep(st: St, rt: Rt, factor: number, atrLen: number): number[] {
  const b = rt.bars[rt.bar];
  const src = (b.high + b.low) / 2;
  const atr = atrStep(sub(st, 'a'), rt, atrLen);
  let upper = src + factor * atr;
  let lower = src - factor * atr;
  const prevLower = nz(st.lower);
  const prevUpper = nz(st.upper);
  const prevClose = rt.bar > 0 ? rt.bars[rt.bar - 1].close : nan;
  lower = lower > prevLower || prevClose < prevLower ? lower : prevLower;
  upper = upper < prevUpper || prevClose > prevUpper ? upper : prevUpper;
  let dir: number;
  if (isN(st.prevAtr)) dir = 1;
  else if (st.superTrend === prevUpper) dir = b.close > upper ? -1 : 1;
  else dir = b.close < lower ? 1 : -1;
  const superTrend = dir === -1 ? lower : upper;
  st.lower = lower;
  st.upper = upper;
  st.superTrend = superTrend;
  st.prevAtr = atr;
  return [superTrend, dir];
}

function sarStep(st: St, rt: Rt, start: number, inc: number, max: number): number {
  const i = rt.bar;
  if (i === 0) return nan;
  const b = rt.bars[i];
  const p = rt.bars[i - 1];
  if (i === 1) {
    st.up = b.close > p.close;
    st.ep = st.up ? b.high : b.low;
    st.sar = st.up ? p.low : p.high;
    st.first = true;
    st.af = start;
  }
  st.sar += st.af * (st.ep - st.sar);
  // the reversal is tested on the value before it is held back by the last two bars
  if (st.up ? st.sar > b.low : st.sar < b.high) {
    st.first = true;
    st.up = !st.up;
    st.sar = st.up ? Math.min(b.low, st.ep) : Math.max(b.high, st.ep);
    st.ep = st.up ? b.high : b.low;
    st.af = start;
  }
  if (!st.first && (st.up ? b.high > st.ep : b.low < st.ep)) {
    st.ep = st.up ? b.high : b.low;
    st.af = Math.min(st.af + inc, max);
  }
  const p2 = i > 1 ? rt.bars[i - 2] : undefined;
  st.sar = st.up ? Math.min(st.sar, p.low, p2 ? p2.low : Infinity) : Math.max(st.sar, p.high, p2 ? p2.high : -Infinity);
  st.first = false;
  return st.sar;
}

/** volume weighted average price; it starts again every day, or where `anchor` is true. With `mult` the result is [vwap, upper, lower] */
function vwapStep(st: St, rt: Rt, src: number, anchor?: any, mult?: any): any {
  const b = rt.bars[rt.bar];
  const day = calendarFields(b.time, rt.ctx.timezone || 'UTC');
  const key = day.year * 10000 + day.month * 100 + day.dayofmonth;
  if (st.v === undefined || (typeof anchor === 'boolean' ? anchor : st.key !== key)) {
    st.pv = 0;
    st.v = 0;
    st.pv2 = 0;
  }
  st.key = key;
  st.pv += src * b.volume;
  st.v += b.volume;
  st.pv2 += src * src * b.volume;
  const vwap = st.pv / st.v;
  if (isN(mult)) return vwap;
  const dev = mult * Math.sqrt(Math.max(0, st.pv2 / st.v - vwap * vwap));
  return [vwap, vwap + dev, vwap - dev];
}

/** the most frequent value of the window; the smallest one when several are */
function modeOf(w: number[]): number {
  const counts = new Map<number, number>();
  for (const v of w) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = nan;
  let most = 0;
  for (const [v, k] of [...counts].sort((x, y) => x[0] - y[0])) if (k > most) { most = k; best = v; }
  return best;
}

/** Spearman rank correlation of the last `len` values with their age, times 100 (100 = rising all the way, -100 = falling); na when all the values are equal */
function rciStep(st: St, src: number, len: number): number {
  const w = windowOf(hist(st, 'b', src), len);
  if (!w || w.some(isN) || w.length < 2) return nan;
  const n = w.length;
  const mid = (n + 1) / 2;
  let cov = 0;
  let spread = 0;
  for (let k = 0; k < n; k++) {
    const v = w[n - 1 - k]; // k = 0 is the newest value
    let greater = 0;
    let equal = 0;
    for (const x of w) {
      if (x > v) greater++;
      else if (x === v) equal++;
    }
    const priceRank = greater + (equal + 1) / 2; // ties share the average of their ranks
    cov += (k + 1 - mid) * (priceRank - mid);
    spread += (priceRank - mid) ** 2;
  }
  // the ranks of the time have the spread n(n^2-1)/12, so the correlation is cov / sqrt(that * the spread of the price ranks)
  return spread === 0 ? nan : (100 * cov) / Math.sqrt(((n * (n * n - 1)) / 12) * spread);
}

/** levels [P, R1, S1, R2, S2, R3, S3, R4, S4, R5, S5] from the high, low, close of the period before (or of the developing one) */
function pivotLevels(type: string, h: number, l: number, c: number, o: number, po: number): number[] {
  const out = new Array(11).fill(nan);
  const set = (...v: number[]) => v.forEach((x, i) => { out[i] = x; });
  const r = h - l;
  const p = (h + l + c) / 3;
  switch (type) {
    case 'Traditional':
      set(p, 2 * p - l, 2 * p - h, p + r, p - r, h + 2 * (p - l), l - 2 * (h - p), p * 3 + (h - 3 * l), p * 3 - (3 * h - l), p * 4 + (h - 4 * l), p * 4 - (4 * h - l));
      break;
    case 'Fibonacci':
      set(p, p + 0.382 * r, p - 0.382 * r, p + 0.618 * r, p - 0.618 * r, p + r, p - r);
      break;
    case 'Woodie': {
      const pp = (h + l + 2 * po) / 4;
      const r3 = h + 2 * (pp - l);
      const s3 = l - 2 * (h - pp);
      set(pp, 2 * pp - l, 2 * pp - h, pp + r, pp - r, r3, s3, r3 + r, s3 - r);
      break;
    }
    case 'Classic':
      set(p, 2 * p - l, 2 * p - h, p + r, p - r, p + 2 * r, p - 2 * r, p + 3 * r, p - 3 * r);
      break;
    case 'DM': {
      const x = c === o ? h + l + 2 * c : c > o ? 2 * h + l + c : h + 2 * l + c;
      set(x / 4, x / 2 - l, x / 2 - h);
      break;
    }
    case 'Camarilla': {
      const k = 1.1 * r;
      const r5 = (h / l) * c;
      set(p, c + k / 12, c - k / 12, c + k / 6, c - k / 6, c + k / 4, c - k / 4, c + k / 2, c - k / 2, r5, c - (r5 - c));
      break;
    }
    default:
      throw new Error(`ta.pivot_point_levels() has no type '${type}'; use Traditional, Fibonacci, Woodie, Classic, DM or Camarilla`);
  }
  return out;
}

function pivotLevelsStep(st: St, rt: Rt, type: string, anchor: any, developing: boolean): number[] {
  const b = rt.bars[rt.bar];
  if (!st.cur || anchor === true) {
    if (st.cur) st.prev = st.cur;
    st.cur = { o: b.open, h: b.high, l: b.low, c: b.close };
  } else {
    st.cur.h = Math.max(st.cur.h, b.high);
    st.cur.l = Math.min(st.cur.l, b.low);
    st.cur.c = b.close;
  }
  const use = developing ? st.cur : st.prev;
  const levels = use ? pivotLevels(type, use.h, use.l, use.c, use.o, st.cur.o) : new Array(11).fill(nan);
  (levels as any).__isPineArray = true;
  return levels;
}

// -------------------------------------------------------------- the table

export type TaFn = (st: St, a: any[], rt: Rt) => any;

const bar = (rt: Rt) => rt.bars[rt.bar];

export const TA: Record<string, TaFn> = {
  'ta.sma': (st, a) => smaStep(st, a[0], a[1]),
  'ta.ema': (st, a) => emaStep(st, a[0], a[1]),
  'ta.rma': (st, a) => rmaStep(st, a[0], a[1]),
  'ta.wma': (st, a) => wmaStep(st, a[0], a[1]),
  'ta.vwma': (st, a, rt) => smaStep(sub(st, 'n'), a[0] * bar(rt).volume, a[1]) / smaStep(sub(st, 'd'), bar(rt).volume, a[1]),
  'ta.hma': (st, a) => hmaStep(st, a[0], a[1]),
  'ta.swma': (st, a) => swmaStep(st, a[0]),
  'ta.alma': (st, a) => almaStep(st, a[0], a[1], a[2] ?? 0.85, a[3] ?? 6, a[4] === true),
  'ta.stdev': (st, a) => stdevStep(st, a[0], a[1], a[2] ?? true),
  'ta.variance': (st, a) => varianceStep(st, a[0], a[1], a[2] ?? true),
  'ta.dev': (st, a) => devStep(st, a[0], a[1]),
  'ta.median': (st, a) => medianStep(st, a[0], a[1]),
  'ta.highest': (st, a, rt) => (a[1] === undefined ? highestStep(st, bar(rt).high, a[0]) : highestStep(st, a[0], a[1])),
  'ta.lowest': (st, a, rt) => (a[1] === undefined ? lowestStep(st, bar(rt).low, a[0]) : lowestStep(st, a[0], a[1])),
  'ta.highestbars': (st, a, rt) => (a[1] === undefined ? extremeBars(st, bar(rt).high, a[0], true) : extremeBars(st, a[0], a[1], true)),
  'ta.lowestbars': (st, a, rt) => (a[1] === undefined ? extremeBars(st, bar(rt).low, a[0], false) : extremeBars(st, a[0], a[1], false)),
  'ta.change': (st, a) => changeStep(st, a[0], a[1] ?? 1),
  'ta.mom': (st, a) => changeStep(st, a[0], a[1]),
  'ta.roc': (st, a) => {
    const b: number[] = hist(st, 'b', a[0]);
    const k = Math.trunc(a[1]);
    return b.length <= k ? nan : (100 * (a[0] - b[b.length - 1 - k])) / b[b.length - 1 - k];
  },
  'ta.cum': (st, a) => (st.sum = nz(st.sum) + a[0]),
  'ta.linreg': (st, a) => linregStep(st, a[0], a[1], a[2] ?? 0),
  'ta.correlation': (st, a) => correlationStep(st, a[0], a[1], a[2]),
  'ta.percentrank': (st, a) => percentRankStep(st, a[0], a[1]),
  'ta.range': (st, a) => highestStep(sub(st, 'h'), a[0], a[1]) - lowestStep(sub(st, 'l'), a[0], a[1]),
  'ta.cog': (st, a) => {
    const w = windowOf(hist(st, 'b', a[0]), a[1]);
    if (!w || w.some(isN)) return nan;
    let num = 0, den = 0;
    for (let i = 0; i < w.length; i++) { num += w[w.length - 1 - i] * (i + 1); den += w[i]; }
    return -num / den;
  },
  'ta.rsi': (st, a, rt) => {
    // v4 spelling rsi(up, down) with two series: 100 - 100 / (1 + up / down)
    if (rt.rules.rsiRatioForm && a[2] === true) return 100 - 100 / (1 + a[0] / a[1]);
    return rsiStep(st, a[0], a[1]);
  },
  'ta.atr': (st, a, rt) => atrStep(st, rt, a[0]),
  'ta.tr': (st, a, rt) => trStep(st, rt, Boolean(a[0])),
  'ta.macd': (st, a) => macdStep(st, a[0], a[1], a[2], a[3]),
  'ta.bb': (st, a) => bbStep(st, a[0], a[1], a[2]),
  'ta.bbw': (st, a) => {
    const r = bbStep(st, a[0], a[1], a[2]);
    return (r[1] - r[2]) / r[0];
  },
  'ta.kc': (st, a, rt) => kcStep(st, rt, a[0], a[1], a[2], a[3] ?? true),
  'ta.kcw': (st, a, rt) => {
    const r = kcStep(st, rt, a[0], a[1], a[2], a[3] ?? true);
    return (r[1] - r[2]) / r[0];
  },
  'ta.stoch': (st, a) => stochStep(st, a[0], a[1], a[2], a[3]),
  'ta.cci': (st, a) => cciStep(st, a[0], a[1]),
  'ta.mfi': (st, a, rt) => mfiStep(st, rt, a[0], a[1]),
  'ta.cmo': (st, a) => cmoStep(st, a[0], a[1]),
  'ta.tsi': (st, a) => tsiStep(st, a[0], a[1], a[2]),
  'ta.dmi': (st, a, rt) => dmiStep(st, rt, a[0], a[1]),
  'ta.supertrend': (st, a, rt) => supertrendStep(st, rt, a[0], a[1]),
  'ta.sar': (st, a, rt) => sarStep(st, rt, a[0] ?? 0.02, a[1] ?? 0.02, a[2] ?? 0.2),
  'ta.wpr': (st, a, rt) => {
    const b = bar(rt);
    const hh = highestStep(sub(st, 'h'), b.high, a[0]);
    const ll = lowestStep(sub(st, 'l'), b.low, a[0]);
    return (100 * (b.close - hh)) / (hh - ll);
  },
  'ta.vwap': (st, a, rt) => vwapStep(st, rt, a[0], a[1], a[2]),
  // all-time extremes of the source (na values are skipped)
  'ta.max': (st, a) => (isN(a[0]) || (!isN(st.m) && a[0] <= st.m) ? (st.m ?? nan) : (st.m = a[0])),
  'ta.min': (st, a) => (isN(a[0]) || (!isN(st.m) && a[0] >= st.m) ? (st.m ?? nan) : (st.m = a[0])),
  'ta.mode': (st, a) => {
    const w = windowOf(hist(st, 'b', a[0]), a[1]);
    return !w || w.some(isN) ? nan : modeOf(w);
  },
  'ta.rci': (st, a) => rciStep(st, a[0], a[1]),
  'ta.pivot_point_levels': (st, a, rt) => pivotLevelsStep(st, rt, String(a[0]), a[1], a[2] === true),
  // without a source the pivot is found on the highs (or lows): ta.pivothigh(5, 5), or named without `source`
  'ta.pivothigh': (st, a, rt) => (a[2] === undefined ? pivotStep(st, bar(rt).high, a[0], a[1], true) : pivotStep(st, a[0] === undefined ? bar(rt).high : a[0], a[1], a[2], true)),
  'ta.pivotlow': (st, a, rt) => (a[2] === undefined ? pivotStep(st, bar(rt).low, a[0], a[1], false) : pivotStep(st, a[0] === undefined ? bar(rt).low : a[0], a[1], a[2], false)),
  'ta.crossover': (st, a) => {
    const r = !isN(st.pa) && !isN(st.pb) && a[0] > a[1] && st.pa <= st.pb;
    st.pa = a[0];
    st.pb = a[1];
    return r;
  },
  'ta.crossunder': (st, a) => {
    const r = !isN(st.pa) && !isN(st.pb) && a[0] < a[1] && st.pa >= st.pb;
    st.pa = a[0];
    st.pb = a[1];
    return r;
  },
  'ta.cross': (st, a) => {
    const r = !isN(st.pa) && !isN(st.pb) && ((a[0] > a[1] && st.pa <= st.pb) || (a[0] < a[1] && st.pa >= st.pb));
    st.pa = a[0];
    st.pb = a[1];
    return r;
  },
  'ta.rising': (st, a) => {
    const b = hist(st, 'b', a[0]);
    const k = Math.trunc(a[1]);
    if (b.length <= k) return false;
    for (let i = b.length - k; i < b.length; i++) if (!(b[i] > b[i - 1])) return false;
    return true;
  },
  'ta.falling': (st, a) => {
    const b = hist(st, 'b', a[0]);
    const k = Math.trunc(a[1]);
    if (b.length <= k) return false;
    for (let i = b.length - k; i < b.length; i++) if (!(b[i] < b[i - 1])) return false;
    return true;
  },
  'ta.barssince': (st, a) => {
    if (a[0] === true || (typeof a[0] === 'number' && a[0] !== 0 && !isN(a[0]))) st.n = 0;
    else if (st.n !== undefined) st.n++;
    return st.n === undefined ? nan : st.n;
  },
  'ta.valuewhen': (st, a) => {
    const list: number[] = (st.l ??= []);
    if (a[0] === true || (typeof a[0] === 'number' && a[0] !== 0 && !isN(a[0]))) list.push(a[1]);
    const occ = Math.trunc(a[2] ?? 0);
    return occ < list.length ? list[list.length - 1 - occ] : nan;
  },
  'ta.percentile_nearest_rank': (st, a) => {
    const w = windowOf(hist(st, 'b', a[0]), a[1]);
    if (!w || w.some(isN)) return nan;
    const s = [...w].sort((x, y) => x - y);
    const idx = Math.max(0, Math.min(s.length - 1, Math.ceil((a[2] / 100) * s.length) - 1));
    return s[idx];
  },
  'ta.percentile_linear_interpolation': (st, a) => {
    const w = windowOf(hist(st, 'b', a[0]), a[1]);
    if (!w || w.some(isN)) return nan;
    const s = [...w].sort((x, y) => x - y);
    // linear interpolation between the closest ranks: the k-th smallest of n values stands at (k - 0.5) / n
    const pos = (a[2] / 100) * s.length - 0.5;
    if (pos <= 0) return s[0];
    if (pos >= s.length - 1) return s[s.length - 1];
    const lo = Math.floor(pos);
    return s[lo] + (s[lo + 1] - s[lo]) * (pos - lo);
  },
};

/** ta.* variables evaluated once per bar */
export const TA_VARS: Record<string, (st: St, rt: Rt) => number> = {
  'ta.tr': (st, rt) => trStep(st, rt, false),
  'ta.vwap': (st, rt) => vwapStep(st, rt, (bar(rt).high + bar(rt).low + bar(rt).close) / 3),
  'ta.obv': (st, rt) => {
    const b = bar(rt);
    const p = rt.bar > 0 ? rt.bars[rt.bar - 1] : undefined;
    const d = p ? Math.sign(b.close - p.close) * b.volume : nan;
    return (st.sum = nz(st.sum) + d);
  },
  'ta.accdist': (st, rt) => {
    const b = bar(rt);
    const flat = b.high === b.low || (b.close === b.high && b.close === b.low);
    return (st.sum = nz(st.sum) + (flat ? 0 : ((2 * b.close - b.low - b.high) / (b.high - b.low)) * b.volume));
  },
  'ta.iii': (st, rt) => {
    const b = bar(rt);
    return (2 * b.close - b.high - b.low) / ((b.high - b.low) * b.volume);
  },
  'ta.pvt': (st, rt) => {
    const b = bar(rt);
    const p = rt.bar > 0 ? rt.bars[rt.bar - 1] : undefined;
    return (st.sum = nz(st.sum) + (p ? ((b.close - p.close) / p.close) * b.volume : nan));
  },
  'ta.nvi': (st, rt) => {
    const b = bar(rt);
    const p = rt.bar > 0 ? rt.bars[rt.bar - 1] : undefined;
    st.v = nz(st.v, 1);
    if (p && b.volume < p.volume) st.v = st.v + (st.v * (b.close - p.close)) / p.close;
    return st.v;
  },
  'ta.pvi': (st, rt) => {
    const b = bar(rt);
    const p = rt.bar > 0 ? rt.bars[rt.bar - 1] : undefined;
    st.v = nz(st.v, 1);
    if (p && b.volume > p.volume) st.v = st.v + (st.v * (b.close - p.close)) / p.close;
    return st.v;
  },
  'ta.wvad': (st, rt) => {
    const b = bar(rt);
    return ((b.close - b.open) / (b.high - b.low)) * b.volume;
  },
  'ta.wad': (st, rt) => {
    const b = bar(rt);
    const p = rt.bar > 0 ? rt.bars[rt.bar - 1] : undefined;
    if (!p) return (st.sum = nz(st.sum));
    const trh = Math.max(b.high, p.close);
    const trl = Math.min(b.low, p.close);
    const gain = b.close > p.close ? b.close - trl : b.close < p.close ? b.close - trh : 0;
    return (st.sum = nz(st.sum) + gain);
  },
};
