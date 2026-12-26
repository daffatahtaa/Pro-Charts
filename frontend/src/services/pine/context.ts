// Where a script gets facts about the chart it runs on (symbol, timezone). The app registers one
// provider at start-up; scripts read it each time they run, so a symbol change is picked up.

import { pineTfToApp, RequestNeed } from './requests';
import type { Bar, ExecContext } from './values';
import { appTimeframeToPine, timeframeSeconds } from './values';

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

// ------------------------------------------------------------------ bars of other symbols and timeframes

/** the latest `limit` bars of a symbol on a timeframe (the app's names for it: "15m", "1h", "1D") */
export type PineDataProvider = (symbol: string, timeframe: string, limit: number) => Promise<Bar[]>;

let dataProvider: PineDataProvider | null = null;

export function registerPineDataProvider(fn: PineDataProvider | null): void {
  dataProvider = fn;
}

const MAX_REQUEST_BARS = 10000;

/**
 * The bars a request.security() call asked for, as many as cover the span of the chart; null when there is no
 * way to get them (no provider, a timeframe in seconds, an unknown symbol, the server not answering).
 */
export async function fetchRequestedBars(need: RequestNeed, chartSpanMs: number): Promise<Bar[] | null> {
  const tf = pineTfToApp(need.timeframe);
  const sec = timeframeSeconds(need.timeframe);
  if (!dataProvider || !tf || !(sec > 0)) return null;
  const limit = Math.min(MAX_REQUEST_BARS, Math.max(100, Math.ceil(chartSpanMs / (sec * 1000)) + 50));
  try {
    const bars = await dataProvider(need.symbol, tf, limit);
    const sorted = [...bars].filter((b) => Number.isFinite(b.time)).sort((a, b) => a.time - b.time);
    return sorted.length > 0 ? sorted : null;
  } catch {
    return null;
  }
}
