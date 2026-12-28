import type { IndicatorDrawParams, KLineData } from 'klinecharts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerPineDataProvider } from '../context';
import { clearPineRuntimeDiagnostic, getPineRuntimeDiagnostic } from '../diagnostics';
import { getScriptAlertSources } from '../scriptAlerts';
import { getStrategyReport } from '../strategyReports';
import {
  buildRows, indicatorTemplate, paintRun, PineInstance, PineRows, priceBounds, registerPineInstance, releasePineInstance,
} from '../renderer';
import { sampleBars } from '../sample';
import { runPine } from './helpers';

// klinecharts is only needed for its registry here; its node build does not expose named exports
const { registered, templates } = vi.hoisted(() => ({ registered: [] as string[], templates: new Map<string, any>() }));
vi.mock('klinecharts', () => ({ registerIndicator: (t: { name: string }) => { registered.push(t.name); templates.set(t.name, t); } }));

const bars = sampleBars(120);
const klines: KLineData[] = bars.map((b) => ({ timestamp: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }));

/** a canvas context that records every call; reading an unset property gives nothing useful on purpose */
function recorder() {
  const calls: Array<[string, any[]]> = [];
  const props: Record<string, any> = {};
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy({}, {
    get(_t, name: string) {
      if (name in props) return props[name];
      if (name === 'measureText') return (t: string) => ({ width: t.length * 5 });
      if (name === 'createLinearGradient') return () => gradient;
      return (...args: any[]) => { calls.push([name, args]); };
    },
    set(_t, name: string, value) { props[name] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const named = (n: string) => calls.filter(([c]) => c === n);
  return { ctx, calls, named, props };
}

/** draw parameters over `klines`; the axes only know `convertToPixel`, as in klinecharts 9 */
function drawParams(ctx: CanvasRenderingContext2D, rows?: PineRows): IndicatorDrawParams {
  const n = klines.length;
  return {
    ctx,
    kLineDataList: klines,
    indicator: { result: rows ?? [] },
    visibleRange: { from: 0, to: n - 1, realFrom: 0, realTo: n - 1 },
    bounding: { width: 1000, height: 300, left: 0, right: 1000, top: 0, bottom: 300 },
    barSpace: { bar: 8, halfBar: 4, gapBar: 6, halfGapBar: 3 },
    defaultStyles: {},
    xAxis: { convertToPixel: (i: number) => i * 8 + 4 },
    yAxis: { convertToPixel: (v: number) => 300 - (v - 80) * 5 },
  } as unknown as IndicatorDrawParams;
}

const runOf = (body: string, overlay = true) => runPine(`//@version=6\nindicator("t", overlay=${overlay})\n${body}`, bars).result;
const paint = (body: string, overlay = true) => {
  const rec = recorder();
  paintRun(drawParams(rec.ctx), runOf(body, overlay), 'home', overlay);
  return rec;
};

describe('price scale bounds', () => {
  it('holds plots shifted by their offset, hlines and the histogram base', () => {
    const run = runOf('plot(close, offset=2)\nhline(50)\nplot(close, style=plot.style_columns, histbase=10)', false);
    const { lo, hi } = priceBounds(run, 'home', false);
    expect(hi[5]).toBeCloseTo(Math.max(bars[3].close, 50, bars[5].close), 9);
    expect(lo[5]).toBeCloseTo(Math.min(bars[3].close, 10, 50), 9);
  });

  it('keeps plots that go to the main chart out of the pane scale, and counts them for the main part', () => {
    const run = runOf('plot(close, force_overlay=true)\nplot(ta.sma(close, 5) - 80)', false);
    const home = priceBounds(run, 'home', false);
    const main = priceBounds(run, 'main', false);
    expect(home.hi[50]).toBeCloseTo(runPine(`//@version=6\nindicator("t")\nplot(ta.sma(close, 5) - 80)`, bars).result.plots[0].values[50], 9);
    expect(main.hi[50]).toBe(bars[50].close);
  });

  it('counts an absolute shape at its value but not an above-bar shape', () => {
    const run = runOf('plotshape(close > open ? 500 : na, location=location.absolute)\nplotshape(close > open, location=location.abovebar)');
    const { hi } = priceBounds(run, 'home', true);
    const up = bars.findIndex((b) => b.close > b.open);
    expect(hi[up]).toBe(500);
    const down = bars.findIndex((b) => b.close <= b.open);
    expect(hi[down]).toBe(-Infinity);
  });

  it('writes two hidden figures per bar and keeps the run reachable but out of the row list', () => {
    const run = runOf('plot(close)');
    const rows = buildRows(run, 'home', true, klines.length + 3);
    expect(rows).toHaveLength(klines.length + 3);
    expect(rows[10]).toEqual({ __lo: bars[10].close, __hi: bars[10].close });
    expect(rows[klines.length + 1]).toEqual({});
    expect(rows.__run).toBe(run);
    expect(Object.keys(rows)).not.toContain('__run');
  });
});

describe('painting', () => {
  it('strokes a plot using only convertToPixel from the axes', () => {
    const { named } = paint('plot(close, color=color.red, linewidth=2)');
    expect(named('stroke').length).toBeGreaterThan(0);
    expect(named('lineTo').length).toBe(bars.length - 1);
  });

  it('moves a plot right by its offset', () => {
    const first = (body: string) => paint(body).named('moveTo')[0][1][0] as number;
    expect(first('plot(close)')).toBe(4);
    expect(first('plot(close, offset=5)')).toBe(5 * 8 + 4);
  });

  it('breaks a linebr plot at na and bridges a line plot', () => {
    const body = (style: string) => `plot(bar_index % 10 < 5 ? close : na, style=${style})`;
    expect(paint(body('plot.style_linebr')).named('stroke').length).toBeGreaterThan(paint(body('plot.style_line')).named('stroke').length);
  });

  it('draws an hline across the whole pane with its dash pattern', () => {
    const { named, calls } = paint('hline(100, linestyle=hline.style_dashed)');
    const dashes = calls.filter(([c]) => c === 'setLineDash').map(([, args]) => args[0] as number[]);
    expect(dashes[0]).toEqual([]); // starts from a clean pattern, whatever the grid left behind
    expect(dashes).toContainEqual([6, 4]);
    expect(named('lineTo')[0][1][0]).toBe(1000);
  });

  describe('plotarrow', () => {
    const apexes = (overlay: boolean) =>
      paint('plotarrow(close > open ? 1 : -1, minheight=10, maxheight=20)', overlay).named('moveTo').map(([, a]) => a[1] as number);

    it('hangs the arrows from the low and the high of the bar in the price pane', () => {
      const b = bars[0];
      const y = (price: number) => 300 - (price - 80) * 5;
      expect(apexes(true)[0]).toBeCloseTo(b.close > b.open ? y(b.low) + 3 : y(b.high) - 3, 9);
    });

    it('rests them on the edges of a pane that has no price scale', () => {
      expect(new Set(apexes(false))).toEqual(new Set([300 - 4 - 20, 4 + 20]));
    });
  });

  it('fills the band between two plots once for one colour', () => {
    const { named } = paint('a = plot(close)\nb = plot(open)\nfill(a, b, color=color.new(color.blue, 80))');
    expect(named('fill')).toHaveLength(1);
    expect(named('closePath').length).toBeGreaterThan(0);
  });

  it('fills a new piece when the fill colour changes', () => {
    const { named } = paint('a = plot(close)\nb = plot(open)\nfill(a, b, color=close > open ? color.green : color.red)');
    expect(named('fill').length).toBeGreaterThan(1);
  });

  it('paints one background column per coloured bar', () => {
    const { named } = paint('bgcolor(close > open ? color.green : na)');
    expect(named('fillRect')).toHaveLength(bars.filter((b) => b.close > b.open).length);
  });

  it('puts a shape on every bar its condition holds', () => {
    const { named } = paint('plotshape(close > open, style=shape.triangleup, location=location.belowbar)');
    expect(named('fill')).toHaveLength(bars.filter((b) => b.close > b.open).length);
  });

  it('colours the bars of the main chart for barcolor', () => {
    const rec = recorder();
    paintRun(drawParams(rec.ctx), runOf('barcolor(close > open ? color.lime : na)', false), 'main', false);
    expect(rec.named('fillRect').length).toBe(bars.filter((b) => b.close > b.open).length);
  });

  it('paints custom candles and does not repeat them on the main chart for a pane script', () => {
    const body = 'plotcandle(open, high, low, close, color=color.blue)';
    expect(paint(body).named('fillRect')).toHaveLength(bars.length);
    const rec = recorder();
    paintRun(drawParams(rec.ctx), runOf(body, false), 'main', false);
    expect(rec.named('fillRect')).toHaveLength(0);
  });

  it('draws nothing for a script without output and does not throw on an empty run', () => {
    expect(paint('x = close').calls.filter(([c]) => c === 'stroke' || c === 'fill')).toHaveLength(0);
  });
});

describe('drawing objects on the pane', () => {
  const once = (body: string) => `if bar_index == 5\n${body.split('\n').map((l) => `    ${l}`).join('\n')}`;

  it('counts labels at their price, lines at their ends and boxes on every bar they span', () => {
    const run = runOf(once('label.new(10, 500, "x")\nline.new(20, 700, 30, 5)\nbox.new(40, 900, 45, 1)\nlabel.new(12, 0, "above", yloc=yloc.abovebar)'), false);
    const { lo, hi } = priceBounds(run, 'home', false);
    expect(hi[10]).toBe(500);
    expect(hi[20]).toBe(700);
    expect(lo[30]).toBe(5);
    for (let j = 40; j <= 45; j++) { expect(hi[j]).toBe(900); expect(lo[j]).toBe(1); }
    expect(hi[46]).toBe(-Infinity);
    expect(hi[12]).toBe(-Infinity); // an above-bar label has no price of its own
  });

  it('stretches the span of an extended box and ignores drawings far outside the data', () => {
    const run = runOf(once('box.new(50, 900, 60, 1, extend=extend.both)\nlabel.new(100000, 777, "far")'), false);
    const { hi } = priceBounds(run, 'home', false);
    expect(hi[0]).toBe(900);
    expect(hi[bars.length - 1]).toBe(900);
    expect(Math.max(...Array.from(hi))).toBe(900);
  });

  it('keeps force_overlay drawings out of the pane scale and in the main part', () => {
    const run = runOf('label.new(bar_index, 800, "m", force_overlay=true)\nlabel.new(bar_index, 20, "p")', false);
    const last = bars.length - 1;
    expect(priceBounds(run, 'home', false).hi[last]).toBe(20);
    expect(priceBounds(run, 'main', false).hi[last]).toBe(800);
  });

  it('draws a line between its two points and stretches it to the pane edge when it extends', () => {
    const plain = paint(once('line.new(10, 100, 20, 110)'));
    expect(plain.named('moveTo')[0][1]).toEqual([84, 200]);
    expect(plain.named('lineTo')[0][1]).toEqual([164, 150]);
    const ext = paint(once('line.new(10, 100, 20, 110, extend=extend.right)'));
    expect(ext.named('lineTo')[0][1][0]).toBeGreaterThan(1000);
    const dashed = paint(once('line.new(10, 100, 20, 110, style=line.style_dashed)'));
    expect(dashed.calls.filter(([c]) => c === 'setLineDash').map(([, a]) => a[0] as number[])).toContainEqual([7, 5]);
  });

  it('puts a head on an arrow line', () => {
    const { named } = paint(once('line.new(10, 100, 20, 110, style=line.style_arrow_right)'));
    expect(named('fill')).toHaveLength(1);
  });

  it('fills a box between the pixels of its corners and writes its text', () => {
    const { named } = paint(once('box.new(10, 110, 20, 100, bgcolor=color.red, text="zone")'));
    expect(named('fillRect')[0][1]).toEqual([84, 150, 80, 50]);
    expect(named('fillText').map(([, a]) => a[0])).toContain('zone');
  });

  it('draws a curved closed polyline as one segment per point', () => {
    const { named } = paint(once('pts = array.new<chart.point>()\npts.push(chart.point.from_index(10, 100))\npts.push(chart.point.from_index(20, 105))\npts.push(chart.point.from_index(30, 98))\npolyline.new(pts, curved=true, closed=true, fill_color=color.blue)'));
    expect(named('bezierCurveTo')).toHaveLength(3);
    expect(named('fill')).toHaveLength(1);
  });

  it('fills the space between two lines', () => {
    const { named } = paint(once('a = line.new(10, 100, 20, 110)\nb = line.new(10, 90, 20, 95)\nlinefill.new(a, b, color.new(color.blue, 80))'));
    const fills = named('fill');
    expect(fills).toHaveLength(1);
  });

  it('writes a label next to its point, and a table cell by cell at its corner', () => {
    const { named } = paint('label.new(5, 100, "hello")\nt = table.new(position.top_right, 2, 1)\ntable.cell(t, 0, 0, "a")\ntable.cell(t, 1, 0, "b")');
    const texts = named('fillText').map(([, a]) => a[0]);
    expect(texts).toEqual(expect.arrayContaining(['hello', 'a', 'b']));
    const b = named('fillText').find(([, a]) => a[0] === 'b')!;
    expect(b[1][1]).toBeGreaterThan(900); // inside the right half of the pane
    expect(b[1][2]).toBeLessThan(40); // and at its top
  });

  it('hangs an above-bar label on the bar high, or on the top edge of a pane without a price scale', () => {
    const text = (overlay: boolean) => paint('label.new(5, 0, "up", yloc=yloc.abovebar)', overlay).named('fillText').find(([, a]) => a[0] === 'up')![1][2] as number;
    expect(text(true)).toBeLessThan(300 - (bars[5].high - 80) * 5);
    expect(text(false)).toBeLessThan(40);
  });

  it('paints force_overlay drawings only on the main chart part of a script with its own pane', () => {
    const run = runOf('label.new(5, 100, "mainonly", force_overlay=true)\nlabel.new(5, 100, "paneonly")', false);
    const texts = (scope: 'home' | 'main') => {
      const rec = recorder();
      paintRun(drawParams(rec.ctx), run, scope, false);
      return rec.named('fillText').map(([, a]) => a[0]);
    };
    expect(texts('home')).toContain('paneonly');
    expect(texts('home')).not.toContain('mainonly');
    expect(texts('main')).toContain('mainonly');
    expect(texts('main')).not.toContain('paneonly');
  });
});

describe('the fills of a strategy', () => {
  const code = (overlay: boolean) => `//@version=6\nstrategy("t", overlay=${overlay})\nif bar_index == 10\n    strategy.entry("Long entry", strategy.long)\nif bar_index == 20\n    strategy.close("Long entry")`;
  const texts = (rec: ReturnType<typeof recorder>) => rec.named('fillText').map(([, a]) => a[0]);

  it('are marked with their ids on the price chart', () => {
    const run = runPine(code(true), bars).result;
    expect(run.orders.map((o) => [o.kind, o.bar])).toEqual([['entry', 11], ['exit', 21]]);
    const rec = recorder();
    paintRun(drawParams(rec.ctx), run, 'home', true);
    expect(texts(rec)).toContain('Long entry');
    expect(texts(rec)).toContain('Close entry(s) \u2026'); // a long exit id is cut
    expect(rec.named('fill').length).toBeGreaterThanOrEqual(2);
  });

  it('go to the main part of a script that has a pane of its own', () => {
    const run = runPine(code(false), bars).result;
    const pane = recorder();
    paintRun(drawParams(pane.ctx), run, 'home', false);
    expect(texts(pane)).not.toContain('Long entry');
    const main = recorder();
    paintRun(drawParams(main.ctx), run, 'main', false);
    expect(texts(main)).toContain('Long entry');
  });

  it('are kept out of the report of an indicator', () => {
    const run = runPine('//@version=6\nindicator("t", overlay=true)\nplot(close)', bars).result;
    const rec = recorder();
    paintRun(drawParams(rec.ctx), run, 'home', true);
    expect(run.strategy).toBeNull();
  });
});

describe('copies of one script', () => {
  const spec = (code: string) => ({ savedName: 'PINE_TEST', code, title: 'T', shortTitle: 'T', isMain: false, defaults: [5] });
  const code = '//@version=6\nindicator("T")\nlen = input.int(5)\nplot(ta.sma(close, len))';

  afterEach(() => clearPineRuntimeDiagnostic('PINE_TEST'));

  it('registers each copy under a name of its own', () => {
    const a = registerPineInstance(spec(code), false);
    const b = registerPineInstance(spec(code), true);
    expect(a.name).not.toBe(b.name);
    expect(b.mainName).toBeDefined();
    for (const n of [a.name, b.name, b.mainName!]) expect(registered).toContain(n);
    expect(new Set(registered).size).toBe(registered.length);
    releasePineInstance(a.name);
    releasePineInstance(b.name);
  });

  it('calculates each copy with its own inputs', async () => {
    const one = indicatorTemplate('one', new PineInstance(spec(code)), 'home');
    const two = indicatorTemplate('two', new PineInstance(spec(code)), 'home');
    const a = (await one.calc(klines, { calcParams: [3] })) as PineRows;
    const b = (await two.calc(klines, { calcParams: [20] })) as PineRows;
    expect(a.__run!.plots[0].values[50]).not.toBeCloseTo(b.__run!.plots[0].values[50], 6);
    expect(a.__run!.plots[0].values[50]).toBeCloseTo(klines.slice(48, 51).reduce((s, k) => s + k.close, 0) / 3, 9);
  });

  it('shares one calculation between the pane part and the main-chart part', async () => {
    const inst = new PineInstance(spec(code));
    const home = (await indicatorTemplate('h', inst, 'home').calc(klines, { calcParams: [5] })) as PineRows;
    const main = (await indicatorTemplate('m', inst, 'main').calc(klines, { calcParams: [5] })) as PineRows;
    expect(main.__run).toBe(home.__run);
  });

  it('does not recalculate when only the forming bar moved, but does when a bar is added', async () => {
    const inst = new PineInstance(spec(code));
    const first = await inst.run(klines, [5]);
    const moved = klines.slice();
    moved[moved.length - 1] = { ...moved[moved.length - 1], close: moved[moved.length - 1].close + 1 };
    expect(await inst.run(moved, [5])).toBe(first);
    const grown = [...klines, { ...klines[klines.length - 1], timestamp: klines[klines.length - 1].timestamp + 900000 }];
    expect(await inst.run(grown, [5])).not.toBe(first);
  });

  describe('a copy that is removed while it calculates', () => {
    const strategy = '//@version=6\nstrategy("S", overlay=true)\nif bar_index % 20 == 0\n    strategy.entry("L", strategy.long)\nif bar_index % 20 == 10\n    strategy.close("L")\nalert("go", alert.freq_once_per_bar)';
    const strategySpec = { ...spec(strategy), defaults: [] };

    it('leaves nothing behind, whether the script ran or failed', async () => {
      for (const code of [strategy, '//@version=6\nindicator("T")\nplot(1 / 0 > 0 ? array.get(array.new_float(1), 5) : 1)']) {
        const { name } = registerPineInstance({ ...strategySpec, code }, false);
        const pending = templates.get(name).calc(klines, { calcParams: [] });
        await Promise.resolve(); // the calculation has started when the copy is removed
        releasePineInstance(name);
        await pending;
        expect(getStrategyReport('PINE_TEST')).toBeUndefined();
        expect(getScriptAlertSources().some((s) => s.script === 'PINE_TEST')).toBe(false);
        expect(getPineRuntimeDiagnostic('PINE_TEST')).toBeNull();
      }
    });

    it('still reports once it has calculated and is on the chart', async () => {
      const { name } = registerPineInstance(strategySpec, false);
      await templates.get(name).calc(klines, { calcParams: [] });
      expect(getStrategyReport('PINE_TEST')).toBeDefined();
      expect(getScriptAlertSources().some((s) => s.script === 'PINE_TEST')).toBe(true);
      releasePineInstance(name);
      expect(getStrategyReport('PINE_TEST')).toBeUndefined();
    });
  });

  describe('the last tick of a burst', () => {
    const lastClose = (run: { plots: Array<{ values: Float64Array }> } | null) => (run ? run.plots[0].values[klines.length - 1] : NaN);
    const withClose = (close: number): KLineData[] => {
      const next = klines.slice();
      next[next.length - 1] = { ...next[next.length - 1], close };
      return next;
    };
    const plainCode = '//@version=6\nindicator("T", overlay=true)\nplot(close)';

    afterEach(() => vi.useRealTimers());

    it('is calculated once the fresh result has aged, and the chart is told to draw it', async () => {
      vi.useFakeTimers();
      const inst = new PineInstance(spec(plainCode));
      const redraw = vi.fn();
      inst.onStale = redraw;
      const first = await inst.run(klines, []);
      // three ticks in a row are answered with the first result, one timer waits for the newest data
      for (const c of [101, 102, 103]) expect(await inst.run(withClose(c), [])).toBe(first);
      expect(redraw).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(600);
      expect(redraw).toHaveBeenCalledTimes(1);
      // what the chart asks for next is the newest tick, at once
      const now = await inst.run(withClose(103), []);
      expect(lastClose(now)).toBe(103);
      expect(now).not.toBe(first);
    });

    it('takes the newest data, not the data of the first tick of the burst', async () => {
      vi.useFakeTimers();
      const inst = new PineInstance(spec(plainCode));
      inst.onStale = () => undefined;
      await inst.run(klines, []);
      const live = withClose(101);
      await inst.run(live, []);
      // the chart changes the forming candle in place
      live[live.length - 1] = { ...live[live.length - 1], close: 250 };
      await vi.advanceTimersByTimeAsync(600);
      expect(lastClose(await inst.run(live, []))).toBe(250);
    });

    it('does nothing for a copy that nobody asked to draw again, or that is gone', async () => {
      vi.useFakeTimers();
      const quiet = new PineInstance(spec(plainCode));
      await quiet.run(klines, []);
      await quiet.run(withClose(101), []);
      expect(vi.getTimerCount()).toBe(0);
      const gone = new PineInstance(spec(plainCode));
      const redraw = vi.fn();
      gone.onStale = redraw;
      await gone.run(klines, []);
      await gone.run(withClose(101), []);
      expect(vi.getTimerCount()).toBe(1);
      gone.dispose();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(redraw).not.toHaveBeenCalled();
    });

    it('is not asked for again when the chart has the newest result already', async () => {
      vi.useFakeTimers();
      const inst = new PineInstance(spec(plainCode));
      const redraw = vi.fn();
      inst.onStale = redraw;
      await inst.run(klines, []);
      await inst.run(withClose(101), []);
      await vi.advanceTimersByTimeAsync(600);
      expect(redraw).toHaveBeenCalledTimes(1);
      // the redraw asks again with the same data: answered from the result, no new timer
      await inst.run(withClose(101), []);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('reports a runtime error with its line and clears it after a good run', async () => {
    const bad = new PineInstance(spec('//@version=6\nindicator("T")\nx = array.new_float(0)\nplot(array.get(x, 2))'));
    expect(await bad.run(klines, [])).toBeNull();
    expect(getPineRuntimeDiagnostic('PINE_TEST')).toMatchObject({ level: 'error', line: 4 });
    expect(getPineRuntimeDiagnostic('PINE_TEST')!.message).not.toMatch(/^Line/);
    await new PineInstance(spec(code)).run(klines, [5]);
    expect(getPineRuntimeDiagnostic('PINE_TEST')).toBeNull();
  });

  describe('bars of another symbol', () => {
    const other = (code: string) => spec(`//@version=6\nindicator("T")\n${code}`);
    const answer = (symbol: string) => bars.map((b) => ({ ...b, close: b.close + (symbol === 'GBPUSD' ? 1000 : 2000) }));
    afterEach(() => registerPineDataProvider(null));

    it('fetches what request.security asked for and runs the script again with it', async () => {
      const asked: Array<[string, string, number]> = [];
      registerPineDataProvider(async (symbol, timeframe, limit) => {
        asked.push([symbol, timeframe, limit]);
        return answer(symbol);
      });
      const inst = new PineInstance(other('plot(request.security("GBPUSD", "15", close))'));
      const run = await inst.run(klines, []);
      expect(asked).toHaveLength(1);
      expect(asked[0][0]).toBe('GBPUSD');
      expect(asked[0][1]).toBe('15m');
      expect(run!.requests).toEqual([]);
      expect(run!.plots[0].values[60]).toBeCloseTo(bars[60].close + 1000, 9);
    });

    it('does not fetch the same bars again for the next calculation', async () => {
      let calls = 0;
      registerPineDataProvider(async (symbol) => { calls++; return answer(symbol); });
      const inst = new PineInstance(other('plot(request.security("GBPUSD", "15", close))'));
      await inst.run(klines, []);
      const grown = [...klines, { ...klines[klines.length - 1], timestamp: klines[klines.length - 1].timestamp + 900000 }];
      await inst.run(grown, []);
      expect(calls).toBe(1);
    });

    it('draws the rest of the script and says so when the bars cannot be had', async () => {
      registerPineDataProvider(async () => { throw new Error('offline'); });
      const run = await new PineInstance(other('plot(request.security("GBPUSD", "15", close))\nplot(close)')).run(klines, []);
      expect(run).not.toBeNull();
      expect(run!.plots[1].values[60]).toBeCloseTo(bars[60].close, 9);
      expect(run!.warnings.join(' ')).toMatch(/GBPUSD/);
    });

    it('shows the error of the script when the bars it was waiting for cannot be had', async () => {
      // with the bars of GBPUSD the index is 0 and the script draws; without them x is na and the index is out of bounds
      const code = 'x = request.security("GBPUSD", "15", close)\na = array.new_float(1, 3.0)\nplot(array.get(a, na(x) ? 5 : 0))';
      registerPineDataProvider(async () => { throw new Error('offline'); });
      expect(await new PineInstance(other(code)).run(klines, [])).toBeNull();
      const d = getPineRuntimeDiagnostic('PINE_TEST')!;
      expect(d).toMatchObject({ level: 'error', line: 5 });
      expect(d.message).toMatch(/out of bounds/);
      // the same script with the bars at hand draws and has no error
      registerPineDataProvider(async (symbol) => answer(symbol));
      const run = await new PineInstance(other(code)).run(klines, []);
      expect(run!.plots[0].values[60]).toBe(3);
      expect(getPineRuntimeDiagnostic('PINE_TEST')).toBeNull();
    });

    it('stops waiting for bars that do not arrive and runs the script without them', async () => {
      vi.useFakeTimers();
      try {
        registerPineDataProvider(() => new Promise<never>(() => undefined));
        const pending = new PineInstance(other('plot(request.security("GBPUSD", "15", close))\nplot(close)')).run(klines, []);
        await vi.advanceTimersByTimeAsync(60000);
        const run = await pending;
        expect(run).not.toBeNull();
        expect(run!.plots[1].values[60]).toBeCloseTo(bars[60].close, 9);
        expect(run!.warnings.join(' ')).toMatch(/GBPUSD/);
      } finally {
        vi.useRealTimers();
      }
    });

    it('stops asking after three rounds', async () => {
      let calls = 0;
      registerPineDataProvider(async (symbol) => { calls++; return answer(symbol); });
      // each symbol is only asked for once the one before it has answered, so every round finds one more
      const code = [
        'a = request.security("AAA", "15", close)',
        'b = na(a) ? na : request.security("BBB", "30", close)',
        'c = na(b) ? na : request.security("CCC", "30", close)',
        'd = na(c) ? na : request.security("DDD", "30", close)',
        'plot(d)',
      ].join('\n');
      const run = await new PineInstance(other(code)).run(klines, []);
      expect(run).not.toBeNull();
      expect(calls).toBe(3);
      expect(run!.requests.map((r) => r.symbol)).toEqual(['DDD']);
    });
  });

  it('says why a chart is empty', async () => {
    await new PineInstance(spec('//@version=6\nindicator("T")\nx = close')).run(klines, []);
    const d = getPineRuntimeDiagnostic('PINE_TEST')!;
    expect(d.level).toBe('warning');
    expect(d.explain![0]).toMatch(/never called plot/);
  });

  it('draws what the result holds and asks the default drawing to stay away', async () => {
    const rec = recorder();
    const tpl = indicatorTemplate('x', new PineInstance(spec(code)), 'home');
    const rows = (await tpl.calc(klines, { calcParams: [5] })) as PineRows;
    expect(tpl.draw({ ...drawParams(rec.ctx, rows), indicator: { result: rows } } as IndicatorDrawParams)).toBe(true);
    expect(rec.named('stroke').length).toBeGreaterThan(0);
  });

  it('lists the visible plots in the tooltip with their values at the crosshair', async () => {
    const tpl = indicatorTemplate('x', new PineInstance(spec(code)), 'home');
    const rows = (await tpl.calc(klines, { calcParams: [5] })) as PineRows;
    const tip = tpl.createTooltipDataSource({ indicator: { result: rows, precision: 4 }, crosshair: { dataIndex: 60 }, kLineDataList: klines });
    expect(tip.values).toHaveLength(1);
    expect((tip.values[0].value as { text: string }).text).toBe(rows.__run!.plots[0].values[60].toFixed(4));
  });
});
