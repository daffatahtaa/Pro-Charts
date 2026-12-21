import type { LayoutMode, PaneConfig, PaneId, Timeframe } from '../types/chart';

export interface LayoutSpec {
  id: LayoutMode;
  label: string;
  cols: number;
  rows: number;
}

export const MAX_PANES = 16;

export const LAYOUTS: LayoutSpec[] = [
  { id: '1', label: 'Single chart', cols: 1, rows: 1 },
  { id: '2v', label: '2 charts side by side', cols: 2, rows: 1 },
  { id: '2h', label: '2 charts stacked', cols: 1, rows: 2 },
  { id: '3v', label: '3 charts in a row', cols: 3, rows: 1 },
  { id: '3h', label: '3 charts in a column', cols: 1, rows: 3 },
  { id: '4', label: '4 charts', cols: 2, rows: 2 },
  { id: '6', label: '6 charts', cols: 3, rows: 2 },
  { id: '8', label: '8 charts', cols: 4, rows: 2 },
  { id: '9', label: '9 charts', cols: 3, rows: 3 },
  { id: '12', label: '12 charts', cols: 4, rows: 3 },
  { id: '16', label: '16 charts', cols: 4, rows: 4 },
];

export function layoutSpec(id: LayoutMode): LayoutSpec {
  return LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];
}

/** The panes a layout shows, in reading order. Pane 1 is the main chart. */
export function paneIdsFor(id: LayoutMode): PaneId[] {
  const { cols, rows } = layoutSpec(id);
  return Array.from({ length: cols * rows }, (_, i) => `pane-${i + 1}` as PaneId);
}

/** Where a new pane starts, so a bigger layout is not a wall of one symbol. */
const SYMBOLS = [
  'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'GBPJPY',
  'XAUUSD', 'XAGUSD', 'EURGBP', 'NZDUSD', 'AUDJPY', 'EURAUD', 'GBPAUD',
];
const TIMEFRAMES: Timeframe[] = ['1h', '4h', '1D'];

/** Pane 2 is the first secondary pane. */
export function defaultPaneConfig(id: PaneId): PaneConfig {
  const n = Math.max(2, Number(id.slice(5)) || 2) - 2;
  return { id, symbol: SYMBOLS[n % SYMBOLS.length], timeframe: TIMEFRAMES[n % TIMEFRAMES.length] };
}

/** Configs for every secondary pane (2 to 16). */
export function defaultPanes(): Record<PaneId, PaneConfig> {
  const out: Record<string, PaneConfig> = {};
  for (let i = 2; i <= MAX_PANES; i++) {
    const id = `pane-${i}` as PaneId;
    out[id] = defaultPaneConfig(id);
  }
  return out;
}

/** Every secondary pane with the same symbol and/or interval. */
export function allPanesOn(
  panes: Record<PaneId, PaneConfig>,
  patch: Partial<Pick<PaneConfig, 'symbol' | 'timeframe'>>
): Record<PaneId, PaneConfig> {
  const out = {} as Record<PaneId, PaneConfig>;
  for (const id of Object.keys(panes) as PaneId[]) out[id] = { ...panes[id], ...patch };
  return out;
}
