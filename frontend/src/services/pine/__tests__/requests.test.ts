import { describe, expect, it } from 'vitest';
import { alignSeries, lowerTfSeries, normalizeSymbol, pineTfToApp, resampleBars } from '../requests';
import { NA } from '../values';
import type { Bar } from '../values';
import { CTX, makeBars, runPine } from './helpers';

const H = 3600000;
const DAY = 24 * H;
const at = (hours: number) => Date.UTC(2024, 0, 1) + hours * H;

describe('normalizeSymbol', () => {
  it('drops the exchange prefix and treats nothing as the chart symbol', () => {
    expect(normalizeSymbol('FX:EURUSD')).toBe('EURUSD');
    expect(normalizeSymbol('FX:XAUUSD')).toBe('XAUUSD');
    expect(normalizeSymbol('EURUSD')).toBe('EURUSD');
    expect(normalizeSymbol('')).toBe('');
    expect(normalizeSymbol(undefined)).toBe('');
    expect(normalizeSymbol(NA)).toBe('');
  });
});

describe('pineTfToApp', () => {
  it('names the timeframes the way the app and its server do', () => {
    expect(pineTfToApp('1')).toBe('1m');
    expect(pineTfToApp('15')).toBe('15m');
    expect(pineTfToApp('45')).toBe('45m');
    expect(pineTfToApp('60')).toBe('1h');
    expect(pineTfToApp('240')).toBe('4h');
    expect(pineTfToApp('D')).toBe('1D');
    expect(pineTfToApp('1D')).toBe('1D');
    expect(pineTfToApp('3D')).toBe('3D');
    expect(pineTfToApp('W')).toBe('1W');
    expect(pineTfToApp('M')).toBe('1M');
    expect(pineTfToApp('1440')).toBe('1D');
  });
  it('has no name for seconds or nonsense', () => {
    expect(pineTfToApp('15S')).toBeUndefined();
    expect(pineTfToApp('abc')).toBeUndefined();
  });
});

describe('resampleBars', () => {
  const bars: Bar[] = [0, 1, 2, 3, 4, 5].map((i) => ({ time: at(i), open: 10 + i, high: 20 + i, low: 5 - i, close: 11 + i, volume: 100 }));
  it('merges bars into buckets of the period, from the first open to the last close', () => {
    const out = resampleBars(bars, 3 * 3600);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ time: at(0), open: 10, high: 22, low: 3, close: 13, volume: 300 });
    expect(out[1]).toEqual({ time: at(3), open: 13, high: 25, low: 0, close: 16, volume: 300 });
  });
  it('cuts days at midnight UTC and weeks on Monday', () => {
    const hourly = Array.from({ length: 24 * 9 }, (_, i): Bar => ({ time: at(i), open: i, high: i, low: i, close: i, volume: 1 }));
    const days = resampleBars(hourly, 86400);
    expect(days).toHaveLength(9);
    expect(days[1].time).toBe(at(24));
    const weeks = resampleBars(hourly, 604800); // 2024-01-01 is a Monday
    expect(weeks.map((w) => w.time)).toEqual([at(0), at(168)]);
    expect(weeks[0].volume).toBe(168);
  });
  it('cuts months on the first', () => {
    const daily = Array.from({ length: 70 }, (_, i): Bar => ({ time: Date.UTC(2024, 0, 1) + i * DAY, open: 1, high: 1, low: 1, close: 1, volume: 1 }));
    const months = resampleBars(daily, 2592000);
    expect(months.map((m) => m.time)).toEqual([Date.UTC(2024, 0, 1), Date.UTC(2024, 1, 1), Date.UTC(2024, 2, 1)]);
  });
});

