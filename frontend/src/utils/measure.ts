/**
 * The measure: the ruler in the drawing bar, and Shift + click on the chart.
 *
 * Its result is not a saved drawing, it is a "system" overlay. The drawing list, the selection, the
 * right-click menu, the trash button and the object tree therefore never see it, and once it is done
 * nothing could take it off the chart. Its id is kept here (in a ref of the chart pane) so that Esc,
 * Delete, a click elsewhere and "remove all drawings" can all reach it.
 */

/** Name of the overlay that the drawing bar and the Shift gesture both start. */
export const MEASURE_TOOL = 'rulerMeasure';

/** The part of the klinecharts chart that is needed here. */
export interface MeasureChart {
  getOverlayById(id: string): unknown;
  removeOverlay(filter: { id: string }): void;
}

/** Holds the id of the finished measure, or null (a React ref fits). */
export interface FinishedMeasure {
  current: string | null;
}

/** Whether a finished measure is on the chart. An id the chart no longer has (a new symbol clears it) does not count. */
export function hasMeasure(chart: MeasureChart | null | undefined, held: FinishedMeasure): boolean {
  return held.current !== null && Boolean(chart?.getOverlayById(held.current));
}

/** Takes the finished measure off the chart. False when there was none, so the key press can go on to something else. */
export function dismissMeasure(chart: MeasureChart | null | undefined, held: FinishedMeasure): boolean {
  const there = hasMeasure(chart, held);
  if (there) chart?.removeOverlay({ id: held.current as string });
  held.current = null;
  return there;
}
