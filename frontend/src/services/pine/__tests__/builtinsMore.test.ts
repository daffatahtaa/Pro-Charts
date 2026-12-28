import { describe, expect, it } from 'vitest';
import type { Bar } from '../values';
import { makeBars, plotValues, runPine } from './helpers';

const BARS = makeBars(300);
const head = '//@version=6\nindicator("t", overlay=true)\n';
const plots = (body: string, bars: Bar[] = BARS) => runPine(head + body, bars).result.plots.map((p) => Array.from(p.values) as number[]);
const first = (body: string, bars: Bar[] = BARS) => plots(body, bars)[0];
const lastOf = (v: number[]) => v[v.length - 1];
const day = (t: number) => Math.floor(t / 86400000);

describe('ta.max and ta.min', () => {
  it('follow the highest and the lowest value so far, and skip na', () => {
    const [hi, lo] = plots('plot(ta.max(close))\nplot(ta.min(close))');
    let top = -Infinity;
    let bottom = Infinity;
    BARS.forEach((b, i) => {
      top = Math.max(top, b.close);
      bottom = Math.min(bottom, b.close);
      expect(hi[i]).toBe(top);
      expect(lo[i]).toBe(bottom);
    });
    const late = first('plot(ta.max(bar_index < 5 ? na : close))');
    expect(late[3]).toBeNaN();
    expect(late[5]).toBe(BARS[5].close);
  });
});

describe('ta.mode', () => {
  it('is the most frequent value of the window, the smallest one when several are', () => {
    const v = first('plot(ta.mode(bar_index % 3, 5))');
    for (let i = 4; i < 40; i++) {
      const w = [0, 1, 2, 3, 4].map((k) => (i - k) % 3).sort();
      const counts = new Map<number, number>();
      w.forEach((x) => counts.set(x, (counts.get(x) ?? 0) + 1));
      const most = Math.max(...counts.values());
      expect(v[i]).toBe(Math.min(...[...counts].filter(([, c]) => c === most).map(([x]) => x)));
    }
    expect(v[3]).toBeNaN();
  });
});

describe('ta.rci', () => {
  const five = (values: number[]) => first(`plot(ta.rci(array.get(array.from(${values.join(', ')}), bar_index), 5))`, makeBars(5));
  it('is 100 for a series that rises all the way and -100 for one that falls', () => {
    expect(lastOf(five([1, 2, 3, 4, 5]))).toBeCloseTo(100, 10);
    expect(lastOf(five([5.5, 4, 3, 2, 1]))).toBeCloseTo(-100, 10);
  });
  it('is the rank correlation of the price with its age', () => {
    expect(lastOf(five([10, 30, 20, 50, 40]))).toBeCloseTo(80, 10);
  });
  it('gives equal values the average of their ranks, and na when all of them are equal', () => {
    expect(lastOf(five([10, 20, 20, 30, 40]))).toBeCloseTo(100 * Math.sqrt(0.95), 9); // ranks 5, 3.5, 3.5, 2, 1 against 5..1
    expect(lastOf(five([7, 7, 7, 7, 7]))).toBeNaN();
  });
});

describe('ta.vwap', () => {
  it('as a variable starts again every day', () => {
    const v = first('plot(ta.vwap)');
    let pv = 0;
    let vol = 0;
    let d = -1;
    BARS.forEach((b, i) => {
      if (day(b.time) !== d) { d = day(b.time); pv = 0; vol = 0; }
      pv += ((b.high + b.low + b.close) / 3) * b.volume;
      vol += b.volume;
      expect(v[i]).toBeCloseTo(pv / vol, 9);
    });
  });

  it('as a function starts again where the anchor is true', () => {
    const v = first('plot(ta.vwap(close, bar_index % 10 == 0))');
    let pv = 0;
    let vol = 0;
    BARS.forEach((b, i) => {
      if (i % 10 === 0) { pv = 0; vol = 0; }
      pv += b.close * b.volume;
      vol += b.volume;
      expect(v[i]).toBeCloseTo(pv / vol, 9);
    });
  });

  it('with a multiplier gives the vwap and two bands around it', () => {
    const [mid, up, lo] = plots('[m, u, l] = ta.vwap(close, timeframe.change("D"), 2)\nplot(m)\nplot(u)\nplot(l)');
    const plain = first('plot(ta.vwap(close, timeframe.change("D")))');
    expect(mid.every((x, i) => Math.abs(x - plain[i]) < 1e-9)).toBe(true);
    expect(up[60]).toBeGreaterThan(mid[60]);
    expect(mid[60] - lo[60]).toBeCloseTo(up[60] - mid[60], 9);
    // the very first bar of a day has no spread yet
    expect(up[0]).toBeCloseTo(mid[0], 9);
  });
});

