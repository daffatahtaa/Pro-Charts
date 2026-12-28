// One test for each difference between language versions that the engine implements.

import { describe, expect, it } from 'vitest';
import { compileScript } from '../check';
import { detectVersion } from '../versions';
import { CTX, makeBars, plotValues, runPine } from './helpers';

const bars = makeBars(300);
const lastOf = (src: string, ctx = CTX, i = 0): number => {
  const { result } = runPine(src, bars, {}, ctx);
  const v = plotValues(result, i);
  return v[v.length - 1];
};

describe('version detection', () => {
  it('treats a script without the directive as version 1', () => {
    expect(detectVersion('study("x")\nplot(close)')).toBe(1);
  });
  it('accepts the directive on any line, with spaces, and uses the first one', () => {
    expect(detectVersion('// note\n\n//  @version = 4\n//@version=5\nplot(close)')).toBe(4);
  });
  it('rejects a version outside 1 to 6 and names the line', () => {
    expect(() => detectVersion('plot(close)\n//@version=7')).toThrow(/Line 2/);
    expect(() => detectVersion('//@version=abc')).toThrow(/Line 1/);
  });
});

describe('the variables that moved into ta in v5', () => {
  const v5 = (expr: string) => plotValues(runPine(`//@version=5\nindicator("t")\nplot(${expr})`, bars).result);
  const old = (version: number, expr: string) => plotValues(runPine(`//@version=${version}\nstudy("t")\nplot(${expr})`, bars).result);

  it.each([3, 4])('v%i reads tr and vwap as variables, and tr(true) and vwap(src) as functions', (version) => {
    expect(old(version, 'rma(tr, 14)')).toEqual(v5('ta.rma(ta.tr, 14)'));
    expect(old(version, 'sma(tr, 5)')).toEqual(v5('ta.sma(ta.tr, 5)'));
    expect(old(version, 'vwap')).toEqual(v5('ta.vwap'));
    expect(old(version, 'tr(true)')).toEqual(v5('ta.tr(true)'));
    expect(old(version, 'vwap(close)')).toEqual(v5('ta.vwap(close)'));
  });

  it('leaves a variable of the script that has the same name alone', () => {
    expect(lastOf('//@version=4\nstudy("t")\ntr = high - low\nplot(tr)')).toBeCloseTo(bars[299].high - bars[299].low, 10);
  });

  it('still refuses the bare names in v5', () => {
    expect(() => compileScript('//@version=5\nindicator("t")\nplot(tr)')).toThrow(/Undeclared identifier 'tr'/);
  });
});

describe('the order of the arguments of strategy calls before v5', () => {
  // `when` came before comment and alert_message; v5 moved it to the end
  const sizes = (version: number, body: string) => {
    const head = `//@version=${version}\nstrategy("t", overlay=true, default_qty_type=strategy.fixed, default_qty_value=1)\n`;
    return plotValues(runPine(`${head}${body}\nplot(strategy.position_size)`, bars).result);
  };
  const open = 'strategy.entry("L", strategy.long, when = bar_index == 10)\n';

  it.each([3, 4])('v%i: strategy.close(id, when) and strategy.close_all(when) wait for their condition', (version) => {
    const closed = sizes(version, `${open}strategy.close("L", bar_index == 20)`);
    expect([closed[15], closed[25]]).toEqual([1, 0]);
    const all = sizes(version, `${open}strategy.close_all(bar_index == 20)`);
    expect([all[15], all[25]]).toEqual([1, 0]);
  });

  it.each([3, 4])('v%i: the when of strategy.entry, strategy.order and strategy.exit comes after the comment', (version) => {
    const entry = sizes(version, 'strategy.entry("L", strategy.long, 1, na, na, "", "", "c", bar_index == 10)');
    expect([entry[5], entry[15]]).toEqual([0, 1]);
    const order = sizes(version, 'strategy.order("L", strategy.long, 1, na, na, "", "", "c", bar_index == 10)');
    expect([order[5], order[15]]).toEqual([0, 1]);
    const exit = sizes(version, `${open}strategy.exit("X", "L", na, na, na, na, na, close * 2, na, na, na, "", "c", bar_index == 20)`);
    expect([exit[15], exit[25]]).toEqual([1, 0]);
  });

  it('v5 keeps when at the end, after disable_alert', () => {
    const closed = sizes(5, `${open}strategy.close("L", when = bar_index == 20)`);
    expect([closed[15], closed[25]]).toEqual([1, 0]);
    expect(() => compileScript('//@version=5\nstrategy("t")\nstrategy.close("L", bar_index == 20)\nplot(close)')).not.toThrow();
  });
});

