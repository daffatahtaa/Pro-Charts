import type { ChartThemeSettings } from '../types/chart';
import { COLORS } from './palette';

/** Decimals to show on prices: the user's choice, or the symbol's own when it is set to automatic (-1). */
export function displayDigits(precision: number, symbolDigits: number): number {
  return precision >= 0 ? precision : symbolDigits;
}

/**
 * The `candle.bar` part of the chart styles for the user's body, border and wick choices.
 * `hidden` makes the series invisible while it still sets the price range (for types we draw ourselves).
 */
export function candleBarStyle(s: ChartThemeSettings, hidden = false) {
  const body = (c: string) => (s.showBody && !hidden ? c : 'transparent');
  const border = (c: string) => (s.showBorders && !hidden ? c : 'transparent');
  const wick = (c: string) => (s.showWicks && !hidden ? c : 'transparent');
  const flat = hidden ? 'transparent' : COLORS.muted;
  return {
    upColor: body(s.bullBodyColor),
    downColor: body(s.bearBodyColor),
    noChangeColor: flat,
    upBorderColor: border(s.bullBorderColor),
    downBorderColor: border(s.bearBorderColor),
    noChangeBorderColor: flat,
    upWickColor: wick(s.bullWickColor),
    downWickColor: wick(s.bearWickColor),
    noChangeWickColor: flat,
  };
}
