// The incremental ta.* functions are checked against two independent array implementations: the
// vector functions kept in pineTaLib.ts and the open-source oakscriptjs (a dev dependency used only
// here, to compare results).

import { taCore } from 'oakscriptjs';
import { describe, expect, it } from 'vitest';
import * as lib from '../pineTaLib';
import { makeBars, plotValues, runPine } from './helpers';

const bars = makeBars(400, 11);
const open = bars.map((b) => b.open);
const high = bars.map((b) => b.high);
const low = bars.map((b) => b.low);
const close = bars.map((b) => b.close);
const volume = bars.map((b) => b.volume);
const hlc3 = bars.map((b) => (b.high + b.low + b.close) / 3);
const core: any = taCore;

function compare(label: string, got: ArrayLike<number>, want: ArrayLike<number>, tol = 1e-7, from = 0): void {
  let worst = 0;
  let bad = -1;
  for (let i = from; i < got.length; i++) {
    const x = got[i];
    const y = want[i];
    if (Number.isNaN(x) && Number.isNaN(y)) continue;
    if (Number.isNaN(x) !== Number.isNaN(y)) { bad = i; break; }
    worst = Math.max(worst, Math.abs(x - y) / (1 + Math.abs(y)));
  }
  expect(bad, `${label}: na differs at bar ${bad}`).toBe(-1);
  expect(worst, `${label}: largest relative difference`).toBeLessThan(tol);
}

function series(expr: string): number[] {
  return plotValues(runPine(`//@version=6\nindicator("t")\nplot(${expr})`, bars).result);
}
function tuple(expr: string, n: number): number[][] {
  const names = ['a', 'b', 'c', 'd'].slice(0, n);
  const src = `//@version=6\nindicator("t")\n[${names.join(', ')}] = ${expr}\n${names.map((v) => `plot(${v})`).join('\n')}`;
  const r = runPine(src, bars).result;
  return names.map((_, i) => plotValues(r, i));
}

describe('ta.* against oakscriptjs', () => {
  const simple: Array<[string, () => ArrayLike<number>]> = [
    ['ta.sma(close, 14)', () => core.sma(close, 14)],
    ['ta.ema(close, 14)', () => core.ema(close, 14)],
    ['ta.rma(close, 14)', () => core.rma(close, 14)],
    ['ta.wma(close, 14)', () => core.wma(close, 14)],
    ['ta.rsi(close, 14)', () => core.rsi(close, 14)],
    ['ta.stdev(close, 14)', () => core.stdev(close, 14)],
    ['ta.highest(close, 14)', () => core.highest(close, 14)],
    ['ta.lowest(close, 14)', () => core.lowest(close, 14)],
    ['ta.change(close, 3)', () => core.change(close, 3)],
    ['ta.cum(close)', () => core.cum(close)],
    ['ta.atr(14)', () => core.atr(14, high, low, close)],
    ['ta.tr(false)', () => core.tr(false, high, low, close)],
    ['ta.linreg(close, 14, 0)', () => core.linreg(close, 14, 0)],
    ['ta.cci(close, 20)', () => core.cci(close, 20)],
    ['ta.stoch(close, high, low, 14)', () => core.stoch(close, high, low, 14)],
    ['ta.mfi(hlc3, 14)', () => core.mfi(hlc3, 14, volume)],
    ['ta.vwma(close, 14)', () => core.vwma(close, 14, volume)],
  ];
  for (const [expr, ref] of simple) it(expr, () => compare(expr, series(expr), ref()));

  it('ta.macd', () => {
    const [m, s, h] = tuple('ta.macd(close, 12, 26, 9)', 3);
    const [rm, rs, rh] = core.macd(close, 12, 26, 9);
    compare('macd line', m, rm);
    compare('signal', s, rs);
    compare('histogram', h, rh);
  });

  it('ta.bb', () => {
    const [mid, up, low2] = tuple('ta.bb(close, 20, 2)', 3);
    const [rm, ru, rl] = core.bb(close, 20, 2);
    compare('basis', mid, rm);
    compare('upper', up, ru);
    compare('lower', low2, rl);
  });

  it('ta.supertrend', () => {
    const [line, dir] = tuple('ta.supertrend(3, 10)', 2);
    const [rl, rd] = core.supertrend(3, 10, high, low, close);
    compare('line', line, rl);
    compare('direction', dir, rd);
  });
});

describe('ta.* against the vector functions of pineTaLib', () => {
  const pairs: Array<[string, () => ArrayLike<number>]> = [
    ['ta.sma(close, 20)', () => lib.taSma(close, 20)],
    ['ta.ema(close, 20)', () => lib.taEma(close, 20)],
    ['ta.rma(close, 20)', () => lib.taRma(close, 20)],
    ['ta.wma(close, 20)', () => lib.taWma(close, 20)],
    ['ta.rsi(close, 14)', () => lib.taRsi(close, 14)],
    ['ta.highest(high, 10)', () => lib.taHighest(high, 10)],
    ['ta.lowest(low, 10)', () => lib.taLowest(low, 10)],
    ['ta.mom(close, 5)', () => lib.taMom(close, 5)],
    ['ta.cum(volume)', () => lib.taCum(volume)],
    ['ta.median(close, 9)', () => lib.taMedian(close, 9)],
    ['ta.dev(close, 9)', () => lib.taDev(close, 9)],
    ['ta.obv', () => lib.taObv(close, volume)],
  ];
  // the vector functions start some averages from the first bar, so only the converged part is compared
  for (const [expr, ref] of pairs) it(expr, () => compare(expr, series(expr), ref(), 1e-7, 250));
});

describe('ta.* semantics', () => {
  it('builds ta.hma from three weighted averages, rounding the square root', () => {
    compare('hma', series('ta.hma(close, 14)'), series('ta.wma(2 * ta.wma(close, 7) - ta.wma(close, 14), 4)'));
  });

  it('seeds ta.ema with the average of the first length bars', () => {
    const v = series('ta.ema(close, 5)');
    expect(v[3]).toBeNaN();
    expect(v[4]).toBeCloseTo(close.slice(0, 5).reduce((a, b) => a + b, 0) / 5, 10);
  });

  it('crossover fires once on the bar where the lines cross', () => {
    const v = series('ta.crossover(close, ta.sma(close, 5)) ? 1 : 0');
    const sma = lib.taSma(close, 5);
    for (let i = 6; i < 60; i++) {
      const up = close[i] > sma[i] && close[i - 1] <= sma[i - 1];
      expect(v[i]).toBe(up ? 1 : 0);
    }
  });

  it('keeps separate state for each call site of the same function', () => {
    const r = runPine('//@version=6\nindicator("t")\nplot(ta.sma(close, 3))\nplot(ta.sma(open, 3))', bars).result;
    compare('close', plotValues(r, 0), lib.taSma(close, 3));
    compare('open', plotValues(r, 1), lib.taSma(open, 3));
  });

  it('keeps separate state per call of a user function', () => {
    const src = '//@version=6\nindicator("t")\nf(s) => ta.sma(s, 4)\nplot(f(close))\nplot(f(open))';
    const r = runPine(src, bars).result;
    compare('close', plotValues(r, 0), lib.taSma(close, 4));
    compare('open', plotValues(r, 1), lib.taSma(open, 4));
  });
});

// the arrays above are only useful if they are not trivially equal
describe('test data', () => {
  it('has enough variation', () => {
    expect(Math.max(...close) - Math.min(...close)).toBeGreaterThan(1);
    expect(open.length).toBe(400);
  });
});
