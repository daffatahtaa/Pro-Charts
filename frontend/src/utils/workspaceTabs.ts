import { type ChartType, parseInterval, type WorkspaceTab } from '../types/chart';
import { CHART_TYPES } from './chartTypes';

export const START_DEFAULT = { symbol: 'XAUUSD', timeframe: '15m', chartType: 'candle_solid' as ChartType };

/** What the chart opens with: the active tab's symbol, interval and chart type; the defaults for what is missing or unknown. */
export function startFromTab(tab?: Partial<Pick<WorkspaceTab, 'symbol' | 'timeframe' | 'chartType'>>) {
  const symbol = typeof tab?.symbol === 'string' ? tab.symbol.trim() : '';
  const timeframe = tab?.timeframe && parseInterval(tab.timeframe) ? tab.timeframe : START_DEFAULT.timeframe;
  const chartType = CHART_TYPES.find((t) => t.value === tab?.chartType)?.value ?? START_DEFAULT.chartType;
  return { symbol: symbol || START_DEFAULT.symbol, timeframe, chartType };
}

type Start = Pick<WorkspaceTab, 'symbol' | 'timeframe' | 'chartType' | 'layoutMode' | 'activePaneId' | 'secondaryPanes'>;

/** The tabs with the active one brought up to what is on screen (only the fields a reload needs). */
export function withActiveSnapshot(tabs: WorkspaceTab[], activeId: string, now: Start): WorkspaceTab[] {
  const { symbol, timeframe, chartType, layoutMode, activePaneId, secondaryPanes } = now;
  return tabs.map((t) => (t.id === activeId ? { ...t, symbol, timeframe, chartType, layoutMode, activePaneId, secondaryPanes } : t));
}
