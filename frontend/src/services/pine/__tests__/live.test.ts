import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileScript } from '../check';
import { Live, run, runLive } from '../interpreter';
import { forgetSession, serve, toColumns } from '../protocol';
import type { Bar, ExecContext } from '../values';
import { CTX, makeBars } from './helpers';

const LIVE: ExecContext = { ...CTX, live: true };
const HEAD = '//@version=6\nindicator("t", overlay=true)\n';

/** the same bars with the forming bar moved: a tick */
const tickOf = (bars: Bar[], k: number): Bar[] => {
  const last = bars[bars.length - 1];
  const moved = { ...last, high: last.high + k, close: last.close + k * 0.5, volume: last.volume + k };
  return [...bars.slice(0, -1), moved];
};
/** the same bars with one more, a new bar that has just opened */
const nextBar = (bars: Bar[]): Bar[] => {
  const last = bars[bars.length - 1];
  const open = last.close;
  return [...bars, { time: last.time + 3600000, open, high: open + 1, low: open - 1, close: open + 0.25, volume: 10 }];
};

const bars = makeBars(120);
const plotted = (r: ReturnType<typeof run>, i = 0) => Array.from(r.plots[i].values);

describe('a tick of the forming bar', () => {
  const fixtures = join(__dirname, 'fixtures');
  const files = readdirSync(fixtures).filter((f) => f.endsWith('.pine'));

  it.each(files)('gives what a whole run gives: %s', (file) => {
    const src = readFileSync(join(fixtures, file), 'utf8');
    if (/@expect[^\n]*\berror=/.test(src)) return;
    // varip is the one thing a tick does not give back as a whole run does: the variable carries on from the last tick
    if (/\bvarip\b/.test(src)) return;
    const script = compileScript(src);
    let live: Live | null = null;
    // the first call starts from nothing, the others fork what the first kept
    for (const [i, b] of [bars, tickOf(bars, 1), tickOf(bars, 2), tickOf(bars, -1)].entries()) {
      const got = runLive(live, script, b, LIVE);
      live = got.live;
      expect(got.result, `call ${i}`).toEqual(run(script, b, LIVE));
    }
    // every script that does not ask for other bars keeps its run (a copy that failed would show up as a whole run)
    if (!/\bsecurity\s*\(|request\./.test(src)) expect(live, 'kept').not.toBeNull();
  });

  it('makes the run again when a tick shows that the second argument of a version 4 rsi is a series', () => {
    // 3 on every closed bar, 4 on the forming one: not a length after all, so every bar is a ratio
    const script = compileScript('//@version=4\nstudy("t")\nd = 3\nd := barstate.islast ? 4 : 3\nplot(rsi(close, d))');
    const ratio = (c: number, d: number) => 100 - 100 / (1 + c / d);
    const first = runLive(null, script, bars, LIVE);
    const n = bars.length;
    expect(plotted(first.result)[n - 1]).toBeCloseTo(ratio(bars[n - 1].close, 4));
    expect(plotted(first.result)[n - 2]).toBeCloseTo(ratio(bars[n - 2].close, 3));
    // the copy that was kept goes on as a ratio
    const next = tickOf(bars, 1);
    const tick = runLive(first.live, script, next, LIVE);
    expect(tick.result).toEqual(run(script, next, LIVE));
    expect(plotted(tick.result)[n - 1]).toBeCloseTo(ratio(next[n - 1].close, 4));
  });

  it('does not work out the bars it already has', () => {
    const script = compileScript(`${HEAD}x = ta.ema(close, 5)\nplot(x)`);
    const first = runLive(null, script, bars, LIVE);
    expect(first.live).not.toBeNull();
    const tick = runLive(first.live, script, tickOf(bars, 3), LIVE);
    expect(tick.live).toBe(first.live);
    // the closed bars were not calculated again: the result of the first call is not the one the tick built on
    expect(plotted(tick.result).slice(0, -1)).toEqual(plotted(first.result).slice(0, -1));
    expect(plotted(tick.result)[119]).not.toBe(plotted(first.result)[119]);
  });

  it('is a whole run when the chart is not live, or has no closed bar behind the last one', () => {
    const script = compileScript(`${HEAD}plot(close)`);
    expect(runLive(null, script, bars, CTX).live).toBeNull();
    expect(runLive(null, script, bars.slice(0, 2), LIVE).live).toBeNull();
  });

  it('starts again when the closed bars or the inputs are not the ones it kept', () => {
    const script = compileScript(`${HEAD}n = input.int(3, "n")\nplot(ta.sma(close, n))`);
    const first = runLive(null, script, bars, LIVE, { inputs: [3] });
    const again = runLive(first.live, script, tickOf(bars, 1), LIVE, { inputs: [3] });
    expect(again.live).toBe(first.live);
    const other = runLive(first.live, script, tickOf(bars, 1), LIVE, { inputs: [9] });
    expect(other.live).not.toBe(first.live);
    expect(other.result).toEqual(run(script, tickOf(bars, 1), LIVE, { inputs: [9] }));
    const older = runLive(again.live, script, makeBars(121).slice(1), LIVE, { inputs: [3] });
    expect(older.live).not.toBe(first.live);
  });

  it('starts from the state of the last closed bar every time, however many ticks came before', () => {
    const script = compileScript(`${HEAD}var float total = 0.0\nvar arr = array.new_float()\ntotal += close\narray.push(arr, close)\nplot(total)\nplot(array.size(arr))\nplot(ta.rma(close, 7))`);
    let live: Live | null = null;
    for (let k = 0; k < 6; k++) {
      const got = runLive(live, script, tickOf(bars, k), LIVE);
      live = got.live;
      expect(got.result.plots.map((p) => p.values[119]), `tick ${k}`).toEqual(run(script, tickOf(bars, k), LIVE).plots.map((p) => p.values[119]));
      expect(got.result.plots[1].values[119]).toBe(120);
    }
  });

  it('draws the objects of the forming bar once, not once per tick', () => {
    const script = compileScript(`${HEAD}if barstate.islast\n    label.new(bar_index, high, "now")\n    line.new(bar_index - 5, close, bar_index, close)`);
    let live: Live | null = null;
    for (let k = 0; k < 4; k++) {
      const got = runLive(live, script, tickOf(bars, k), LIVE);
      live = got.live;
      expect(got.result.drawings.labels).toHaveLength(1);
      expect(got.result.drawings.lines).toHaveLength(1);
    }
  });

  it('keeps the orders and trades of the closed bars, and takes back those of the forming one', () => {
    const script = compileScript('//@version=6\nstrategy("s", overlay=true)\nlong = ta.crossover(close, ta.sma(close, 10))\nif long\n    strategy.entry("L", strategy.long)\nif ta.crossunder(close, ta.sma(close, 10))\n    strategy.close("L")');
    let live: Live | null = null;
    for (let k = 0; k < 5; k++) {
      const b = tickOf(bars, k * 3 - 6);
      const got = runLive(live, script, b, LIVE);
      live = got.live;
      expect(got.result.strategy, `tick ${k}`).toEqual(run(script, b, LIVE).strategy);
      expect(got.result.orders).toEqual(run(script, b, LIVE).orders);
    }
  });

  it('reports the same alerts a whole run does', () => {
    const script = compileScript(`${HEAD}alertcondition(close > open, "up", "went up")\nif close > open\n    alert("up bar", alert.freq_once_per_bar_close)\nplot(close)`);
    let live: Live | null = null;
    for (let k = 0; k < 4; k++) {
      const b = tickOf(bars, k - 2);
      const got = runLive(live, script, b, LIVE);
      live = got.live;
      expect(got.result.alerts).toEqual(run(script, b, LIVE).alerts);
    }
  });

  it('shows a mistake the forming bar causes, with its line', () => {
    const script = compileScript(`${HEAD}a = array.new_float()\nx = barstate.islast ? array.get(a, 3) : 1.0\nplot(x)`);
    expect(() => runLive(null, script, bars, LIVE)).toThrow(/out of bounds|index/i);
    try {
      runLive(null, script, bars, LIVE);
    } catch (err) {
      expect((err as { line?: number }).line).toBe(4);
    }
  });
});

describe('the variables a tick keeps', () => {
  const script = compileScript(`${HEAD}varip int ticks = 0\nvar int closed = 0\nvarip arr = array.new_float()\nticks += 1\nclosed += 1\nif barstate.islast\n    array.push(arr, close)\nplot(ticks)\nplot(closed)\nplot(array.size(arr))\nplot(barstate.isnew ? 1 : 0)`);
  const at = (r: ReturnType<typeof run>, i: number) => r.plots[i].values[119];

  it('carry varip from tick to tick and roll var back', () => {
    let live: Live | null = null;
    const seen: number[][] = [];
    for (let k = 0; k < 4; k++) {
      const got = runLive(live, script, tickOf(bars, k), LIVE);
      live = got.live;
      seen.push([at(got.result, 0), at(got.result, 1), at(got.result, 2)]);
    }
    // 119 closed bars once each, then one more execution per tick; `closed` counts a bar once; the array grew by a close per tick
    expect(seen).toEqual([[120, 120, 1], [121, 120, 2], [122, 120, 3], [123, 120, 4]]);
  });

  it('tell the first tick of a bar from the others', () => {
    let live: Live | null = null;
    const isnew: number[] = [];
    for (let k = 0; k < 3; k++) {
      const got = runLive(live, script, tickOf(bars, k), LIVE);
      live = got.live;
      isnew.push(at(got.result, 3));
    }
    expect(isnew).toEqual([1, 0, 0]);
    // history bars are all new
    expect(Array.from(runLive(null, script, bars, LIVE).result.plots[3].values.slice(100, 119))).toEqual(new Array(19).fill(1));
  });

  it('go on across a new bar, where a run from scratch would start over', () => {
    let live: Live | null = null;
    let b = bars;
    for (let k = 0; k < 3; k++) {
      const got = runLive(live, script, tickOf(b, k), LIVE);
      live = got.live;
    }
    // the forming bar closed (with the values of its last tick) and a new one opened
    b = nextBar(tickOf(bars, 2));
    const got = runLive(live, script, b, LIVE);
    expect(got.live).not.toBeNull();
    // the closed bar ended with the value of its last tick, 122, and the new bar counts on from there
    expect(got.result.plots[0].values[120]).toBe(123);
    expect(got.result.plots[1].values[120]).toBe(121);
    // the next tick on the new bar goes on from there
    const next = runLive(got.live, script, tickOf(b, 1), LIVE);
    expect(next.result.plots[0].values[120]).toBe(124);
    // a chart that was not following (two bars at once) starts over, every bar counting once
    const strange = runLive(next.live, script, nextBar(nextBar(b)), LIVE);
    expect(strange.result.plots[0].values[122]).toBe(123);
  });
});

describe('scripts that ask for other bars', () => {
  it('are calculated whole every time, with the answer a whole run gives', () => {
    const script = compileScript(`${HEAD}h = request.security(syminfo.tickerid, "120", close)\nplot(h)`);
    const first = runLive(null, script, bars, LIVE);
    expect(first.live).toBeNull();
    expect(first.result).toEqual(run(script, bars, LIVE));
    const again = runLive(first.live, script, tickOf(bars, 2), LIVE);
    expect(again.result).toEqual(run(script, tickOf(bars, 2), LIVE));
  });

  it('give the list of bars to fetch when the forming bar is the first to ask', () => {
    const script = compileScript(`${HEAD}x = barstate.islast ? request.security("OTHER", "60", close) : close\nplot(x)`);
    const got = runLive(null, script, bars, LIVE);
    expect(got.live).toBeNull();
    expect(got.result.requests.map((r) => r.symbol)).toEqual(['OTHER']);
  });
});

describe('sessions in the worker', () => {
  const request = (id: number, session: string | undefined, b: Bar[]) => ({
    id, code: `${HEAD}varip int t = 0\nt += 1\nplot(t)`, bars: toColumns(b), ctx: LIVE, timeoutMs: 5000, session,
  });
  const lastOf = (reply: ReturnType<typeof serve>) => {
    if (!reply.ok) throw new Error(reply.message);
    const v = reply.result.plots[0].values;
    return v[v.length - 1];
  };

  it('keep the run of the closed bars under the name of a copy', () => {
    expect([1, 2, 3].map((k) => lastOf(serve(request(k, 'a#1', tickOf(bars, k)))))).toEqual([120, 121, 122]);
    // another copy of the script has a state of its own
    expect(lastOf(serve(request(4, 'b#1', tickOf(bars, 1))))).toBe(120);
  });

  it('are let go when the copy leaves the chart', () => {
    serve(request(1, 'c#1', bars));
    expect(lastOf(serve(request(2, 'c#1', tickOf(bars, 1))))).toBe(121);
    forgetSession('c#1');
    expect(lastOf(serve(request(3, 'c#1', tickOf(bars, 2))))).toBe(120);
  });

  it('do not change a request made without one', () => {
    expect([1, 2].map((k) => lastOf(serve(request(k, undefined, tickOf(bars, k)))))).toEqual([120, 120]);
  });

  it('are kept for a few copies, the oldest let go first', () => {
    for (let i = 0; i < 12; i++) serve(request(i, `many#${i}`, bars));
    expect(lastOf(serve(request(100, 'many#0', tickOf(bars, 1))))).toBe(120); // forgotten: started over
    expect(lastOf(serve(request(101, 'many#11', tickOf(bars, 1))))).toBe(121); // kept
  });
});
