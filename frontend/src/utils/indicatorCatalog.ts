import type { ActiveIndicator } from '../types/chart';
import { rankBy } from './matchText';

export type IndicatorCategory = 'trend' | 'momentum' | 'volatility' | 'volume';

export const INDICATOR_CATEGORIES: Array<{ id: IndicatorCategory; label: string }> = [
  { id: 'trend', label: 'Trend' },
  { id: 'momentum', label: 'Momentum' },
  { id: 'volatility', label: 'Volatility' },
  { id: 'volume', label: 'Volume' },
];

export interface IndicatorTemplate {
  name: string;
  label: string;
  isMain: boolean;
  defaultParams: number[];
  description: string;
  category: IndicatorCategory;
}

/** The indicators the chart engine draws by itself. */
export const INDICATOR_CATALOG: IndicatorTemplate[] = [
  { name: 'EMA', label: 'EMA (Exponential Moving Average)', isMain: true, defaultParams: [20, 50, 200], description: 'Overlay EMA lines on price candles', category: 'trend' },
  { name: 'MA', label: 'MA (Simple Moving Average)', isMain: true, defaultParams: [10, 20, 50], description: 'Simple moving average overlays', category: 'trend' },
  { name: 'SAR', label: 'SAR (Parabolic SAR)', isMain: true, defaultParams: [2, 2, 20], description: 'Stop and Reverse trend dots', category: 'trend' },
  { name: 'BOLL', label: 'BOLL (Bollinger Bands)', isMain: true, defaultParams: [20, 2], description: 'Volatility bands around 20-period SMA', category: 'volatility' },
  { name: 'RSI', label: 'RSI (Relative Strength Index)', isMain: false, defaultParams: [14], description: 'Momentum oscillator (0-100)', category: 'momentum' },
  { name: 'MACD', label: 'MACD', isMain: false, defaultParams: [12, 26, 9], description: 'Moving Average Convergence Divergence', category: 'momentum' },
  { name: 'KDJ', label: 'KDJ (Stochastic)', isMain: false, defaultParams: [9, 3, 3], description: 'Stochastic K/D/J oscillator', category: 'momentum' },
  { name: 'CCI', label: 'CCI (Commodity Channel Index)', isMain: false, defaultParams: [20], description: 'Cyclical trend oscillator', category: 'momentum' },
  { name: 'WR', label: 'WR (Williams %R)', isMain: false, defaultParams: [14], description: 'Overbought / oversold momentum indicator', category: 'momentum' },
  { name: 'VOL', label: 'VOL (Volume)', isMain: false, defaultParams: [5, 10, 20], description: 'Tick volume histogram with moving averages', category: 'volume' },
];

/** "20, 50" as numbers; the positive numbers typed, or `fallback` when none were. */
export function parseParams(raw: string | undefined, fallback: number[]): number[] {
  if (!raw || !raw.trim()) return fallback;
  const parsed = raw
    .split(',')
    .map((n) => Number(n.trim()))
    .filter((n) => !Number.isNaN(n) && n > 0);
  return parsed.length > 0 ? parsed : fallback;
}

/** A new instance of a catalog indicator, ready for the chart. */
export function newIndicator(tpl: IndicatorTemplate, params?: number[], now = Date.now()): ActiveIndicator {
  return {
    id: `${tpl.name}_${now}`,
    name: tpl.name,
    paneId: tpl.isMain ? 'candle_pane' : '',
    isMain: tpl.isMain,
    calcParams: params ?? tpl.defaultParams,
    visible: true,
  };
}

/** What the Indicators dialog's sidebar can show. */
export type IndicatorView = 'all' | 'favorites' | 'scripts' | IndicatorCategory;

export const INDICATOR_VIEWS: Array<{ id: IndicatorView; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'scripts', label: 'My scripts' },
  ...INDICATOR_CATEGORIES,
];

/** The part of a saved script the lists look at. */
export interface ScriptLike {
  name: string;
  title: string;
  shortTitle: string;
}

/** Built-in indicators in a sidebar view that match the search text, best match first. */
export function builtInsFor(view: IndicatorView, favorites: readonly string[], query: string): IndicatorTemplate[] {
  const inView = INDICATOR_CATALOG.filter((t) =>
    view === 'all' ? true : view === 'favorites' ? favorites.includes(t.name) : view === 'scripts' ? false : t.category === view
  );
  return query.trim() ? rankBy(inView, query, (t) => `${t.label} ${t.name}`) : inView;
}

/** Saved scripts in a sidebar view that match the search text, best match first. */
export function scriptsFor<T extends ScriptLike>(
  scripts: readonly T[],
  view: IndicatorView,
  favorites: readonly string[],
  query: string
): T[] {
  const inView =
    view === 'all' || view === 'scripts'
      ? [...scripts]
      : view === 'favorites'
        ? scripts.filter((s) => favorites.includes(s.name))
        : [];
  return query.trim() ? rankBy(inView, query, (s) => `${s.title} ${s.shortTitle} ${s.name}`) : inView;
}
