import { describe, expect, it } from 'vitest';
import { clampPanelWidth, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN } from '../panelWidth';

describe('clampPanelWidth', () => {
  it('keeps widths inside the limits', () => {
    expect(clampPanelWidth(302, 1600)).toBe(302);
    expect(clampPanelWidth(10, 1600)).toBe(PANEL_MIN);
    expect(clampPanelWidth(5000, 3000)).toBe(PANEL_MAX);
  });

  it('never takes more than half of a narrow window', () => {
    expect(clampPanelWidth(500, 700)).toBe(350);
    expect(clampPanelWidth(500, 300)).toBe(PANEL_MIN);
  });

  it('falls back to the default for garbage', () => {
    expect(clampPanelWidth(Number.NaN, 1600)).toBe(PANEL_DEFAULT);
  });
});
