import { Dialog } from './ui/Dialog';
import { COLORS } from '../utils/palette';
import { THEME_PRESETS } from '../utils/chartPresets';
import React, { useState } from 'react';
import {
  X,
  RotateCcw,
  Palette,
  Newspaper,
  Bell,
  CandlestickChart,
  List,
  Ruler,
  TrendingUp,
  Volume2,
} from './icons';
import { Tabs, type TabItem } from './ui/Tabs';
import { playAlertSound } from '../services/sound';
import { useChartStore } from '../store/useChartStore';
import {
  ChartThemeSettings,
  DEFAULT_CHART_SETTINGS,
  NewsImpactLevel,
} from '../types/chart';

const NEWS_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD'];

type SettingsTab = 'symbol' | 'status' | 'scales' | 'canvas' | 'trading' | 'alerts' | 'events';

const icon = 'w-3.5 h-3.5';
const TABS: Array<TabItem<SettingsTab>> = [
  { id: 'symbol', label: 'Symbol', icon: <CandlestickChart className={icon} /> },
  { id: 'status', label: 'Status line', icon: <List className={icon} /> },
  { id: 'scales', label: 'Scales and lines', icon: <Ruler className={icon} /> },
  { id: 'canvas', label: 'Canvas', icon: <Palette className={icon} /> },
  { id: 'trading', label: 'Trading', icon: <TrendingUp className={icon} /> },
  { id: 'alerts', label: 'Alerts', icon: <Bell className={icon} /> },
  { id: 'events', label: 'Events', icon: <Newspaper className={icon} /> },
];


