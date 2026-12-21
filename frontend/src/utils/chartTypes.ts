import { Candle, ChartType, computeHeikinAshi } from '../types/chart';

export interface ChartTypeInfo {
  value: ChartType;
  label: string;
  group: string;
}

/** Every way to show the price, in menu order. */
export const CHART_TYPES: ChartTypeInfo[] = [
  { value: 'candle_solid', label: 'Candles', group: 'Candles' },
  { value: 'candle_stroke', label: 'Hollow candles', group: 'Candles' },
  { value: 'candle_up_stroke', label: 'Up-hollow candles', group: 'Candles' },
  { value: 'candle_down_stroke', label: 'Down-hollow candles', group: 'Candles' },
  { value: 'volume_candles', label: 'Volume candles', group: 'Candles' },
  { value: 'heikin_ashi', label: 'Heikin Ashi', group: 'Candles' },
  { value: 'ohlc', label: 'Bars (OHLC)', group: 'Bars' },
  { value: 'hlc_bars', label: 'Bars (HLC)', group: 'Bars' },
  { value: 'high_low', label: 'High-low', group: 'Bars' },
  { value: 'columns', label: 'Columns', group: 'Bars' },
  { value: 'line', label: 'Line', group: 'Lines' },
  { value: 'line_markers', label: 'Line with markers', group: 'Lines' },
  { value: 'step_line', label: 'Step line', group: 'Lines' },
  { value: 'area', label: 'Area', group: 'Lines' },
  { value: 'baseline', label: 'Baseline', group: 'Lines' },
  { value: 'renko', label: 'Renko', group: 'Price-based' },
  { value: 'range_bars', label: 'Range bars', group: 'Price-based' },
  { value: 'line_break', label: 'Line break', group: 'Price-based' },
];

/** Types we draw ourselves on top of an invisible candle series (the chart library has no such style). */
export const CUSTOM_SERIES: ReadonlySet<ChartType> = new Set<ChartType>([
  'volume_candles',
  'hlc_bars',
  'high_low',
  'columns',
  'line_markers',
  'step_line',
]);

/** Price-based types build their own bars from the closed candles; they rebuild when a new bar opens. */
export const REBUILT_TYPES: ReadonlySet<ChartType> = new Set<ChartType>(['renko', 'range_bars', 'line_break']);

type KlineType = 'candle_solid' | 'candle_stroke' | 'candle_up_stroke' | 'candle_down_stroke' | 'ohlc' | 'area';

/** The style the chart library draws for a type. Our own series sit on a transparent candle series. */
export function klineTypeFor(type: ChartType): KlineType {
  switch (type) {
    case 'candle_stroke':
    case 'candle_up_stroke':
    case 'candle_down_stroke':
    case 'ohlc':
      return type;
    case 'line':
    case 'area':
    case 'baseline':
      return 'area';
    default:
      return 'candle_solid';
  }
}

/** Average true range of the last `period` candles. */
export function atr(raw: Candle[], period = 14): number {
  if (raw.length < 2) return 0;
  const n = Math.min(period, raw.length - 1);
  let sum = 0;
  for (let i = raw.length - n; i < raw.length; i++) {
    const prevClose = raw[i - 1].close;
    sum += Math.max(
      raw[i].high - raw[i].low,
      Math.abs(raw[i].high - prevClose),
      Math.abs(raw[i].low - prevClose)
    );
  }
  return sum / n;
}

/** The size of a brick or range: the one asked for, else the average true range. */
function stepSize(raw: Candle[], size?: number): number {
  if (size && size > 0) return size;
  const a = atr(raw);
  if (a > 0) return a;
  const hi = Math.max(...raw.map((c) => c.high));
  const lo = Math.min(...raw.map((c) => c.low));
  return hi > lo ? (hi - lo) / 100 : 1;
}

/** Renko on closing prices. A reversal needs two bricks of move, as usual. */
export function toRenko(raw: Candle[], size?: number): Candle[] {
  if (raw.length === 0) return [];
  const box = stepSize(raw, size);
  const out: Candle[] = [];
  let top = raw[0].close;
  let bottom = top;
  for (const c of raw) {
    let k = 0;
    const brick = (open: number, close: number) =>
      out.push({
        timestamp: c.timestamp + k++, // bricks made by one candle need distinct times
        open,
        high: Math.max(open, close),
        low: Math.min(open, close),
        close,
        volume: 0,
      });
    while (c.close >= top + box) {
      brick(top, top + box);
      top += box;
      bottom = top - box;
    }
    while (c.close <= bottom - box) {
      brick(bottom, bottom - box);
      bottom -= box;
      top = bottom + box;
    }
  }
  return out;
}

