import { describe, expect, it, vi } from 'vitest';
import { MEASURE_TOOL, dismissMeasure, hasMeasure } from '../measure';

/** A chart that holds overlays by id, like klinecharts: they can be looked up and removed by id. */
function fakeChart(ids: string[]) {
  const on = new Set(ids);
  return {
    getOverlayById: vi.fn((id: string) => (on.has(id) ? { id } : null)),
    removeOverlay: vi.fn((filter: { id: string }) => void on.delete(filter.id)),
    has: (id: string) => on.has(id),
  };
}

const holding = (id: string | null) => ({ current: id });

describe('the measure (ruler, or Shift + click)', () => {
  it('is the overlay the drawing bar and the Shift gesture both start', () => {
    expect(MEASURE_TOOL).toBe('rulerMeasure');
  });

  it('comes off the chart when it is dismissed, and the drawings stay', () => {
    const chart = fakeChart(['trend-1', 'ruler-7']);
    const held = holding('ruler-7');
    expect(dismissMeasure(chart, held)).toBe(true);
    expect(chart.has('ruler-7')).toBe(false);
    expect(chart.has('trend-1')).toBe(true);
    expect(held.current).toBeNull();
  });

  it('is dismissed once: a second Esc has nothing left to do', () => {
    const chart = fakeChart(['ruler-7']);
    const held = holding('ruler-7');
    dismissMeasure(chart, held);
    expect(dismissMeasure(chart, held)).toBe(false);
    expect(chart.removeOverlay).toHaveBeenCalledTimes(1);
  });

  it('says there was nothing to dismiss, so Esc and Delete go on to something else', () => {
    const chart = fakeChart(['trend-1']);
    expect(dismissMeasure(chart, holding(null))).toBe(false);
    expect(chart.removeOverlay).not.toHaveBeenCalled();
    expect(chart.has('trend-1')).toBe(true);
  });

  it('is there for the right-click menu while it is on the chart, and not after', () => {
    const chart = fakeChart(['ruler-7']);
    const held = holding('ruler-7');
    expect(hasMeasure(chart, held)).toBe(true);
    dismissMeasure(chart, held);
    expect(hasMeasure(chart, held)).toBe(false);
  });

  it('does not count an id the chart no longer has (a new symbol clears the chart)', () => {
    const chart = fakeChart([]);
    const held = holding('ruler-7');
    expect(hasMeasure(chart, held)).toBe(false);
    expect(dismissMeasure(chart, held)).toBe(false);
    expect(chart.removeOverlay).not.toHaveBeenCalled();
    expect(held.current).toBeNull();
  });

  it('copes with a chart that is not there yet', () => {
    expect(hasMeasure(null, holding('ruler-7'))).toBe(false);
    expect(dismissMeasure(null, holding('ruler-7'))).toBe(false);
  });
});