describe('ta.pivot_point_levels', () => {
  const dayOf = (idx: number) => BARS.filter((b) => day(b.time) === day(BARS[idx].time));
  const ohlc = (rows: Bar[]) => ({ o: rows[0].open, h: Math.max(...rows.map((b) => b.high)), l: Math.min(...rows.map((b) => b.low)), c: rows[rows.length - 1].close });
  const levels = (type: string, developing = false) =>
    plots(`lv = ta.pivot_point_levels("${type}", timeframe.change("D"), ${developing})\n${Array.from({ length: 11 }, (_, i) => `plot(array.get(lv, ${i}))`).join('\n')}`);

  it('are na until a period has ended', () => {
    const p = levels('Traditional');
    expect(p[0][5]).toBeNaN();
    expect(p[0][24]).not.toBeNaN();
  });

  it('give the traditional levels of the day before', () => {
    const idx = 60; // third day
    const prev = ohlc(dayOf(idx - 24));
    const [P, R1, S1, R2, S2, R3, S3, R4, S4, R5, S5] = levels('Traditional').map((v) => v[idx]);
    const p = (prev.h + prev.l + prev.c) / 3;
    expect(P).toBeCloseTo(p, 9);
    expect(R1).toBeCloseTo(2 * p - prev.l, 9);
    expect(S1).toBeCloseTo(2 * p - prev.h, 9);
    expect(R2).toBeCloseTo(p + (prev.h - prev.l), 9);
    expect(S2).toBeCloseTo(p - (prev.h - prev.l), 9);
    expect(R3).toBeCloseTo(prev.h + 2 * (p - prev.l), 9);
    expect(S3).toBeCloseTo(prev.l - 2 * (prev.h - p), 9);
    expect(R4).toBeCloseTo(p * 3 + (prev.h - 3 * prev.l), 9);
    expect(S4).toBeCloseTo(p * 3 - (3 * prev.h - prev.l), 9);
    expect(R5).toBeCloseTo(p * 4 + (prev.h - 4 * prev.l), 9);
    expect(S5).toBeCloseTo(p * 4 - (4 * prev.h - prev.l), 9);
  });

  it('are the same on every bar of a day, and move with the day when developing', () => {
    const fixed = levels('Fibonacci')[0];
    expect(fixed[50]).toBe(fixed[60]);
    const dev = levels('Fibonacci', true)[0];
    expect(dev[50]).not.toBe(dev[60]);
    const so_far = ohlc(BARS.slice(48, 61));
    expect(dev[60]).toBeCloseTo((so_far.h + so_far.l + so_far.c) / 3, 9);
  });

  it('know the other types, with na where a type has no such level', () => {
    const idx = 60;
    const prev = ohlc(dayOf(idx - 24));
    const cur = ohlc(dayOf(idx));
    const range = prev.h - prev.l;
    const fib = levels('Fibonacci').map((v) => v[idx]);
    expect(fib[1]).toBeCloseTo((prev.h + prev.l + prev.c) / 3 + 0.382 * range, 9);
    expect(fib[4]).toBeCloseTo((prev.h + prev.l + prev.c) / 3 - 0.618 * range, 9);
    expect(fib[7]).toBeNaN();
    expect(levels('Woodie').map((v) => v[idx])[0]).toBeCloseTo((prev.h + prev.l + 2 * cur.o) / 4, 9);
    const classic = levels('Classic').map((v) => v[idx]);
    expect(classic[6]).toBeCloseTo((prev.h + prev.l + prev.c) / 3 - 2 * range, 9);
    const dm = levels('DM').map((v) => v[idx]);
    const x = prev.c === prev.o ? prev.h + prev.l + 2 * prev.c : prev.c > prev.o ? 2 * prev.h + prev.l + prev.c : prev.h + 2 * prev.l + prev.c;
    expect(dm[0]).toBeCloseTo(x / 4, 9);
    expect(dm[1]).toBeCloseTo(x / 2 - prev.l, 9);
    expect(dm[3]).toBeNaN();
    const cam = levels('Camarilla').map((v) => v[idx]);
    expect(cam[1]).toBeCloseTo(prev.c + (1.1 * range) / 12, 9);
    expect(cam[9]).toBeCloseTo((prev.h / prev.l) * prev.c, 9);
  });

  it('refuses a type it does not know', () => {
    expect(() => runPine(`${head}lv = ta.pivot_point_levels("Nope", timeframe.change("D"))\nplot(array.get(lv, 0))`)).toThrow(/has no type 'Nope'/);
  });
});