/** Bars that each cover the same price range, built from the open, high, low and close of every candle. */
export function toRangeBars(raw: Candle[], range?: number): Candle[] {
  if (raw.length === 0) return [];
  const size = stepSize(raw, range);
  type RangeBar = { open: number; high: number; low: number; close: number };
  const out: Candle[] = [];
  let bar: RangeBar | null = null;
  let ts = raw[0].timestamp;
  let k = 0;
  const emit = (b: RangeBar) =>
    out.push({ timestamp: ts + k++, ...b, volume: 0 });
  for (const c of raw) {
    ts = c.timestamp;
    k = 0;
    // The path inside a candle: down first when it closed up, up first when it closed down
    const path = c.close >= c.open ? [c.open, c.low, c.high, c.close] : [c.open, c.high, c.low, c.close];
    for (const p of path) {
      if (!bar) bar = { open: p, high: p, low: p, close: p };
      bar.high = Math.max(bar.high, p);
      bar.low = Math.min(bar.low, p);
      bar.close = p;
      while (bar.high - bar.low >= size) {
        const up: boolean = p >= bar.high;
        const done: RangeBar = up
          ? { open: bar.open, high: bar.low + size, low: bar.low, close: bar.low + size }
          : { open: bar.open, high: bar.high, low: bar.high - size, close: bar.high - size };
        emit(done);
        bar = { open: done.close, high: Math.max(done.close, p), low: Math.min(done.close, p), close: p };
      }
    }
  }
  if (bar && (bar.high > bar.low || out.length === 0)) {
    ts = raw[raw.length - 1].timestamp;
    emit(bar);
  }
  return out;
}

/** Three-line break (or any number of lines) on closing prices. */
export function toLineBreak(raw: Candle[], lines = 3): Candle[] {
  const out: Candle[] = [];
  if (raw.length < 2) return out;
  for (let i = 1; i < raw.length; i++) {
    const c = raw[i];
    const p = c.close;
    const last = out[out.length - 1];
    let open: number | null = null;
    if (!last) {
      if (p !== raw[0].close) open = raw[0].close;
    } else {
      const recent = out.slice(-lines);
      if (last.close >= last.open) {
        if (p > last.close) open = last.close;
        else if (p < Math.min(...recent.map((b) => b.low))) open = last.open; // reversal
      } else if (p < last.close) {
        open = last.close;
      } else if (p > Math.max(...recent.map((b) => b.high))) {
        open = last.open; // reversal
      }
    }
    if (open !== null) {
      out.push({ timestamp: c.timestamp, open, high: Math.max(open, p), low: Math.min(open, p), close: p, volume: 0 });
    }
  }
  return out;
}

/** The bars to hand to the chart for a type, built from the raw candles. */
export function toDisplayCandles(type: ChartType, raw: Candle[], digits = 2): Candle[] {
  switch (type) {
    case 'heikin_ashi':
      return computeHeikinAshi(raw, digits);
    case 'renko':
      return toRenko(raw);
    case 'range_bars':
      return toRangeBars(raw);
    case 'line_break':
      return toLineBreak(raw);
    default:
      return raw;
  }
}

/** One Heikin Ashi bar for the candle that is still forming; `shown` is what the chart holds now. */
export function liveHeikinAshi(shown: Candle[], c: Candle, digits = 2): Candle {
  const lastIdx = shown.length - 1;
  const prev = lastIdx >= 1 && shown[lastIdx]?.timestamp === c.timestamp ? shown[lastIdx - 1] : shown[lastIdx];
  const close = (c.open + c.high + c.low + c.close) / 4;
  const open = prev ? (prev.open + prev.close) / 2 : (c.open + c.close) / 2;
  return {
    ...c,
    open: Number(open.toFixed(digits)),
    high: Number(Math.max(c.high, open, close).toFixed(digits)),
    low: Number(Math.min(c.low, open, close).toFixed(digits)),
    close: Number(close.toFixed(digits)),
  };
}