describe('differences between versions', () => {
  it('lets v1 and v2 refer to the variable being declared, and rejects it from v3', () => {
    const body = 'plot(c)';
    expect(lastOf(`//@version=2\nstudy("t")\nc = nz(c[1]) + 1\n${body}`)).toBe(300);
    expect(() => compileScript(`//@version=3\nstudy("t")\nc = nz(c[1]) + 1\n${body}`)).toThrow(/Line 3.*c/);
    expect(() => compileScript(`//@version=5\nindicator("t")\nc = nz(c[1]) + 1\n${body}`)).toThrow(/Line 3/);
  });

  it('truncates int constant division up to v5 and keeps the fraction in v6', () => {
    expect(lastOf('//@version=4\nstudy("t")\nplot(5 / 2)')).toBe(2);
    expect(lastOf('//@version=5\nindicator("t")\nplot(5 / 2)')).toBe(2);
    expect(lastOf('//@version=6\nindicator("t")\nplot(5 / 2)')).toBe(2.5);
    expect(lastOf('//@version=5\nindicator("t")\nplot(close / 2)')).toBeCloseTo(bars[299].close / 2);
  });

  it('allows na in a bool until v5 and never in v6', () => {
    const body = 'plot(na(b) ? 1 : 0)';
    expect(lastOf(`//@version=5\nindicator("t")\nbool b = na\n${body}`)).toBe(1);
    expect(lastOf(`//@version=6\nindicator("t")\nbool b = na\n${body}`)).toBe(0);
  });

  it('evaluates both sides of and/or until v5, and stops early in v6', () => {
    const body = `var log = array.new_float(0)
mark() =>
    array.push(log, 1.0)
    true
r = false and mark()
s = true or mark()
plot(array.size(log))`;
    expect(lastOf(`//@version=5\nindicator("t")\n${body}`)).toBe(600);
    expect(lastOf(`//@version=6\nindicator("t")\n${body}`)).toBe(0);
  });

  it('reads the end of a for loop once up to v5 and every iteration in v6', () => {
    const body = 'n = 3\ns = 0\nfor i = 0 to n\n    n := 5\n    s += 1\nplot(s)';
    expect(lastOf(`//@version=5\nindicator("t")\n${body}`)).toBe(4);
    expect(lastOf(`//@version=6\nindicator("t")\n${body}`)).toBe(6);
  });

  it('counts down automatically when a for loop starts above its end', () => {
    expect(lastOf('//@version=5\nindicator("t")\ns = 0\nfor i = 3 to 1\n    s += i\nplot(s)')).toBe(6);
  });

  it('floors the remainder in v6 and truncates it before', () => {
    expect(lastOf('//@version=6\nindicator("t")\nplot(-1 % 100)')).toBe(99);
    expect(lastOf('//@version=5\nindicator("t")\nplot(-1 % 100)')).toBe(-1);
  });

  it('spells the daily timeframe D up to v5 and 1D in v6', () => {
    const daily = { ...CTX, timeframe: 'D' };
    expect(lastOf('//@version=5\nindicator("t")\nplot(timeframe.period == "D" ? 1 : 0)', daily)).toBe(1);
    expect(lastOf('//@version=6\nindicator("t")\nplot(timeframe.period == "1D" ? 1 : 0)', daily)).toBe(1);
    expect(lastOf('//@version=6\nindicator("t")\nplot(timeframe.period == "D" ? 1 : 0)', daily)).toBe(0);
  });

  it('uses 90 transparency for bgcolor in v4 and none from v5', () => {
    const v4 = runPine('//@version=4\nstudy("t")\nbgcolor(color.red)', bars).result.bgcolors[0].colors[0];
    const v5 = runPine('//@version=5\nindicator("t")\nbgcolor(color.red)', bars).result.bgcolors[0].colors[0];
    expect(v4).toMatch(/^rgba\(.*0\.1\)$/);
    expect(v5).toBe('#FF5252');
  });

  it('skips Saturday and Sunday in a session without days in v4, not from v5', () => {
    const session = 'plot(na(time(timeframe.period, "0000-2359")) ? 0 : 1)';
    const days = (src: string) => plotValues(runPine(src, bars).result).reduce((a, b) => a + b, 0);
    expect(days(`//@version=4\nstudy("t")\n${session}`)).toBe(240);
    expect(days(`//@version=5\nindicator("t")\n${session}`)).toBe(300);
  });

  it('reads rsi(a, b) as a ratio in v4 only', () => {
    expect(lastOf('//@version=4\nstudy("t")\nplot(rsi(close, open))')).toBeCloseTo(100 - 100 / (1 + bars[299].close / bars[299].open));
    const normal = lastOf('//@version=4\nstudy("t")\nplot(rsi(close, 14))');
    expect(normal).toBeCloseTo(lastOf('//@version=5\nindicator("t")\nplot(ta.rsi(close, 14))'));
  });

  it('reads rsi(a, b) with a length that is a parameter, a calculation or a choice of integers as the length form', () => {
    const length = lastOf('//@version=5\nindicator("t")\nplot(ta.rsi(close, 14))');
    const v4 = (setup: string, call: string) => lastOf(`//@version=4\nstudy("t")\n${setup}\nplot(${call})`);
    expect(v4('f(len) => rsi(close, len)', 'f(14)')).toBeCloseTo(length);
    expect(v4('', 'rsi(close, 7 * 2)')).toBeCloseTo(length);
    expect(v4('len = input(7, "Length")', 'rsi(close, len * 2)')).toBeCloseTo(length);
    expect(v4('', 'rsi(close, 3 > 2 ? 14 : 21)')).toBeCloseTo(length);
    expect(v4('', 'rsi(close, -(-14))')).toBeCloseTo(length);
    // a series on the right side is still a ratio
    expect(v4('', 'rsi(close, open * 2)')).toBeCloseTo(100 - 100 / (1 + bars[299].close / (bars[299].open * 2)));
  });

  describe('rsi(a, b) of version 4 tells a length from a series when the script runs', () => {
    const length = lastOf('//@version=5\nindicator("t")\nplot(ta.rsi(close, 14))');
    const v4 = (setup: string, call: string) => lastOf(`//@version=4\nstudy("t")\n${setup}\nplot(${call})`);
    const last = bars[299];
    const prev = bars[298];
    const ratio = (a: number, b: number) => 100 - 100 / (1 + a / b);
    const SERIES = 'up = max(change(close), 0)\ndn = max(-change(close), 0)';

    it.each([
      ['a copy of a length', 'len = 14\nlen2 = len', 'rsi(close, len2)'],
      ['the larger of a length and a number', 'len = 14', 'rsi(close, max(len, 2))'],
      ['an input', '', 'rsi(close, input(14))'],
      ['a rounded number', '', 'rsi(close, round(14.0))'],
      ['an input with limits', 'len = input(14, minval = 1)', 'rsi(close, len)'],
      ['the parameter of a function', 'f(len) => rsi(close, len)', 'f(14)'],
    ])('reads %s as a length', (_what, setup, call) => {
      expect(v4(setup, call)).toBeCloseTo(length);
    });

    it('reads two series as a ratio, also as the parameters of a function', () => {
      const up = Math.max(last.close - prev.close, 0);
      const dn = Math.max(prev.close - last.close, 0);
      expect(v4(SERIES, 'rsi(up, dn)')).toBeCloseTo(ratio(up, dn));
      expect(v4(`${SERIES}\ng(u, d) => rsi(u, d)`, 'g(up, dn)')).toBeCloseTo(ratio(up, dn));
      expect(v4('', 'rsi(close, open)')).toBeCloseTo(ratio(last.close, last.open));
    });

    it('reads a series that is a whole number on the first bar and changes later as a ratio', () => {
      // 3 on the first bar, 4 on the last: not a length
      expect(v4('d = 3\nd := bar_index % 2 == 0 ? 3 : 4', 'rsi(close, d)')).toBeCloseTo(ratio(last.close, 4));
    });

    it('decides for each call of a function on its own', () => {
      const src = '//@version=4\nstudy("t")\nd = 3\nd := bar_index % 2 == 0 ? 3 : 4\nh(a, b) => rsi(a, b)\nplot(h(close, 14))\nplot(h(close, d))';
      const { result } = runPine(src, bars);
      expect(plotValues(result, 0)[299]).toBeCloseTo(length);
      expect(plotValues(result, 1)[299]).toBeCloseTo(ratio(last.close, 4));
    });
  });

  it('wraps a negative array index in v6 and raises an error before', () => {
    const body = 'arr = array.from(1.0, 2.0, 3.0)\nplot(array.get(arr, -1))';
    expect(lastOf(`//@version=6\nindicator("t")\n${body}`)).toBe(3);
    expect(() => runPine(`//@version=5\nindicator("t")\n${body}`)).toThrow(/Line 4.*-1.*out of bounds/);
  });

  it('uses the new red, teal and yellow only in v6', () => {
    const colorOf = (v: number, name: string) => runPine(`//@version=${v}\nindicator("t")\nplot(close, color=color.${name})`, bars).result.plots[0].color;
    expect(colorOf(5, 'red')).toBe('#FF5252');
    expect(colorOf(6, 'red')).toBe('#F23645');
    expect(colorOf(5, 'teal')).toBe('#00897B');
    expect(colorOf(6, 'teal')).toBe('#089981');
    expect(colorOf(5, 'yellow')).toBe('#FFEB3B');
    expect(colorOf(6, 'yellow')).toBe('#FDD835');
  });
});