export const ChartSettingsModal: React.FC = () => {
  const {
    symbol,
    chartSettingsModalOpen,
    setChartSettingsModalOpen,
    chartSettings,
    updateChartSettings,
    resetChartSettings,
    chartNewsLabel,
  } = useChartStore();

  const [tab, setTab] = useState<SettingsTab>('symbol');

  if (!chartSettingsModalOpen) return null;

  return (
    <Dialog onClose={() => setChartSettingsModalOpen(false)} label="Chart settings">
      <div
        className="w-[680px] max-w-[calc(100vw-2rem)] bg-surface border border-line rounded-lg shadow-tv overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-line flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-fg">Chart Settings</h2>
          <button
            onClick={() => setChartSettingsModalOpen(false)}
            aria-label="Close"
            className="p-1 rounded text-muted hover:bg-line hover:text-fg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body with Left Sidebar Tabs */}
        <div className="flex h-[480px] max-h-[calc(100vh-10rem)]">
          <Tabs
            label="Settings sections"
            value={tab}
            onChange={setTab}
            items={TABS}
            className="w-44 shrink-0 border-r border-line bg-panel/40 p-2 flex flex-col gap-1 overflow-y-auto"
          />

          <div role="tabpanel" className="flex-1 min-w-0 p-4 space-y-4 overflow-y-auto">
            {tab === 'symbol' && (
              <>
                <div className="text-[11px] uppercase tracking-wider text-muted">
                  Candles Appearance
                </div>

                {/* Body */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chartSettings.showBody}
                      onChange={(e) => updateChartSettings({ showBody: e.target.checked })}
                      className="accent-accent"
                    />
                    Body
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-muted">
                      Up
                      <input
                        type="color"
                        disabled={!chartSettings.showBody}
                        value={chartSettings.bullBodyColor}
                        onChange={(e) =>
                          updateChartSettings({ bullBodyColor: e.target.value })
                        }
                        className="w-7 h-6 rounded border border-line bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-muted">
                      Down
                      <input
                        type="color"
                        disabled={!chartSettings.showBody}
                        value={chartSettings.bearBodyColor}
                        onChange={(e) =>
                          updateChartSettings({ bearBodyColor: e.target.value })
                        }
                        className="w-7 h-6 rounded border border-line bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                {/* Borders */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chartSettings.showBorders}
                      onChange={(e) =>
                        updateChartSettings({ showBorders: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    Borders
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      disabled={!chartSettings.showBorders}
                      value={chartSettings.bullBorderColor}
                      onChange={(e) =>
                        updateChartSettings({ bullBorderColor: e.target.value })
                      }
                      className="w-7 h-6 rounded border border-line bg-transparent cursor-pointer disabled:opacity-40"
                    />
                    <input
                      type="color"
                      disabled={!chartSettings.showBorders}
                      value={chartSettings.bearBorderColor}
                      onChange={(e) =>
                        updateChartSettings({ bearBorderColor: e.target.value })
                      }
                      className="w-7 h-6 rounded border border-line bg-transparent cursor-pointer disabled:opacity-40"
                    />
                  </div>
                </div>

                {/* Wicks */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chartSettings.showWicks}
                      onChange={(e) =>
                        updateChartSettings({ showWicks: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    Wick
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      disabled={!chartSettings.showWicks}
                      value={chartSettings.bullWickColor}
                      onChange={(e) =>
                        updateChartSettings({ bullWickColor: e.target.value })
                      }
                      className="w-7 h-6 rounded border border-line bg-transparent cursor-pointer disabled:opacity-40"
                    />
                    <input
                      type="color"
                      disabled={!chartSettings.showWicks}
                      value={chartSettings.bearWickColor}
                      onChange={(e) =>
                        updateChartSettings({ bearWickColor: e.target.value })
                      }
                      className="w-7 h-6 rounded border border-line bg-transparent cursor-pointer disabled:opacity-40"
                    />
                  </div>
                </div>

                <div className="text-[11px] uppercase tracking-wider text-muted pt-2">
                  Price scale
                </div>
                <label className="flex items-center justify-between text-[12.5px] text-fg">
                  Decimals
                  <select
                    value={chartSettings.pricePrecision}
                    onChange={(e) => updateChartSettings({ pricePrecision: Number(e.target.value) })}
                    className="px-1.5 py-0.5 rounded bg-panel border border-line text-[11px] text-fg outline-none"
                  >
                    <option value={-1}>Automatic (from the symbol)</option>
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="-mt-2 text-[11px] text-muted">
                  Changes what is shown on the scale and the status line. Orders keep the symbol&apos;s own precision.
                </p>

                <button
                  type="button"
                  onClick={() =>
                    updateChartSettings({
                      bullBodyColor: DEFAULT_CHART_SETTINGS.bullBodyColor,
                      bearBodyColor: DEFAULT_CHART_SETTINGS.bearBodyColor,
                      bullBorderColor: DEFAULT_CHART_SETTINGS.bullBorderColor,
                      bearBorderColor: DEFAULT_CHART_SETTINGS.bearBorderColor,
                      bullWickColor: DEFAULT_CHART_SETTINGS.bullWickColor,
                      bearWickColor: DEFAULT_CHART_SETTINGS.bearWickColor,
                      showBody: true,
                      showBorders: true,
                      showWicks: true,
                      pricePrecision: -1,
                    })
                  }
                  className="px-3 py-1.5 rounded border border-line text-[12px] text-fg hover:bg-line"
                >
                  Reset candle colours and precision
                </button>
              </>
            )}

            {tab === 'status' && (
              <>
                <div className="text-[11px] uppercase tracking-wider text-muted">
                  Status Line (Top-Left Legend)
                </div>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showOhlcValues}
                    onChange={(e) =>
                      updateChartSettings({ showOhlcValues: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  OHLC Values (O H L C)
                </label>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showBarChange}
                    onChange={(e) =>
                      updateChartSettings({ showBarChange: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Bar Change Values (+Chg / +%)
                </label>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showVolumeValue}
                    onChange={(e) =>
                      updateChartSettings({ showVolumeValue: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Volume Value (Vol)
                </label>
              </>
            )}

            {tab === 'scales' && (
              <>
                <div className="text-[11px] uppercase tracking-wider text-muted">
                  Price Scale &amp; Lines
                </div>

                {/* Last Price Line */}
                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showLastPriceLine}
                    onChange={(e) =>
                      updateChartSettings({ showLastPriceLine: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Show Last Price Line
                </label>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showCountdown}
                    onChange={(e) =>
                      updateChartSettings({ showCountdown: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Countdown to Bar Close (on Y-Axis)
                </label>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showSymbolOnPriceLabel}
                    onChange={(e) =>
                      updateChartSettings({ showSymbolOnPriceLabel: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Show Symbol Name on Price Label
                </label>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showBidAskLabels}
                    onChange={(e) =>
                      updateChartSettings({ showBidAskLabels: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Show Bid / Ask Text Labels
                </label>

                {/* Bid & Ask Lines */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chartSettings.showBidAskLines}
                      onChange={(e) =>
                        updateChartSettings({ showBidAskLines: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    Bid &amp; Ask Lines + Labels
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-[10.5px] text-muted">
                      Bid
                      <input
                        type="color"
                        disabled={!chartSettings.showBidAskLines}
                        value={chartSettings.bidLineColor}
                        onChange={(e) =>
                          updateChartSettings({ bidLineColor: e.target.value })
                        }
                        className="w-6 h-5 rounded border border-line bg-transparent cursor-pointer disabled:opacity-40"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[10.5px] text-muted">
                      Ask
                      <input
                        type="color"
                        disabled={!chartSettings.showBidAskLines}
                        value={chartSettings.askLineColor}
                        onChange={(e) =>
                          updateChartSettings({ askLineColor: e.target.value })
                        }
                        className="w-6 h-5 rounded border border-line bg-transparent cursor-pointer disabled:opacity-40"
                      />
                    </label>
                  </div>
                </div>

                {/* High / Low Marks & Lines */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chartSettings.showHighLowMarks}
                      onChange={(e) =>
                        updateChartSettings({ showHighLowMarks: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    High &amp; Low Price Labels
                  </label>
                  <input
                    type="color"
                    value={chartSettings.highLowColor}
                    onChange={(e) =>
                      updateChartSettings({ highLowColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-line bg-transparent cursor-pointer"
                  />
                </div>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showHighLowLines}
                    onChange={(e) =>
                      updateChartSettings({ showHighLowLines: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  High &amp; Low Price Lines (Visible Range)
                </label>
              </>
            )}

            {tab === 'canvas' && (
              <>
                <div className="text-[11px] uppercase tracking-wider text-muted">
                  Canvas & Grid
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] text-fg">Background Color</span>
                  <input
                    type="color"
                    value={chartSettings.canvasBgColor}
                    onChange={(e) =>
                      updateChartSettings({ canvasBgColor: e.target.value })
                    }
                    className="w-8 h-6 rounded border border-line bg-transparent cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chartSettings.showGridVert}
                      onChange={(e) =>
                        updateChartSettings({ showGridVert: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    Vertical Grid Lines
                  </label>
                  <input
                    type="color"
                    disabled={!chartSettings.showGridVert}
                    value={chartSettings.gridVertColor}
                    onChange={(e) =>
                      updateChartSettings({ gridVertColor: e.target.value })
                    }
                    className="w-8 h-6 rounded border border-line bg-transparent cursor-pointer disabled:opacity-40"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chartSettings.showGridHoriz}
                      onChange={(e) =>
                        updateChartSettings({ showGridHoriz: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    Horizontal Grid Lines
                  </label>
                  <input
                    type="color"
                    disabled={!chartSettings.showGridHoriz}
                    value={chartSettings.gridHorizColor}
                    onChange={(e) =>
                      updateChartSettings({ gridHorizColor: e.target.value })
                    }
                    className="w-8 h-6 rounded border border-line bg-transparent cursor-pointer disabled:opacity-40"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] text-fg">Crosshair Color</span>
                  <input
                    type="color"
                    value={chartSettings.crosshairColor}
                    onChange={(e) =>
                      updateChartSettings({ crosshairColor: e.target.value })
                    }
                    className="w-8 h-6 rounded border border-line bg-transparent cursor-pointer"
                  />
                </div>

                <div className="h-[1px] bg-line" />

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showWatermark}
                    onChange={(e) =>
                      updateChartSettings({ showWatermark: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Show Symbol Watermark
                </label>

                <div className="h-[1px] bg-line" />

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-wider text-muted">
                      Interface / UI Scale
                    </span>
                    <span className="text-[11px] font-mono-num text-accent font-semibold">
                      {Math.round((chartSettings.uiScale || 1) * 100)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {([0.8, 0.9, 1.0, 1.1, 1.25] as const).map((scaleVal) => {
                      const active = Math.abs((chartSettings.uiScale || 1) - scaleVal) < 0.01;
                      return (
                        <button
                          key={scaleVal}
                          type="button"
                          onClick={() => updateChartSettings({ uiScale: scaleVal })}
                          className={`py-1.5 rounded text-[11.5px] font-mono-num font-semibold border transition-colors ${
                            active
                              ? 'bg-accent border-accent text-white'
                              : 'bg-panel border-line text-fg hover:border-accent/60'
                          }`}
                        >
                          {Math.round(scaleVal * 100)}%
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-muted">
                    Scales toolbars, panels, modals, and chart axis labels while keeping chart
                    canvas rendering 1:1 pixel crisp.
                  </p>
                </div>

                <div className="h-[1px] bg-line" />

                <div className="text-[11px] uppercase tracking-wider text-muted">
                  1-Click Theme Presets
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {THEME_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      onClick={() => updateChartSettings(preset.settings)}
                      className="flex items-center justify-between p-2.5 rounded bg-panel border border-line hover:border-accent text-left transition-colors"
                    >
                      <div>
                        <div className="text-[12.5px] font-semibold text-fg">
                          {preset.name}
                        </div>
                        <div className="text-[11px] text-muted">{preset.desc}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        {preset.swatch.map((c, idx) => (
                          <span
                            key={idx}
                            className="w-4 h-4 rounded-sm border border-line"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}

            {tab === 'trading' && (
              <>
                <div className="text-[11px] uppercase tracking-wider text-muted">
                  Trading
                </div>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.oneClickTrading}
                    onChange={(e) => updateChartSettings({ oneClickTrading: e.target.checked })}
                    className="accent-accent"
                  />
                  One-Click Buy / Sell Buttons
                </label>
                <p className="-mt-2 ml-6 text-[11px] text-muted">
                  Adds SELL and BUY buttons to the chart. Off until you turn it on.
                </p>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.confirmOrders}
                    onChange={(e) => updateChartSettings({ confirmOrders: e.target.checked })}
                    className="accent-accent"
                  />
                  Ask before placing an order
                </label>
                <p className="-mt-2 ml-6 text-[11px] text-muted">
                  Applies to every order placed from the chart. Moving a stop-loss or take-profit line on a live position always asks.
                </p>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showPositionLines}
                    onChange={(e) =>
                      updateChartSettings({ showPositionLines: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Show Open Positions &amp; SL/TP Lines
                </label>

                {/* Running-Trade Line Style, Opacity & Color Settings */}
                <div
                  className={`ml-5 pl-3 border-l border-line space-y-2.5 transition-opacity ${
                    chartSettings.showPositionLines ? 'opacity-100' : 'opacity-45 pointer-events-none'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-muted">Line Type &amp; Width</span>
                    <div className="flex items-center gap-1.5">
                      <div className="flex items-center rounded bg-panel border border-line p-0.5">
                        {(['solid', 'dashed', 'dotted'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateChartSettings({ positionLineStyle: st })}
                            className={`px-2 py-0.5 rounded text-[10.5px] capitalize transition-colors ${
                              (chartSettings.positionLineStyle || 'solid') === st
                                ? 'bg-accent text-white font-semibold'
                                : 'text-muted hover:text-fg'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                      <select
                        value={chartSettings.positionLineWidth || 1}
                        onChange={(e) =>
                          updateChartSettings({ positionLineWidth: Number(e.target.value) })
                        }
                        title="Running-trade line width"
                        className="px-1.5 py-0.5 rounded bg-panel border border-line text-[11px] font-mono-num text-fg outline-none"
                      >
                        <option value={1}>1px</option>
                        <option value={2}>2px</option>
                        <option value={3}>3px</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11.5px] text-muted">Line Opacity</span>
                    <div className="flex items-center gap-2 flex-1 max-w-[200px]">
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={5}
                        value={Math.round((chartSettings.positionLineOpacity ?? 1) * 100)}
                        onChange={(e) =>
                          updateChartSettings({
                            positionLineOpacity: Number(e.target.value) / 100,
                          })
                        }
                        className="flex-1 accent-accent cursor-pointer"
                      />
                      <span className="w-9 text-right text-[11px] font-mono-num text-fg">
                        {Math.round((chartSettings.positionLineOpacity ?? 1) * 100)}%
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-muted">Entry Color Mode</span>
                    <div className="flex items-center rounded bg-panel border border-line p-0.5">
                      <button
                        type="button"
                        onClick={() => updateChartSettings({ positionColorMode: 'pnl' })}
                        className={`px-2 py-0.5 rounded text-[10.5px] transition-colors ${
                          (chartSettings.positionColorMode || 'pnl') === 'pnl'
                            ? 'bg-accent text-white font-semibold'
                            : 'text-muted hover:text-fg'
                        }`}
                      >
                        Auto P&amp;L
                      </button>
                      <button
                        type="button"
                        onClick={() => updateChartSettings({ positionColorMode: 'custom' })}
                        className={`px-2 py-0.5 rounded text-[10.5px] transition-colors ${
                          chartSettings.positionColorMode === 'custom'
                            ? 'bg-accent text-white font-semibold'
                            : 'text-muted hover:text-fg'
                        }`}
                      >
                        Single Color
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {(chartSettings.positionColorMode || 'pnl') === 'pnl' ? (
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-[11px] text-muted">
                          Profit
                          <input
                            type="color"
                            value={chartSettings.positionProfitColor || COLORS.up}
                            onChange={(e) =>
                              updateChartSettings({ positionProfitColor: e.target.value })
                            }
                            className="w-6 h-5 rounded border border-line bg-transparent cursor-pointer"
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-[11px] text-muted">
                          Loss
                          <input
                            type="color"
                            value={chartSettings.positionLossColor || COLORS.down}
                            onChange={(e) =>
                              updateChartSettings({ positionLossColor: e.target.value })
                            }
                            className="w-6 h-5 rounded border border-line bg-transparent cursor-pointer"
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="flex items-center gap-1.5 text-[11px] text-muted">
                        Position Line
                        <input
                          type="color"
                          value={chartSettings.positionCustomColor || COLORS.accent}
                          onChange={(e) =>
                            updateChartSettings({ positionCustomColor: e.target.value })
                          }
                          className="w-6 h-5 rounded border border-line bg-transparent cursor-pointer"
                        />
                      </label>
                    )}

                    <div className="flex items-center gap-2.5">
                      <label className="flex items-center gap-1 text-[11px] text-muted">
                        Pending
                        <input
                          type="color"
                          value={chartSettings.pendingOrderLineColor || COLORS.accent}
                          onChange={(e) =>
                            updateChartSettings({ pendingOrderLineColor: e.target.value })
                          }
                          className="w-5 h-5 rounded border border-line bg-transparent cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center gap-1 text-[11px] text-muted">
                        SL
                        <input
                          type="color"
                          value={chartSettings.slLineColor || COLORS.down}
                          onChange={(e) =>
                            updateChartSettings({ slLineColor: e.target.value })
                          }
                          className="w-5 h-5 rounded border border-line bg-transparent cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center gap-1 text-[11px] text-muted">
                        TP
                        <input
                          type="color"
                          value={chartSettings.tpLineColor || COLORS.up}
                          onChange={(e) =>
                            updateChartSettings({ tpLineColor: e.target.value })
                          }
                          className="w-5 h-5 rounded border border-line bg-transparent cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Live Preview */}
                  <div className="px-2.5 py-2 rounded bg-panel border border-line flex items-center gap-2">
                    <span className="text-[10px] text-muted shrink-0">Preview</span>
                    <div
                      className="flex-1"
                      style={{
                        borderTop: `${chartSettings.positionLineWidth || 1}px ${
                          chartSettings.positionLineStyle || 'solid'
                        } ${
                          chartSettings.positionColorMode === 'custom'
                            ? chartSettings.positionCustomColor || COLORS.accent
                            : chartSettings.positionProfitColor || COLORS.up
                        }`,
                        opacity: chartSettings.positionLineOpacity ?? 1,
                      }}
                    />
                    <span
                      className="px-1.5 py-0.5 rounded text-[9.5px] font-mono-num font-bold text-strong"
                      style={{
                        backgroundColor:
                          chartSettings.positionColorMode === 'custom'
                            ? chartSettings.positionCustomColor || COLORS.accent
                            : chartSettings.positionProfitColor || COLORS.up,
                      }}
                    >
                      BUY 0.10 | +$24.50
                    </span>
                  </div>
                </div>
              </>
            )}

            {tab === 'alerts' && (
              <>
                <div className="text-[11px] uppercase tracking-wider text-muted">
                  Price Alerts
                </div>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.alertSoundEnabled}
                    onChange={(e) =>
                      updateChartSettings({ alertSoundEnabled: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Play a sound when an alert triggers
                </label>

                <div
                  className={`ml-5 pl-3 border-l border-line space-y-2.5 transition-opacity ${
                    chartSettings.alertSoundEnabled ? 'opacity-100' : 'opacity-45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="alert-volume" className="text-[12.5px] text-fg">
                      Volume
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="alert-volume"
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        disabled={!chartSettings.alertSoundEnabled}
                        value={chartSettings.alertVolume}
                        onChange={(e) => updateChartSettings({ alertVolume: Number(e.target.value) })}
                        className="w-40 accent-accent"
                      />
                      <span className="w-9 text-right text-[11px] font-mono-num text-muted">
                        {chartSettings.alertVolume}%
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!chartSettings.alertSoundEnabled}
                    onClick={() => playAlertSound(chartSettings.alertVolume)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-line hover:bg-line text-fg text-[12px] transition-colors"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Test sound</span>
                  </button>
                </div>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.alertToastEnabled}
                    onChange={(e) =>
                      updateChartSettings({ alertToastEnabled: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Show a message on screen when an alert triggers
                </label>

                <p className="text-[11px] text-muted">
                  Each alert can also be muted on its own from the alert list.
                </p>
              </>
            )}

            {tab === 'events' && (
              <>
                <div className="text-[11px] uppercase tracking-wider text-muted">
                  Economic Events &amp; Pair-Correlated News
                </div>

                <label className="flex items-center gap-2 text-[12.5px] text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chartSettings.showChartNews !== false}
                    onChange={(e) =>
                      updateChartSettings({ showChartNews: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  Show Economic Events on Chart Bottom
                </label>

                <div
                  className={`space-y-3.5 transition-opacity ${
                    chartSettings.showChartNews !== false
                      ? 'opacity-100'
                      : 'opacity-45 pointer-events-none'
                  }`}
                >
                  {/* Impact Importance Multi-Select */}
                  <div className="space-y-1.5">
                    <span className="text-[11.5px] text-muted">Impact / Importance Filter</span>
                    <div className="flex items-center gap-2">
                      {(
                        [
                          { id: 'high', label: 'High', color: COLORS.down },
                          { id: 'medium', label: 'Medium', color: COLORS.warn },
                          { id: 'low', label: 'Low', color: COLORS.yellow },
                        ] as Array<{ id: NewsImpactLevel; label: string; color: string }>
                      ).map((imp) => {
                        const activeList = chartSettings.newsImpacts || ['high', 'medium'];
                        const checked = activeList.includes(imp.id);
                        return (
                          <button
                            key={imp.id}
                            type="button"
                            onClick={() => {
                              const next = checked
                                ? activeList.filter((i) => i !== imp.id)
                                : [...activeList, imp.id];
                              if (next.length > 0) {
                                updateChartSettings({ newsImpacts: next });
                              }
                            }}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11.5px] font-medium transition-colors cursor-pointer ${
                              checked
                                ? 'bg-panel border-accent text-strong'
                                : 'bg-panel/40 border-line text-muted'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: imp.color }}
                            />
                            <span>{imp.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Correlation Scope */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11.5px] text-muted">Correlation Scope</span>
                      {chartNewsLabel && (
                        <span className="text-[10.5px] font-mono-num text-accent">
                          Active: {symbol} → {chartNewsLabel}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'correlated', label: 'Active Pair' },
                          { id: 'all', label: 'All Majors' },
                          { id: 'custom', label: 'Custom' },
                        ] as const
                      ).map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => updateChartSettings({ newsScope: sc.id })}
                          className={`py-1.5 rounded border text-[11.5px] font-medium transition-colors cursor-pointer ${
                            (chartSettings.newsScope || 'correlated') === sc.id
                              ? 'bg-accent border-accent text-white'
                              : 'bg-panel border-line text-fg hover:border-accent/60'
                          }`}
                        >
                          {sc.label}
                        </button>
                      ))}
                    </div>

                    {chartSettings.newsScope === 'custom' && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {NEWS_CURRENCIES.map((code) => {
                          const list = chartSettings.newsCustomCurrencies || ['USD', 'EUR', 'GBP', 'JPY'];
                          const active = list.includes(code);
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => {
                                const next = active
                                  ? list.filter((c) => c !== code)
                                  : [...list, code];
                                if (next.length > 0) {
                                  updateChartSettings({ newsCustomCurrencies: next });
                                }
                              }}
                              className={`px-2 py-0.5 rounded border text-[11px] font-mono-num font-semibold cursor-pointer ${
                                active
                                  ? 'bg-accent/20 border-accent text-accent'
                                  : 'bg-panel border-line text-muted'
                              }`}
                            >
                              {code}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Event Types */}
                  <div className="space-y-1.5">
                    <span className="text-[11.5px] text-muted">Event Types</span>
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-2 text-[12px] text-fg cursor-pointer">
                        <input
                          type="checkbox"
                          checked={chartSettings.newsShowCalendar !== false}
                          onChange={(e) =>
                            updateChartSettings({ newsShowCalendar: e.target.checked })
                          }
                          className="accent-accent"
                        />
                        Economic Calendar (Actual / Forecast / Previous)
                      </label>
                      <label className="flex items-center gap-2 text-[12px] text-fg cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(chartSettings.newsShowHeadlines)}
                          onChange={(e) =>
                            updateChartSettings({ newsShowHeadlines: e.target.checked })
                          }
                          className="accent-accent"
                        />
                        Correlated Market News Headlines
                      </label>
                    </div>
                  </div>

                  {/* Time Range Mode */}
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] text-fg">Time Range Display</span>
                    <div className="flex items-center rounded bg-panel border border-line p-0.5">
                      {(
                        [
                          { id: 'all', label: 'Historical + Upcoming' },
                          { id: 'upcoming', label: 'Upcoming Only' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateChartSettings({ newsTimeMode: m.id })}
                          className={`px-2 py-0.5 rounded text-[10.5px] cursor-pointer ${
                            (chartSettings.newsTimeMode || 'all') === m.id
                              ? 'bg-accent text-white font-semibold'
                              : 'text-muted hover:text-fg'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-[12px] text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chartSettings.newsShowGuidelineOnHover !== false}
                      onChange={(e) =>
                        updateChartSettings({ newsShowGuidelineOnHover: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    Show vertical candle guideline on hover/click
                  </label>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-line flex items-center justify-between bg-panel/40">
          <button
            onClick={resetChartSettings}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-line hover:bg-line text-fg text-[12px] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Defaults</span>
          </button>
          <button
            onClick={() => setChartSettingsModalOpen(false)}
            className="px-4 py-1.5 rounded bg-accent hover:bg-accent-hover text-white text-[12px] font-medium transition-colors"
          >
            OK
          </button>
        </div>
      </div>
    </Dialog>
  );
};