describe('time_close()', () => {
  it('is the end of the bar of a timeframe, like time() is its start', () => {
    const [own, daily, weekly, monthly] = plots('plot(time_close - time)\nplot(time_close("D") - time("D"))\nplot(time_close("W") - time("W"))\nplot(time_close("M") - time("M"))');
    expect(own.every((x) => x === 3600000)).toBe(true);
    expect(daily.every((x) => x === 86400000)).toBe(true);
    expect(weekly.every((x) => x === 7 * 86400000)).toBe(true);
    expect(monthly.every((x) => x === 31 * 86400000)).toBe(true); // all the bars are in January
  });
  it('is na outside a session', () => {
    const v = first('plot(time_close("60", "0900-1000"))');
    expect(v[9]).toBe(BARS[9].time + 3600000);
    expect(v[10]).toBeNaN();
  });
});

describe('the plot count limit', () => {
  const many = (n: number, call = 'plot(close + {i})') => Array.from({ length: n }, (_, i) => call.split('{i}').join(String(i))).join('\n');
  const run = (body: string) => () => runPine(head + body, makeBars(20));

  it('lets a script have 64 plots and refuses the 65th', () => {
    expect(run(many(64))).not.toThrow();
    expect(run(many(65))).toThrow(/65 plot counts.*64/s);
  });

  it('counts the other calls that draw on the chart as well', () => {
    expect(run(many(32) + '\n' + many(32, 'plotshape(close > open + {i})'))).not.toThrow();
    expect(run(many(32) + '\n' + many(33, 'bgcolor(close > open + {i} ? color.red : na)'))).toThrow(/65 plot counts/);
    expect(run(many(60) + '\n' + many(5, 'alertcondition(close > open + {i}, "a{i}")'))).toThrow(/65 plot counts/);
  });

  it('does not count hline or the drawings', () => {
    expect(run(many(64) + '\n' + many(5, 'hline({i})') + '\nline.new(0, 1, 2, 3)')).not.toThrow();
  });
});

describe('ticker ids and symbol functions', () => {
  it('syminfo.prefix() and syminfo.ticker() split a ticker id', () => {
    const v = plots(`plot(syminfo.prefix("FX:EURUSD") == "FX" ? 1 : 0)
plot(syminfo.ticker("FX:EURUSD") == "EURUSD" ? 1 : 0)
plot(syminfo.ticker("EURUSD") == "EURUSD" ? 1 : 0)
plot(syminfo.prefix("EURUSD") == "" ? 1 : 0)
plot(syminfo.ticker == "EURUSD" ? 1 : 0)`);
    expect(v.map(lastOf)).toEqual([1, 1, 1, 1, 1]);
  });

  it('ticker.new, standard, inherit and modify build and keep plain ids', () => {
    const v = plots(`plot(ticker.new("FX", "EURUSD") == "FX:EURUSD" ? 1 : 0)
plot(ticker.standard(syminfo.tickerid) == syminfo.tickerid ? 1 : 0)
plot(ticker.standard() == syminfo.tickerid ? 1 : 0)
plot(ticker.inherit(syminfo.tickerid, "FX:GBPUSD") == "FX:GBPUSD" ? 1 : 0)
plot(ticker.modify(syminfo.tickerid, session.extended) == syminfo.tickerid ? 1 : 0)`);
    expect(v.map(lastOf)).toEqual([1, 1, 1, 1, 1]);
  });

  it('can be used to ask for the bars of the chart symbol', () => {
    const [same] = plots('plot(request.security(ticker.standard(syminfo.tickerid), timeframe.period, close))');
    expect(same.every((x, i) => x === BARS[i].close)).toBe(true);
  });
});

describe('small names', () => {
  it('max_bars_back() changes nothing, label(na) and the like are na', () => {
    const v = plots(`max_bars_back(close, 200)
var label l = label(na)
var line n = line(na)
var box b = box(na)
var table t = table(na)
var linefill f = linefill(na)
plot(na(l) and na(n) and na(b) and na(t) and na(f) ? 1 : 0)
plot(close)`);
    expect(v[0].every((x) => x === 1)).toBe(true);
    expect(v[1][3]).toBe(BARS[3].close);
  });

  it('display.pine_screener is a display value', () => {
    expect(lastOf(first('plot(display.pine_screener)'))).toBe(16);
  });
});

describe('plotValues helper stays in use', () => {
  it('reads the first plot', () => {
    expect(plotValues(runPine(`${head}plot(1)`, makeBars(3)).result)).toEqual([1, 1, 1]);
  });
});
