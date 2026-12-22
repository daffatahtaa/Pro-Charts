/** The range the chart library keeps for a price axis: `from`..`to` in the axis's own unit (price, percent or log10), `real*` in price. */
export interface AxisRange {
  from: number;
  to: number;
  range: number;
  realFrom: number;
  realTo: number;
  realRange: number;
}

/** What a tick of the "indexed to 100" scale says: the first bar in view is 100, the percent change is added to it. */
export const indexedText = (percent: number | string): string => (100 + Number(percent)).toFixed(2);

/** The crosshair label on that scale. The library writes "2.45%" for a percent scale; this makes it "102.45". */
export function indexedLabel(text: string): string {
  const percent = text.endsWith('%') ? Number(text.slice(0, -1)) : NaN;
  return Number.isFinite(percent) ? indexedText(percent) : text;
}

/**
 * The price range after the time axis was zoomed by `factor` (new bar space / old one): it shrinks or
 * grows by the same factor around its middle, so the bars keep their shape ("lock price to bar ratio").
 * Null for a factor that makes no sense.
 */
export function zoomRange(range: AxisRange, factor: number, log: boolean): AxisRange | null {
  if (!Number.isFinite(factor) || factor <= 0) return null;
  const middle = (range.from + range.to) / 2;
  const half = (range.to - range.from) / 2 / factor;
  const [from, to] = [middle - half, middle + half];
  const [realFrom, realTo] = log ? [10 ** from, 10 ** to] : [from, to];
  return { from, to, range: to - from, realFrom, realTo, realRange: Math.abs(realTo - realFrom) };
}
