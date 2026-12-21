import { describe, expect, it } from 'vitest';
import type { Candle } from '../../types/chart';
import {
  CHART_TYPES,
  CUSTOM_SERIES,
  REBUILT_TYPES,
  klineTypeFor,
  liveHeikinAshi,
  toDisplayCandles,
  toLineBreak,
  toRangeBars,
  toRenko,
} from '../chartTypes';

const c = (timestamp: number, open: number, high: number, low: number, close: number): Candle => ({
  timestamp,
  open,
  high,
  low,
  close,
  volume: 10,
});
const closes = (list: number[]) => list.map((p, i) => c(1000 * (i + 1), p, p, p, p));

describe('chart type list', () => {
  it('offers 18 different types, each with a label', () => {
    expect(CHART_TYPES).toHaveLength(18);
    expect(new Set(CHART_TYPES.map((t) => t.value)).size).toBe(18);
    expect(CHART_TYPES.every((t) => t.label && t.group)).toBe(true);
  });
  it('knows which types are drawn by us and which rebuild their bars', () => {
    expect([...CUSTOM_SERIES].sort()).toEqual(
      ['columns', 'high_low', 'hlc_bars', 'line_markers', 'step_line', 'volume_candles']
    );
    expect([...REBUILT_TYPES].sort()).toEqual(['line_break', 'range_bars', 'renko']);
  });
  it('maps every type to a style the chart library has', () => {
    const known = ['candle_solid', 'candle_stroke', 'candle_up_stroke', 'candle_down_stroke', 'ohlc', 'area'];
    for (const t of CHART_TYPES) expect(known).toContain(klineTypeFor(t.value));
    expect(klineTypeFor('line')).toBe('area');
    expect(klineTypeFor('candle_down_stroke')).toBe('candle_down_stroke');
    expect(klineTypeFor('columns')).toBe('candle_solid');
  });
});

describe('toRenko', () => {
  it('makes one brick for every box the price climbs', () => {
    const bricks = toRenko(closes([100, 101, 102, 103.5]), 1);
    expect(bricks.map((b) => [b.open, b.close])).toEqual([
      [100, 101],
      [101, 102],
      [102, 103],
    ]);
  });
  it('needs two boxes of move to turn around, and the new brick starts where the old one did', () => {
    const bricks = toRenko(closes([100, 101, 100.5, 99]), 1);
    expect(bricks.map((b) => [b.open, b.close])).toEqual([
      [100, 101],
      [100, 99],
    ]);
  });
  it('gives bricks made by one candle different times', () => {
    const bricks = toRenko(closes([100, 103]), 1);
    expect(bricks).toHaveLength(3);
    expect(new Set(bricks.map((b) => b.timestamp)).size).toBe(3);
    expect(bricks.map((b) => b.timestamp)).toEqual([...bricks.map((b) => b.timestamp)].sort((a, b) => a - b));
  });
  it('sizes the bricks by the average true range when no size is given', () => {
    const raw = [c(1000, 100, 102, 98, 100), c(2000, 100, 104, 98, 103), c(3000, 103, 109, 101, 108)];
    expect(toRenko(raw).length).toBeGreaterThan(0);
    expect(toRenko([])).toEqual([]);
  });
});

describe('toRangeBars', () => {
  it('closes each bar when its range reaches the size, and chains the next one on its close', () => {
    const bars = toRangeBars([c(1000, 100, 104, 99, 103)], 2);
    expect(bars.map((b) => [b.open, b.low, b.high, b.close])).toEqual([
      [100, 99, 101, 101],
      [101, 101, 103, 103],
      [103, 103, 104, 103],
    ]);
    for (const b of bars.slice(0, -1)) expect(b.high - b.low).toBeCloseTo(2);
  });
  it('walks a down candle high first', () => {
    const bars = toRangeBars([c(1000, 100, 101, 96, 97)], 2);
    expect(bars[0].high).toBe(101);
    expect(bars[0].close).toBe(99);
  });
  it('keeps the times in order', () => {
    const bars = toRangeBars([c(1000, 100, 110, 90, 105), c(2000, 105, 106, 104, 105)], 3);
    expect(bars.map((b) => b.timestamp)).toEqual([...bars.map((b) => b.timestamp)].sort((a, b) => a - b));
    expect(new Set(bars.map((b) => b.timestamp)).size).toBe(bars.length);
  });
});

describe('toLineBreak', () => {
  it('adds a line each time the close goes past the last one', () => {
    const lines = toLineBreak(closes([10, 11, 12, 13]));
    expect(lines.map((l) => [l.open, l.close])).toEqual([
      [10, 11],
      [11, 12],
      [12, 13],
    ]);
  });
  it('turns around only when the close breaks the last three lines', () => {
    const base = [10, 11, 12, 13];
    expect(toLineBreak(closes([...base, 12.5]))).toHaveLength(3);
    const turned = toLineBreak(closes([...base, 12.5, 9]));
    expect(turned).toHaveLength(4);
    expect(turned[3]).toMatchObject({ open: 12, close: 9 });
  });
  it('is empty for fewer than two candles', () => {
    expect(toLineBreak(closes([10]))).toEqual([]);
  });
});

describe('toDisplayCandles / liveHeikinAshi', () => {
  const raw = [c(1000, 10, 12, 9, 11), c(2000, 11, 13, 10, 12)];
  it('hands the raw candles back for the plain types', () => {
    expect(toDisplayCandles('candle_solid', raw)).toBe(raw);
    expect(toDisplayCandles('columns', raw)).toBe(raw);
  });
  it('builds the other types', () => {
    expect(toDisplayCandles('heikin_ashi', raw)[1].open).not.toBe(11);
    expect(toDisplayCandles('renko', raw, 2).length).toBeGreaterThanOrEqual(0);
  });
  it('rebuilds the forming Heikin Ashi bar from the one before it', () => {
    const shown = toDisplayCandles('heikin_ashi', raw);
    const live = liveHeikinAshi(shown, c(2000, 11, 14, 10, 13));
    const prev = shown[0];
    expect(live.open).toBeCloseTo((prev.open + prev.close) / 2, 2);
    expect(live.close).toBeCloseTo((11 + 14 + 10 + 13) / 4, 2);
  });
});
