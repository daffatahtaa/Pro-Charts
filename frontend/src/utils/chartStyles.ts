import type { ChartThemeSettings } from '../types/chart';
import { COLORS } from './palette';

/** Decimals to show on prices: the user's choice, or the symbol's own when it is set to automatic (-1). */
export function displayDigits(precision: number, symbolDigits: number): number {
  return precision >= 0 ? precision : symbolDigits;
}

/** The `candle.bar` part of the chart styles for the user's body, border and wick choices. */
export function candleBarStyle(s: ChartThemeSettings) {
  const body = (c: string) => (s.showBody ? c : 'transparent');
  const border = (c: string) => (s.showBorders ? c : 'transparent');
  const wick = (c: string) => (s.showWicks ? c : 'transparent');
  return {
    upColor: body(s.bullBodyColor),
    downColor: body(s.bearBodyColor),
    noChangeColor: COLORS.muted,
    upBorderColor: border(s.bullBorderColor),
    downBorderColor: border(s.bearBorderColor),
    noChangeBorderColor: COLORS.muted,
    upWickColor: wick(s.bullWickColor),
    downWickColor: wick(s.bearWickColor),
    noChangeWickColor: COLORS.muted,
  };
}
