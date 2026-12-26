import { describe, expect, it } from 'vitest';
import { compileScript } from '../check';
import { makeBars, plotValues, runPine } from './helpers';

const close = makeBars().map((b) => b.close);

describe('interpreter basics', () => {
  it('plots the close', () => {
    const { result } = runPine('//@version=5\nindicator("t")\nplot(close)');
    expect(plotValues(result)).toEqual(close);
  });

  it('reads history with [n]', () => {
    const { result } = runPine('//@version=5\nindicator("t")\nplot(close[1])');
    const v = plotValues(result);
    expect(v[0]).toBeNaN();
    expect(v.slice(1)).toEqual(close.slice(0, -1));
  });

  it('keeps the history of a variable per bar', () => {
    const { result } = runPine('//@version=5\nindicator("t")\nx = close * 2\nplot(x[2])');
    const v = plotValues(result);
    expect(v[1]).toBeNaN();
    expect(v[5]).toBeCloseTo(close[3] * 2);
  });

  it('counts with var and :=', () => {
    const { result } = runPine('//@version=5\nindicator("t")\nvar n = 0\nn := n + 1\nplot(n)');
    expect(plotValues(result).slice(0, 4)).toEqual([1, 2, 3, 4]);
  });

  it('runs user functions with their own history', () => {
    const src = `//@version=5
indicator("t")
f(x) =>
    y = x * 2
    y + nz(y[1])
plot(f(close))`;
    const { result } = runPine(src);
    const v = plotValues(result);
    expect(v[0]).toBeCloseTo(close[0] * 2);
    expect(v[1]).toBeCloseTo(close[1] * 2 + close[0] * 2);
  });

  it('computes ta.sma incrementally', () => {
    const { result } = runPine('//@version=5\nindicator("t")\nplot(ta.sma(close, 5))');
    const v = plotValues(result);
    expect(v[3]).toBeNaN();
    expect(v[10]).toBeCloseTo(close.slice(6, 11).reduce((a, b) => a + b, 0) / 5);
  });

  it('loops with for and break', () => {
    const src = `//@version=5
indicator("t")
s = 0
for i = 0 to 9
    if i == 5
        break
    s += i
plot(s)`;
    expect(plotValues(runPine(src).result)[3]).toBe(10);
  });

  it('rejects names that are not Pine, with the line', () => {
    expect(() => compileScript('//@version=5\nindicator("t")\nx = globalThis.process\nplot(close)')).toThrow(/Line 3/);
  });
});