describe('alignSeries', () => {
  // chart bars every hour for 8 hours; the other series has 4-hour bars valued 100, 200
  const base = { childTimes: [at(0), at(4)], childPeriodMs: 4 * H, values: [100, 200], chartTimes: Array.from({ length: 8 }, (_, i) => at(i)), chartPeriodMs: H, live: false };
  const run = (over: object) => alignSeries({ ...base, gaps: false, lookahead: false, ...over }) as number[];

  it('shows a higher timeframe value only once its bar has closed, so nothing repaints', () => {
    const out = run({});
    // the first 4h bar closes with the 4th chart bar; before that there is nothing to show
    expect(out.slice(0, 3).every((v) => Number.isNaN(v as number))).toBe(true);
    expect(out.slice(3, 7)).toEqual([100, 100, 100, 100]);
    expect(out[7]).toBe(200);
  });

  it('shows the final value of the containing bar from its first chart bar when it may look ahead', () => {
    expect(run({ lookahead: true })).toEqual([100, 100, 100, 100, 200, 200, 200, 200]);
  });

  it('shows the forming bar on the last chart bar of a live chart', () => {
    const out = run({ chartTimes: base.chartTimes.slice(0, 6), live: true, values: [100, 200] });
    expect(out[5]).toBe(200);
    expect(out[4]).toBe(100);
  });

  it('leaves gaps between the closes when asked for gaps', () => {
    const out = run({ gaps: true });
    const shown = out.map((v) => (Number.isNaN(v as number) ? '-' : v));
    expect(shown).toEqual(['-', '-', '-', 100, '-', '-', '-', 200]);
    expect(run({ gaps: true, lookahead: true }).map((v) => (Number.isNaN(v as number) ? '-' : v))).toEqual([100, '-', '-', '-', 200, '-', '-', '-']);
  });

  it('carries the last known value over a na when there are no gaps', () => {
    const out = run({ values: [100, NA], lookahead: true });
    expect(out.slice(4)).toEqual([100, 100, 100, 100]);
  });

  it('keeps tuples whole', () => {
    const out = alignSeries({ ...base, gaps: false, lookahead: true, values: [[1, 2], [3, 4]] }) as unknown as number[][];
    expect(out[5]).toEqual([3, 4]);
  });

  it('gives na when the other series starts later than the chart', () => {
    const out = run({ childTimes: [at(4)], values: [200], lookahead: true });
    expect(out.slice(0, 4).every((v) => Number.isNaN(v as number))).toBe(true);
    expect(out[4]).toBe(200);
  });
});

describe('lowerTfSeries', () => {
  it('collects the values of the shorter bars inside each chart bar', () => {
    const chartTimes = [at(0), at(1), at(2)];
    const childTimes = [0, 20, 40, 60, 80, 100].map((m) => at(0) + m * 60000);
    const out = lowerTfSeries({ childTimes, values: [1, 2, 3, 4, 5, 6], chartTimes, chartPeriodMs: H });
    expect(out).toEqual([[1, 2, 3], [4, 5, 6], []]);
  });
});

