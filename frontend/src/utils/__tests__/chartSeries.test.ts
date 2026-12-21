import { describe, expect, it, vi } from 'vitest';
import type { ChartType } from '../../types/chart';
import { compareIndicator, drawSeries, type SeriesDrawArgs, type SeriesStyle } from '../chartSeries';

vi.mock('klinecharts', () => ({ registerIndicator: vi.fn() }));

const data = [
  { timestamp: 1, open: 10, high: 12, low: 9, close: 11, volume: 100 },
  { timestamp: 2, open: 11, high: 13, low: 10, close: 10.5, volume: 300 },
  { timestamp: 3, open: 10.5, high: 14, low: 10, close: 13, volume: 200 },
];

function run(type: ChartType, bar = 10) {
  const calls: string[] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_t, name: string) => (...args: unknown[]) => {
        calls.push(`${name}`);
        return args;
      },
      set: () => true,
    }
  ) as unknown as CanvasRenderingContext2D;
  const args: SeriesDrawArgs = {
    ctx,
    kLineDataList: data,
    visibleRange: { from: 0, to: 2 },
    barSpace: { bar, gapBar: bar * 0.8 },
    bounding: { height: 300 },
    xAxis: { convertToPixel: (i) => 20 + i * bar },
    yAxis: { convertToPixel: (v) => 300 - v * 10 },
  };
  const style: SeriesStyle = { type, up: 'u', down: 'd', line: 'l' };
  const result = drawSeries(args, style);
  return { calls, result };
}

describe('drawSeries', () => {
  it('draws one column per visible bar', () => {
    const { calls, result } = run('columns');
    expect(result).toBe(true);
    expect(calls.filter((c) => c === 'fillRect')).toHaveLength(3);
  });
  it('draws a floating bar from low to high for each bar', () => {
    expect(run('high_low').calls.filter((c) => c === 'fillRect')).toHaveLength(3);
  });
  it('draws a wick and a body for every volume candle', () => {
    expect(run('volume_candles').calls.filter((c) => c === 'fillRect')).toHaveLength(6);
  });
  it('draws an HLC bar with a close tick for each bar', () => {
    const { calls } = run('hlc_bars');
    expect(calls.filter((c) => c === 'stroke')).toHaveLength(3);
    expect(calls.filter((c) => c === 'lineTo')).toHaveLength(6);
  });
  it('steps the line: two segments between neighbours', () => {
    const { calls } = run('step_line');
    expect(calls.filter((c) => c === 'lineTo')).toHaveLength(4);
    expect(calls).not.toContain('arc');
  });
  it('puts a marker on every bar of the marker line, unless the bars are tiny', () => {
    expect(run('line_markers').calls.filter((c) => c === 'arc')).toHaveLength(3);
    expect(run('line_markers', 3).calls).not.toContain('arc');
  });
  it('starts every drawing with a solid pen, whatever the canvas was left with', () => {
    for (const type of ['columns', 'hlc_bars', 'step_line'] as const) expect(run(type).calls[1]).toBe('setLineDash');
  });
  it('draws nothing for the types the library draws itself', () => {
    const { calls, result } = run('candle_solid');
    expect(result).toBe(true);
    expect(calls).not.toContain('fillRect');
  });
});

describe('compareIndicator', () => {
  it('has no figure title and no name: the library prints the value of a titled figure at the pane\'s top left', () => {
    const template = compareIndicator('pc_cmp_1');
    expect(template.shortName).toBe('');
    expect(template.figures).toHaveLength(1);
    expect(template.figures.every((f) => !('title' in f))).toBe(true);
  });

  it('draws nothing until it has the other symbol and where the view starts', () => {
    const { calc } = compareIndicator('pc_cmp_1');
    const list = [{ timestamp: 1 }, { timestamp: 2 }];
    expect(calc(list, { extendData: {}, calcParams: [1] })).toEqual([{}, {}]);
    expect(calc(list, { extendData: { candles: [{ timestamp: 1, close: 1 }] }, calcParams: [] })).toEqual([{}, {}]);
  });
});