describe('names and arguments of older versions', () => {
  it('maps the bare names of v3 to their namespaces', () => {
    expect(lastOf('//@version=3\nstudy("t")\nplot(n)')).toBe(299);
    expect(lastOf('//@version=3\nstudy("t")\nplot(interval)')).toBe(60);
    expect(runPine('//@version=3\nstudy("t")\nplot(close, color=red, style=histogram)', bars).result.plots[0].style).toBe('histogram');
  });

  it('turns color(c, t) of v3 into color.new', () => {
    const col = runPine('//@version=3\nstudy("t")\nplot(close, color=color(red, 50))', bars).result.plots[0].color;
    expect(col).toMatch(/^rgba\(.*0\.5\)$/);
  });

  it('reads the transp argument of v3 and v4 in its positional place', () => {
    const src = '//@version=3\nstudy("t")\nplotshape(close > open, "t", shape.xcross, location.abovebar, red, 30, 0, "txt")';
    const s = runPine(src, bars).result.shapes[0];
    const i = Array.from(s.flags).findIndex((f) => f === 1);
    expect(s.colors[i]).toMatch(/^rgba\(.*0\.7\)$/);
    expect(s.texts[i]).toBe('txt');
  });

  it('keeps iff and offset working in v4', () => {
    expect(lastOf('//@version=4\nstudy("t")\nplot(iff(close > open, 1, -1))')).toBe(bars[299].close > bars[299].open ? 1 : -1);
    expect(lastOf('//@version=4\nstudy("t")\nplot(offset(close, 2))')).toBe(bars[297].close);
  });

  it('resolves the v4 spelling of math and ta functions', () => {
    expect(lastOf('//@version=4\nstudy("t")\nplot(max(abs(-3), sqrt(16)))')).toBe(4);
    expect(lastOf('//@version=4\nstudy("t")\nplot(sma(close, 3))')).toBeCloseTo((bars[299].close + bars[298].close + bars[297].close) / 3);
  });
});
