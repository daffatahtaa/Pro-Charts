import { describe, expect, it } from 'vitest';
import { DEFAULT_CHART_SETTINGS } from '../../types/chart';
import { candleBarStyle, displayDigits } from '../chartStyles';

describe('displayDigits', () => {
  it('follows the symbol when automatic and the user otherwise', () => {
    expect(displayDigits(-1, 5)).toBe(5);
    expect(displayDigits(2, 5)).toBe(2);
    expect(displayDigits(0, 5)).toBe(0);
  });
});

describe('candleBarStyle', () => {
  it('uses the chosen colours', () => {
    const s = candleBarStyle({ ...DEFAULT_CHART_SETTINGS, bullBodyColor: '#010203' });
    expect(s.upColor).toBe('#010203');
    expect(s.downBorderColor).toBe(DEFAULT_CHART_SETTINGS.bearBorderColor);
  });

  it('hides each part when its switch is off', () => {
    const s = candleBarStyle({ ...DEFAULT_CHART_SETTINGS, showBody: false, showBorders: false, showWicks: false });
    expect([s.upColor, s.downColor, s.upBorderColor, s.downBorderColor, s.upWickColor, s.downWickColor]).toEqual(
      Array(6).fill('transparent')
    );
  });
});
