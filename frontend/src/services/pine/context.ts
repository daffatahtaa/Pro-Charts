// Where a script gets facts about the chart it runs on (symbol, timezone). The app registers one
// provider at start-up; scripts read it each time they run, so a symbol change is picked up.

import type { ExecContext } from './values';
import { appTimeframeToPine } from './values';

export interface PineExecContext {
  symbolInfo?: {
    symbol?: string;
    description?: string;
    digits?: number;
    point?: number;
    category?: string;
  };
  timezone?: string;
  /** the app's timeframe name ("15m", "1h", "1d"); when absent it is read from the bar spacing */
  timeframe?: string;
}

let provider: (() => PineExecContext) | null = null;

export function registerPineContextProvider(fn: () => PineExecContext): void {
  provider = fn;
}

export function currentPineContext(): PineExecContext {
  try {
    return provider ? provider() : {};
  } catch {
    return {};
  }
}

/** timeframe in Pine notation from the distance between bars, in seconds */
export function timeframeFromSpacing(sec: number): string {
  if (!(sec > 0)) return '60';
  if (sec >= 27 * 86400) return 'M';
  if (sec >= 6.5 * 86400) return 'W';
  if (sec >= 86400) return sec % 86400 === 0 && sec > 86400 ? `${sec / 86400}D` : 'D';
  if (sec % 60 === 0) return String(sec / 60);
  return `${sec}S`;
}

/** the context a script runs with, for bars spaced `spacingSec` apart */
export function execContextFor(spacingSec: number, lastBarTime: number, base: PineExecContext = currentPineContext()): ExecContext {
  const si = base.symbolInfo;
  const timeframe = base.timeframe ? appTimeframeToPine(base.timeframe) : timeframeFromSpacing(spacingSec);
  return {
    symbol: si?.symbol,
    description: si?.description,
    digits: si?.digits,
    point: si?.point,
    category: si?.category,
    timezone: base.timezone,
    timeframe,
    live: spacingSec > 0 && Date.now() < lastBarTime + spacingSec * 1000,
  };
}