describe('request.security in a script', () => {
  const bars = makeBars(96); // four days of hourly bars
  const body = (expr: string, extra = '') => `//@version=6\nindicator("t")\nplot(${expr})\n${extra}`;

  describe('when the bars of another symbol are missing', () => {
    // with the bars the index is 0; without them x is na and the index is out of bounds
    const src = '//@version=6\nindicator("t")\nx = request.security("OTHER", "60", close)\na = array.new_float(1, 3.0)\nplot(array.get(a, na(x) ? 5 : 0))';

    it('holds back the error of the script, which may only be there for want of them, and says the run is partial', () => {
      const { result } = runPine(src, bars);
      expect(result.partial).toBe(true);
      expect(result.requests.map((r) => r.symbol)).toEqual(['OTHER']);
    });

    it('shows the error when they will not come', () => {
      expect(() => runPine(src, bars, { giveUp: true })).toThrow(/Line 5:.*out of bounds/);
    });

    it('is not partial for a script that runs to its end', () => {
      const { result } = runPine(body('request.security("OTHER", "60", close)'), bars);
      expect(result.requests.map((r) => r.symbol)).toEqual(['OTHER']);
      expect(result.partial).toBeUndefined();
    });
  });

  it('is the plain series when it asks for the chart symbol and timeframe', () => {
    const { result } = runPine(body('request.security(syminfo.tickerid, timeframe.period, close)'), bars);
    expect(Array.from(result.plots[0].values)).toEqual(bars.map((b) => b.close));
    expect(result.requests).toEqual([]);
  });

  it('resamples the chart bars for a higher timeframe of the same symbol', () => {
    const { result } = runPine(body('request.security(syminfo.tickerid, "240", close)'), bars);
    const v = Array.from(result.plots[0].values);
    // a 4h bar closes on every fourth hour: its close is the close of the last of its hourly bars
    expect(v[3]).toBeCloseTo(bars[3].close, 12);
    expect(v[4]).toBeCloseTo(bars[3].close, 12);
    expect(v[7]).toBeCloseTo(bars[7].close, 12);
    expect(v[2]).toBeNaN();
  });

  it('evaluates the whole expression on the other timeframe', () => {
    const { result } = runPine(body('request.security(syminfo.tickerid, "240", ta.sma(close, 2))'), bars);
    const v = Array.from(result.plots[0].values);
    const h4 = (k: number) => bars[4 * k + 3].close;
    expect(v[4 * 2 + 3]).toBeCloseTo((h4(2) + h4(1)) / 2, 10);
  });

  it('reads the finished higher timeframe bar from its first chart bar with lookahead on', () => {
    const { result } = runPine(body('request.security(syminfo.tickerid, "240", close, lookahead=barmerge.lookahead_on)'), bars);
    const v = Array.from(result.plots[0].values);
    expect(v[0]).toBeCloseTo(bars[3].close, 12);
    expect(v[4]).toBeCloseTo(bars[7].close, 12);
  });

  it('asks for the data of another symbol it does not have, and answers na meanwhile', () => {
    const { result } = runPine(body('request.security("GBPUSD", "60", close)'), bars);
    expect(result.requests).toEqual([{ symbol: 'GBPUSD', timeframe: '60', key: 'GBPUSD|3600' }]);
    expect(Array.from(result.plots[0].values).every((x) => Number.isNaN(x))).toBe(true);
    expect(result.warnings.join(' ')).toMatch(/GBPUSD/);
  });

  it('uses the data of another symbol when it is given', () => {
    const other = makeBars(96, 99);
    const { result } = runPine(body('request.security("GBPUSD", "60", close)'), bars, { requestData: { 'GBPUSD|3600': other } });
    expect(Array.from(result.plots[0].values)).toEqual(other.map((b) => b.close));
    expect(result.requests).toEqual([]);
  });

  it('asks for a lower timeframe of the same symbol and gives an array of its values with security_lower_tf', () => {
    const minute: Bar[] = [];
    for (const b of bars) for (let m = 0; m < 60; m += 20) minute.push({ ...b, time: b.time + m * 60000, close: b.close + m });
    const code = '//@version=6\nindicator("t")\nplot(array.size(request.security_lower_tf(syminfo.tickerid, "20", close)))\nplot(array.last(request.security_lower_tf(syminfo.tickerid, "20", close)))';
    const first = runPine(code, bars).result;
    expect(first.requests).toEqual([{ symbol: 'EURUSD', timeframe: '20', key: 'EURUSD|1200' }]);
    const { result } = runPine(code, bars, { requestData: { 'EURUSD|1200': minute } });
    expect(result.plots[0].values[10]).toBe(3);
    expect(result.plots[1].values[10]).toBeCloseTo(bars[10].close + 40, 10);
  });

  it('answers a tuple expression with a tuple, also while the bars are missing', () => {
    const code = '//@version=6\nindicator("t")\n[a, b] = request.security("GBPUSD", "60", [close, open])\nplot(a)\nplot(b)';
    const missing = runPine(code, bars).result;
    expect(missing.requests).toHaveLength(1);
    expect(Array.from(missing.plots[0].values).every((x) => Number.isNaN(x))).toBe(true);
    const other = makeBars(96, 99);
    const { result } = runPine(code, bars, { requestData: { 'GBPUSD|3600': other } });
    expect(Array.from(result.plots[1].values)).toEqual(other.map((x) => x.open));
  });

  it('gives a tuple of arrays for security_lower_tf with a tuple expression', () => {
    const minute: Bar[] = [];
    for (const b of bars) for (let m = 0; m < 60; m += 30) minute.push({ ...b, time: b.time + m * 60000, volume: m === 0 ? 1 : 2 });
    const code = '//@version=6\nindicator("t")\n[c, v] = request.security_lower_tf(syminfo.tickerid, "30", [close, volume])\nplot(array.sum(v))\nplot(array.size(c))';
    const data = { 'EURUSD|1800': minute };
    const { result } = runPine(code, bars, { requestData: data });
    expect(result.plots[0].values[20]).toBe(3);
    expect(result.plots[1].values[20]).toBe(2);
    const without = runPine(code, bars).result;
    expect(without.requests).toHaveLength(1);
    expect(without.plots[1].values[20]).toBe(0);
  });

  it('says which bars it lacks in a warning that names the symbol and timeframe', () => {
    const { result } = runPine(body('request.security("GBPUSD", "D", close)'), bars);
    expect(result.warnings.join(' ')).toMatch(/GBPUSD.*timeframe D/);
  });

  it('refuses a script with more than 40 request calls', () => {
    const calls = Array.from({ length: 41 }, (_, i) => `x${i} = request.security(syminfo.tickerid, "240", close + ${i})`).join('\n');
    expect(() => runPine(`//@version=6\nindicator("t")\n${calls}\nplot(x0)`, bars)).toThrow(/40/);
    const ok = Array.from({ length: 40 }, (_, i) => `x${i} = request.security(syminfo.tickerid, "240", close + ${i})`).join('\n');
    expect(() => runPine(`//@version=6\nindicator("t")\n${ok}\nplot(x0)`, bars)).not.toThrow();
  });

  it('answers the old v2 security the same way, but looking ahead by default', () => {
    const { result } = runPine('//@version=2\nstudy("t")\nplot(security(tickerid, "240", close))', bars, {}, { ...CTX });
    const v = Array.from(result.plots[0].values);
    expect(v[0]).toBeCloseTo(bars[3].close, 12);
  });
});
