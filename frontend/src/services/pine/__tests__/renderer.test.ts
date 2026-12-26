import type { IndicatorDrawParams, KLineData } from 'klinecharts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearPineRuntimeDiagnostic, getPineRuntimeDiagnostic } from '../diagnostics';
import {
  buildRows, indicatorTemplate, paintRun, PineInstance, PineRows, priceBounds, registerPineInstance, releasePineInstance,
} from '../renderer';
import { sampleBars } from '../sample';
import { runPine } from './helpers';

// klinecharts is only needed for its registry here; its node build does not expose named exports
const { registered } = vi.hoisted(() => ({ registered: [] as string[] }));
vi.mock('klinecharts', () => ({ registerIndicator: (t: { name: string }) => registered.push(t.name) }));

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

  it('reports a runtime error with its line and clears it after a good run', async () => {
    const bad = new PineInstance(spec('//@version=6\nindicator("T")\nx = array.new_float(0)\nplot(array.get(x, 2))'));
    expect(await bad.run(klines, [])).toBeNull();
    expect(getPineRuntimeDiagnostic('PINE_TEST')).toMatchObject({ level: 'error', line: 4 });
    expect(getPineRuntimeDiagnostic('PINE_TEST')!.message).not.toMatch(/^Line/);
    await new PineInstance(spec(code)).run(klines, [5]);
    expect(getPineRuntimeDiagnostic('PINE_TEST')).toBeNull();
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
