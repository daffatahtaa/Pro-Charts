import { ChartThemeSettings, ChartType, DEFAULT_CHART_SETTINGS } from '../types/chart';

/** Chart colour presets. These are chart data (colours saved with the settings), not theme tokens. */
export const THEME_PRESETS: Array<{
  name: string;
  desc: string;
  swatch: [string, string, string];
  settings: Partial<ChartThemeSettings>;
}> = [
  {
    name: 'Default',
    desc: 'Emerald & crimson on a dark canvas',
    swatch: ['#089981', '#f23645', DEFAULT_CHART_SETTINGS.canvasBgColor],
    settings: { ...DEFAULT_CHART_SETTINGS },
  },
  {
    name: 'Classic ICT / Monochrome',
    desc: 'Clean white bullish & slate bearish on deep obsidian',
    swatch: ['#ffffff', '#4b5563', '#0b0e14'],
    settings: {
      bullBodyColor: '#ffffff',
      bearBodyColor: '#4b5563',
      bullBorderColor: '#ffffff',
      bearBorderColor: '#9ca3af',
      bullWickColor: '#d1d5db',
      bearWickColor: '#9ca3af',
      canvasBgColor: '#0b0e14',
      gridVertColor: '#161b26',
      gridHorizColor: '#161b26',
      crosshairColor: '#9ca3af',
    },
  },
  {
    name: 'Neon Cyber',
    desc: 'Electric cyan & magenta on midnight slate',
    swatch: ['#00f5d4', '#ff2a85', '#0d1117'],
    settings: {
      bullBodyColor: '#00f5d4',
      bearBodyColor: '#ff2a85',
      bullBorderColor: '#00f5d4',
      bearBorderColor: '#ff2a85',
      bullWickColor: '#00f5d4',
      bearWickColor: '#ff2a85',
      canvasBgColor: '#0d1117',
      gridVertColor: '#1a2233',
      gridHorizColor: '#1a2233',
      crosshairColor: '#38bdf8',
    },
  },
  {
    name: 'Gold & Onyx',
    desc: 'Amber gold & ruby on matte onyx',
    swatch: ['#f59e0b', '#ef4444', '#111318'],
    settings: {
      bullBodyColor: '#f59e0b',
      bearBodyColor: '#ef4444',
      bullBorderColor: '#fbbf24',
      bearBorderColor: '#ef4444',
      bullWickColor: '#f59e0b',
      bearWickColor: '#ef4444',
      canvasBgColor: '#111318',
      gridVertColor: '#1d2028',
      gridHorizColor: '#1d2028',
      crosshairColor: '#a1a1aa',
    },
  },
];

export const BUILTIN_TEMPLATES: Array<{
  id: string;
  name: string;
  chartType: ChartType;
  patch: Partial<ChartThemeSettings>;
}> = [
  {
    id: 'builtin_tv_dark',
    name: 'Dark (Default)',
    chartType: 'candle_solid',
    patch: DEFAULT_CHART_SETTINGS,
  },
  {
    id: 'builtin_ict_mono',
    name: 'ICT / SMC Monochrome',
    chartType: 'candle_solid',
    patch: {
      bullBodyColor: '#e2e8f0',
      bearBodyColor: '#64748b',
      bullBorderColor: '#e2e8f0',
      bearBorderColor: '#64748b',
      bullWickColor: '#cbd5e1',
      bearWickColor: '#64748b',
      canvasBgColor: '#0f131a',
      gridVertColor: '#1a1f2b',
      gridHorizColor: '#1a1f2b',
    },
  },
  {
    id: 'builtin_emerald_crimson',
    name: 'Emerald & Crimson Classic',
    chartType: 'candle_solid',
    patch: {
      bullBodyColor: '#10b981',
      bearBodyColor: '#ef4444',
      bullBorderColor: '#059669',
      bearBorderColor: '#dc2626',
      bullWickColor: '#10b981',
      bearWickColor: '#ef4444',
      canvasBgColor: '#131722',
    },
  },
];
