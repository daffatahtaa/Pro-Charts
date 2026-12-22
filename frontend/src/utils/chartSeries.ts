import { registerIndicator } from 'klinecharts';
import type { ChartType } from '../types/chart';
import { compareValues } from './compare';

/** Name of the indicator that draws the chart types the library has no style for. */
export const SERIES_INDICATOR = 'pc_series';
/** One indicator per compared symbol (three at most). */
export const COMPARE_INDICATORS = ['pc_cmp_1', 'pc_cmp_2', 'pc_cmp_3'] as const;

export interface SeriesStyle {
  type: ChartType;
  up: string;
  down: string;
  line: string;
}

/** The colours the custom series use. The chart keeps it up to date before it redraws. */
export const seriesStyle: SeriesStyle = {
  type: 'candle_solid',
  up: 'rgb(38, 166, 154)',
  down: 'rgb(239, 83, 80)',
  line: 'rgb(41, 98, 255)',
};

interface Bar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface SeriesDrawArgs {
  ctx: CanvasRenderingContext2D;
  kLineDataList: Bar[];
  visibleRange: { from: number; to: number };
  barSpace: { bar: number; gapBar: number };
  bounding: { height: number };
  xAxis: { convertToPixel: (index: number) => number };
  yAxis: { convertToPixel: (value: number) => number };
}

/** Draws the visible bars of one custom chart type. Always returns true: nothing else is drawn for it. */
export function drawSeries(a: SeriesDrawArgs, s: SeriesStyle): boolean {
  const { ctx, kLineDataList: data, visibleRange, barSpace, bounding, xAxis, yAxis } = a;
  if (data.length === 0) return true;
  const from = Math.max(0, visibleRange.from - 1);
  const to = Math.min(data.length - 1, visibleRange.to + 1);
  const width = Math.max(1, barSpace.gapBar);
  const x = (i: number) => xAxis.convertToPixel(i);
  const y = (v: number) => yAxis.convertToPixel(v);
  const tone = (i: number) => (data[i].close >= data[i].open ? s.up : s.down);

  ctx.save();
  // The canvas is shared with the dashed price lines drawn just before: start from a plain solid pen
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  switch (s.type) {
    case 'columns':
      for (let i = from; i <= to; i++) {
        const top = y(data[i].close);
        ctx.fillStyle = tone(i);
        ctx.fillRect(x(i) - width / 2, top, width, Math.max(1, bounding.height - top));
      }
      break;
    case 'high_low':
      for (let i = from; i <= to; i++) {
        const top = y(data[i].high);
        ctx.fillStyle = tone(i);
        ctx.fillRect(x(i) - width / 2, top, width, Math.max(1, y(data[i].low) - top));
      }
      break;
    case 'hlc_bars':
      ctx.lineWidth = 1;
      for (let i = from; i <= to; i++) {
        const prev = i > 0 ? data[i - 1].close : data[i].open;
        ctx.strokeStyle = data[i].close >= prev ? s.up : s.down;
        const cx = Math.round(x(i)) + 0.5;
        const close = y(data[i].close);
        ctx.beginPath();
        ctx.moveTo(cx, y(data[i].high));
        ctx.lineTo(cx, y(data[i].low));
        ctx.moveTo(cx, close);
        ctx.lineTo(cx + Math.max(2, width / 2), close);
        ctx.stroke();
      }
      break;
    case 'volume_candles': {
      let most = 0;
      for (let i = from; i <= to; i++) most = Math.max(most, data[i].volume ?? 0);
      for (let i = from; i <= to; i++) {
        const d = data[i];
        const w = Math.max(1, width * (most > 0 ? 0.2 + (0.8 * (d.volume ?? 0)) / most : 1));
        const cx = x(i);
        const open = y(d.open);
        const close = y(d.close);
        ctx.fillStyle = tone(i);
        ctx.fillRect(Math.round(cx), y(d.high), 1, Math.max(1, y(d.low) - y(d.high)));
        ctx.fillRect(cx - w / 2, Math.min(open, close), w, Math.max(1, Math.abs(close - open)));
      }
      break;
    }
    case 'step_line':
    case 'line_markers': {
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = s.line;
      ctx.beginPath();
      for (let i = from; i <= to; i++) {
        const px = x(i);
        const py = y(data[i].close);
        if (i === from) ctx.moveTo(px, py);
        else if (s.type === 'step_line') {
          ctx.lineTo(px, y(data[i - 1].close));
          ctx.lineTo(px, py);
        } else ctx.lineTo(px, py);
      }
      ctx.stroke();
      if (s.type === 'line_markers' && barSpace.bar >= 6) {
        ctx.fillStyle = s.line;
        for (let i = from; i <= to; i++) {
          ctx.beginPath();
          ctx.arc(x(i), y(data[i].close), 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    default:
      break;
  }
  ctx.restore();
  return true;
}

let registered = false;

/** Registers the custom series and compare indicators with the chart library (once). */
export function registerSeriesIndicators(): void {
  if (registered) return;
  registered = true;
  registerIndicator({
    name: SERIES_INDICATOR,
    shortName: '',
    figures: [],
    calc: (list: unknown[]) => list.map(() => ({})),
    draw: (p: any) => drawSeries(p, seriesStyle),
  } as any);
  for (const name of COMPARE_INDICATORS) registerIndicator(compareIndicator(name) as any);
}

/**
 * The line of a compared symbol. The figure has no title on purpose: the library writes the value of every
 * titled figure at the pane's top left, in the line's colour, right under the legend's own text.
 */
export function compareIndicator(name: string) {
  return {
    name,
    shortName: '',
    figures: [{ key: 'v', type: 'line' }],
    // calcParams[0] is the time at the left edge of the view; extendData.candles is the other symbol
    calc: (list: any[], indicator: any) => {
      const other = indicator?.extendData?.candles;
      const anchor = indicator?.calcParams?.[0];
      if (!Array.isArray(other) || other.length === 0 || typeof anchor !== 'number') return list.map(() => ({}));
      return compareValues(list, other, anchor).map((v) => (v === null ? {} : { v }));
    },
  };
}
