import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  TrendingUp,
  Rewind,
  PanelRight,
  ChevronDown,
  Wifi,
  WifiOff,
  CandlestickChart,
  EyeOff,
  Monitor,
  LayoutGrid,
  Undo2,
  Redo2,
  BellPlus,
  Star,
  Plus,
  BookOpen,
  Maximize,
  Minimize,
  Camera,
  Trash2,
  Info,
} from './icons';
import { api } from '../services/api';
import { useChartStore } from '../store/useChartStore';
import { CHART_TYPES } from '../utils/chartTypes';
import { feedLabel } from '../utils/feedStatus';
import { shortcutHint } from '../utils/shortcuts';
import { LAYOUTS, paneIdsFor } from '../utils/layouts';
import { ChartType, getTimeframeSeconds, LayoutMode, parseInterval } from '../types/chart';
import { ThemeSwitcher } from './ThemeSwitcher';
import { HEADER_BUTTON, HEADER_ICON } from './ui/header';
import { Save as SaveIcon, Search as SearchIcon, Settings as GearIcon } from './icons';
import { SnapshotMenuDropdown } from './SnapshotMenuDropdown';

export const TopToolbar: React.FC = () => {
  const {
    symbol,
    symbolInfo,
    timeframe,
    setTimeframe,
    pinnedTimeframes,
    customTimeframes,
    togglePinnedTimeframe,
    addCustomTimeframe,
    removeCustomTimeframe,
    chartType,
    setChartType,
    layoutMode,
    setLayoutMode,
    activePaneId,
    setActivePaneId,
    secondaryPanes,
    syncSymbolAcrossPanes,
    toggleSyncSymbolAcrossPanes,
    paneSync,
    togglePaneSync,
    openCompareSearch,
    setSymbolModalOpen,
    setIndicatorsModalOpen,
    openAnalyticsHub,
    setAccountModalOpen,
    setRightSidebarTab,
    replay,
    enterReplayMode,
    watchlistVisible,
    toggleWatchlist,
    isChartFullscreen,
    toggleChartFullscreen,
    mt5Status,
    wsConnected,
    account,
    mt5WindowHidden,
    setMt5WindowHidden,
    undoStack,
    redoStack,
    undoDrawing,
    redoDrawing,
    showToast,
  } = useChartStore();

  const [chartTypeMenuOpen, setChartTypeMenuOpen] = useState(false);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [tfMenuOpen, setTfMenuOpen] = useState(false);
  const [snapshotMenuOpen, setSnapshotMenuOpen] = useState(false);
  const [customVal, setCustomVal] = useState('45');
  const [customUnit, setCustomUnit] = useState<'m' | 'h' | 'D' | 'W'>('m');
  const [togglingWindow, setTogglingWindow] = useState(false);
  const [enablingAlgo, setEnablingAlgo] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const tfMenuRef = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setChartTypeMenuOpen(false);
      }
      if (layoutRef.current && !layoutRef.current.contains(e.target as Node)) {
        setLayoutMenuOpen(false);
      }
      if (tfMenuRef.current && !tfMenuRef.current.contains(e.target as Node)) {
        setTfMenuOpen(false);
      }
      if (snapshotRef.current && !snapshotRef.current.contains(e.target as Node)) {
        setSnapshotMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleAddCustomTf = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInterval(`${customVal}${customUnit}`);
    if (!parsed) {
      showToast('error', `Invalid custom timeframe: ${customVal}${customUnit}`);
      return;
    }
    addCustomTimeframe(parsed.tf);
    showToast('success', `Added & switched to ${parsed.humanLabel}`);
    setTfMenuOpen(false);
  };

  const BUILTIN_MINUTE_TFS = ['1m', '2m', '3m', '5m', '10m', '15m', '30m', '45m'];
  const BUILTIN_HOUR_TFS = ['1h', '2h', '3h', '4h', '6h', '8h', '12h'];
  const BUILTIN_DAY_WEEK_TFS = ['1D', '2D', '3D', '1W', '1M'];
  const builtinTfSet = new Set([
    ...BUILTIN_MINUTE_TFS,
    ...BUILTIN_HOUR_TFS,
    ...BUILTIN_DAY_WEEK_TFS,
  ]);

  const minuteOptions = Array.from(
    new Set([
      ...BUILTIN_MINUTE_TFS,
      ...customTimeframes.filter((t) => t.endsWith('m')),
    ])
  ).sort((a, b) => getTimeframeSeconds(a) - getTimeframeSeconds(b));
  const hourOptions = Array.from(
    new Set([
      ...BUILTIN_HOUR_TFS,
      ...customTimeframes.filter((t) => t.endsWith('h')),
    ])
  ).sort((a, b) => getTimeframeSeconds(a) - getTimeframeSeconds(b));
  const dayWeekOptions = Array.from(
    new Set([
      ...BUILTIN_DAY_WEEK_TFS,
      ...customTimeframes.filter((t) => t.endsWith('D') || t.endsWith('W') || t.endsWith('M')),
    ])
  ).sort((a, b) => getTimeframeSeconds(a) - getTimeframeSeconds(b));

  const algoOn = account?.trade_allowed ?? mt5Status?.algo_trading_enabled ?? false;

  const handleEnableAlgo = async () => {
    if (enablingAlgo) return;
    if (
      !algoOn &&
      !window.confirm(
        'Switch Algo Trading on in MetaTrader 5?\n\n' +
          'Every Expert Advisor attached in the terminal will be able to trade on this account too.'
      )
    ) {
      return;
    }
    setEnablingAlgo(true);
    try {
      const res = await api.enableAlgoTrading();
      showToast(res.algo_trading_enabled ? 'success' : 'error', res.message);
      useChartStore.getState().refreshTradeState();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to enable Algo Trading');
    } finally {
      setEnablingAlgo(false);
    }
  };

  const handleToggleMt5Window = async () => {
    if (togglingWindow) return;
    setTogglingWindow(true);
    try {
      const nextHidden = !mt5WindowHidden;
      const res = await api.setMt5WindowHidden(nextHidden);
      setMt5WindowHidden(res.hidden);
      showToast('info', res.message);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to toggle MT5 window');
    } finally {
      setTogglingWindow(false);
    }
  };

  const activeSymbol =
    layoutMode !== '1' && activePaneId !== 'pane-1'
      ? secondaryPanes[activePaneId]?.symbol || symbol
      : symbol;
  const activeTimeframe =
    layoutMode !== '1' && activePaneId !== 'pane-1'
      ? secondaryPanes[activePaneId]?.timeframe || timeframe
      : timeframe;

  return (
    <header className="h-[38px] bg-surface border-b border-line rounded-b-md flex items-center justify-between px-2 shrink-0 z-30">
      {/* Left group */}
      <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
        {/* Symbol Search Trigger */}
        <button
          onClick={() => setSymbolModalOpen(true)}
          title="Search symbol"
          className="flex items-center gap-1.5 px-2 h-[28px] rounded hover:bg-line text-fg font-semibold tracking-wide transition-colors shrink-0"
        >
          <Search className="w-3.5 h-3.5 text-muted" />
          <span className="text-[13px]">{activeSymbol}</span>
          {layoutMode !== '1' && (
            <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-accent text-white font-mono-num font-bold">
              Pane {activePaneId.replace('pane-', '')} · {activeTimeframe}
            </span>
          )}
          <span className="text-[10px] px-1 py-0.5 rounded bg-panel text-muted font-normal hidden xl:inline">
            {symbolInfo.category}
          </span>
        </button>

        {/* Quick Pane Selector Pills in Multi-Chart Mode (Alt+1..4) */}
        {layoutMode !== '1' && paneIdsFor(layoutMode).length <= 4 && (
          <div className="flex items-center gap-0.5 ml-1 px-1 py-0.5 rounded bg-panel border border-line shrink-0">
            {paneIdsFor(layoutMode).map((pid, idx) => {
              const pSym = pid === 'pane-1' ? symbol : secondaryPanes[pid]?.symbol || 'EURUSD';
              const pTf = pid === 'pane-1' ? timeframe : secondaryPanes[pid]?.timeframe || '1h';
              const active = activePaneId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => setActivePaneId(pid)}
                  title={`Focus Pane #${idx + 1} (${pSym} · ${pTf}) — Shortcut: Alt+${idx + 1}`}
                  className={`px-1.5 h-[22px] rounded text-[10px] font-mono-num font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-accent text-white'
                      : 'text-muted hover:text-fg hover:bg-line'
                  }`}
                >
                  P{idx + 1}
                </button>
              );
            })}
          </div>
        )}

        <div className="w-[1px] h-5 bg-line mx-1 shrink-0" />

        {/* Pinned Timeframes + Active Custom TF + Timeframe Manager Dropdown */}
        <div className="flex items-center gap-0.5 shrink-0" ref={tfMenuRef}>
          {pinnedTimeframes.map((tf) => {
            const active = activeTimeframe === tf;
            return (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-1.5 h-[28px] rounded text-[12px] font-medium transition-colors ${
                  active
                    ? 'text-accent bg-accent/15'
                    : 'text-fg hover:bg-line'
                }`}
              >
                {tf}
              </button>
            );
          })}

          {!pinnedTimeframes.includes(activeTimeframe) && (
            <button
              onClick={() => setTfMenuOpen((v) => !v)}
              className="px-1.5 h-[28px] rounded text-[12px] font-semibold text-accent bg-accent/15"
              title="Active Custom Timeframe"
            >
              {activeTimeframe}
            </button>
          )}

          <div className="relative">
            <button
              onClick={() => setTfMenuOpen((v) => !v)}
              title="All Timeframes & Add Custom Interval"
              className="p-1 h-[28px] rounded hover:bg-line text-muted hover:text-fg flex items-center"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {tfMenuOpen && (
              <div className="fixed mt-1 w-60 bg-surface border border-line rounded shadow-tv py-1.5 z-50 max-h-[75vh] overflow-y-auto">
                {[
                  { title: 'Minutes', items: minuteOptions },
                  { title: 'Hours', items: hourOptions },
                  { title: 'Days / Weeks / Months', items: dayWeekOptions },
                ].map((grp) => (
                  <div key={grp.title} className="mb-1">
                    <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-muted">
                      {grp.title}
                    </div>
                    {grp.items.map((tf) => {
                      const isPinned = pinnedTimeframes.includes(tf);
                      const isActive = timeframe === tf;
                      const isCustom = !builtinTfSet.has(tf);
                      return (
                        <div
                          key={tf}
                          onClick={() => {
                            setTimeframe(tf);
                            setTfMenuOpen(false);
                          }}
                          className={`px-3 py-1 text-[12px] flex items-center justify-between cursor-pointer hover:bg-line ${
                            isActive ? 'text-accent bg-accent/10 font-semibold' : 'text-fg'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num">{tf}</span>
                            {isCustom && (
                              <span className="text-[9px] px-1 py-0.2 rounded bg-accent/15 text-muted">
                                custom
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            {isCustom && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeCustomTimeframe(tf);
                                  showToast('info', `Removed custom timeframe ${tf}`);
                                }}
                                title={`Delete custom timeframe ${tf}`}
                                className="p-0.5 rounded text-muted hover:text-down hover:bg-panel"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                togglePinnedTimeframe(tf);
                              }}
                              title={isPinned ? 'Unpin from Top Bar' : 'Pin to Top Bar'}
                              className="p-0.5 rounded hover:bg-panel"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isPinned ? 'text-warn' : 'text-muted'
                                }`}
                                fill={isPinned ? 'rgb(var(--c-warn))' : 'none'}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}

                {/* + Add Custom Interval Builder */}
                <form
                  onSubmit={handleAddCustomTf}
                  className="mt-1 pt-2 px-2.5 pb-1 border-t border-line space-y-1.5"
                >
                  <div className="text-[10px] uppercase tracking-wider text-muted">
                    + Add Custom Interval
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={customVal}
                      onChange={(e) => setCustomVal(e.target.value)}
                      className="no-spinner w-14 px-1.5 py-1 rounded bg-panel border border-line font-mono-num text-[12px] text-strong text-center outline-none focus:border-accent"
                    />
                    <select
                      value={customUnit}
                      onChange={(e) => setCustomUnit(e.target.value as 'm' | 'h' | 'D' | 'W')}
                      className="flex-1 px-1.5 py-1 rounded bg-panel border border-line text-[11.5px] text-fg outline-none"
                    >
                      <option value="m">Minutes</option>
                      <option value="h">Hours</option>
                      <option value="D">Days</option>
                      <option value="W">Weeks</option>
                    </select>
                    <button
                      type="submit"
                      className="px-2 py-1 rounded bg-accent hover:bg-accent-hover text-white text-[11px] font-semibold flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      Add
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>

        <div className="w-[1px] h-5 bg-line mx-1 shrink-0" />

        {/* Chart style: 18 ways to show the price */}
        <div className="relative shrink-0" ref={menuRef}>
          <button
            onClick={() => setChartTypeMenuOpen((v) => !v)}
            title="Chart Style"
            className="flex items-center gap-1 px-2 h-[28px] rounded hover:bg-line text-fg transition-colors"
          >
            <CandlestickChart className="w-4 h-4" />
            <ChevronDown className="w-3 h-3 text-muted" />
          </button>
          {chartTypeMenuOpen && (
            <div className="fixed mt-1 w-52 max-h-[calc(100vh-60px)] overflow-y-auto bg-surface border border-line rounded shadow-tv py-1 z-50">
              {CHART_TYPES.map((ct, i) => (
                <React.Fragment key={ct.value}>
                {(i === 0 || CHART_TYPES[i - 1].group !== ct.group) && (
                  <div className="px-3 pt-1.5 pb-0.5 text-[10px] uppercase tracking-wider text-muted">{ct.group}</div>
                )}
                <button
                  onClick={() => {
                    setChartType(ct.value);
                    setChartTypeMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-[12px] flex items-center justify-between hover:bg-line ${
                    chartType === ct.value ? 'text-accent font-medium' : 'text-fg'
                  }`}
                >
                  <span>{ct.label}</span>
                  {chartType === ct.value && (
                    <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                  )}
                </button>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>

        <div className="w-[1px] h-5 bg-line mx-1 shrink-0" />

        {/* Indicators Button */}
        <button
          onClick={() => setIndicatorsModalOpen(true)}
          className="flex items-center gap-1 px-2 h-[28px] rounded hover:bg-line text-fg text-[12px] font-medium transition-colors shrink-0"
        >
          <TrendingUp className="w-3.5 h-3.5 text-muted" />
          <span className="hidden md:inline">Indicators</span>
        </button>

        {/* Compare: lay another symbol over this pane's chart */}
        <button
          onClick={() => openCompareSearch(activePaneId)}
          title="Compare or add symbol"
          className="flex items-center gap-1 px-2 h-[28px] rounded hover:bg-line text-fg text-[12px] font-medium transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5 text-muted" />
          <span className="hidden lg:inline">Compare</span>
        </button>

        {/* Price Alert Quick Button */}
        <button
          onClick={() => setRightSidebarTab('alerts')}
          title="Price Alerts"
          className="flex items-center gap-1 px-2 h-[28px] rounded hover:bg-line text-fg text-[12px] font-medium transition-colors shrink-0"
        >
          <BellPlus className="w-3.5 h-3.5 text-warn" />
          <span className="hidden lg:inline">Alert</span>
        </button>

        {/* Journal & Myfxbook Report Hub */}
        <button
          onClick={() => openAnalyticsHub('report')}
          title="Myfxbook Performance Report, Trade Journal & Monthly Calendar"
          className="flex items-center gap-1 px-2 h-[28px] rounded hover:bg-line text-fg text-[12px] font-medium transition-colors shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5 text-up" />
          <span className="hidden lg:inline">Journal</span>
        </button>

        {/* Bar Replay Toggle */}
        <button
          onClick={enterReplayMode}
          className={`flex items-center gap-1 px-2 h-[28px] rounded text-[12px] font-medium transition-colors shrink-0 ${
            replay.isActive
              ? 'bg-accent text-white'
              : 'text-fg hover:bg-line'
          }`}
          title="Bar Replay Mode"
        >
          <Rewind className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Replay</span>
        </button>

        <div className="w-[1px] h-5 bg-line mx-1 shrink-0" />

        {/* Undo / Redo Drawings */}
        <button
          onClick={undoDrawing}
          disabled={undoStack.length === 0}
          title={`Undo Drawing${shortcutHint('edit.undo')}`}
          className="p-1.5 rounded text-fg hover:bg-line disabled:opacity-30 transition-colors shrink-0"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={redoDrawing}
          disabled={redoStack.length === 0}
          title={`Redo Drawing${shortcutHint('edit.redo')}`}
          className="p-1.5 rounded text-fg hover:bg-line disabled:opacity-30 transition-colors shrink-0"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right group: Layout, Settings, Headless MT5, Algo, Status, Sidebar */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Multi-Chart Layout Picker */}
        <div className="relative" ref={layoutRef}>
          <button
            onClick={() => setLayoutMenuOpen((v) => !v)}
            title="Multi-Chart Layout"
            className={`flex items-center gap-1 px-1.5 h-[26px] rounded transition-colors ${
              layoutMode !== '1'
                ? 'text-accent bg-accent/15'
                : 'text-fg hover:bg-line'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="text-[11px] font-mono-num uppercase">{layoutMode}</span>
          </button>
          {layoutMenuOpen && (
            <div className="absolute right-0 top-[32px] w-56 bg-surface border border-line rounded shadow-tv py-1 z-50">
              <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-muted border-b border-line">
                Split Screen Layout
              </div>
              <div className="grid grid-cols-4 gap-1 p-2">
                {LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    title={l.label}
                    aria-label={l.label}
                    aria-pressed={layoutMode === l.id}
                    onClick={() => {
                      setLayoutMode(l.id);
                      setLayoutMenuOpen(false);
                    }}
                    className={`h-9 rounded border p-1 ${
                      layoutMode === l.id ? 'border-accent bg-accent/15' : 'border-line hover:bg-line'
                    }`}
                  >
                    <span
                      className="grid w-full h-full gap-[1px]"
                      style={{
                        gridTemplateColumns: `repeat(${l.cols}, 1fr)`,
                        gridTemplateRows: `repeat(${l.rows}, 1fr)`,
                      }}
                    >
                      {Array.from({ length: l.cols * l.rows }, (_, i) => (
                        <span key={i} className={layoutMode === l.id ? 'bg-accent/70' : 'bg-muted/60'} />
                      ))}
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-1 pt-1 border-t border-line px-3 py-1.5 flex flex-col gap-1.5">
                <div className="text-[10px] uppercase tracking-wider text-muted">Sync in layout</div>
                {(
                  [
                    ['Symbol', syncSymbolAcrossPanes, toggleSyncSymbolAcrossPanes],
                    ['Interval', paneSync.interval, () => togglePaneSync('interval')],
                    ['Crosshair', paneSync.crosshair, () => togglePaneSync('crosshair')],
                    ['Time', paneSync.time, () => togglePaneSync('time')],
                  ] as Array<[string, boolean, () => void]>
                ).map(([label, on, toggle]) => (
                  <label
                    key={label}
                    className="flex items-center justify-between gap-2 text-[11px] text-fg cursor-pointer select-none"
                  >
                    <span>{label}</span>
                    <input type="checkbox" checked={on} onChange={toggle} className="accent-accent cursor-pointer" />
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Headless MT5 Window Cloak Toggle */}
        <button
          onClick={handleToggleMt5Window}
          disabled={togglingWindow}
          title={
            mt5WindowHidden
              ? 'MT5 terminal is hidden in background. Click to show MT5 window.'
              : 'Click to hide MT5 terminal window (Headless Mode).'
          }
          className={`flex items-center gap-1 px-2 h-[24px] rounded text-[11px] font-medium border transition-colors ${
            mt5WindowHidden
              ? 'bg-accent/15 border-accent/50 text-accent'
              : 'bg-panel border-line text-fg hover:bg-line'
          }`}
        >
          {mt5WindowHidden ? (
            <EyeOff className="w-3 h-3" />
          ) : (
            <Monitor className="w-3 h-3 text-muted" />
          )}
          <span className="hidden xl:inline">{mt5WindowHidden ? 'MT5 Hidden' : 'Hide MT5'}</span>
        </button>

        {/* Algo Trading Status Badge */}
        <button
          onClick={handleEnableAlgo}
          disabled={enablingAlgo}
          title={
            mt5Status?.mode === 'sim'
              ? 'Simulation: orders stay inside this app'
              : algoOn
              ? 'Algo Trading is on in MetaTrader 5 (for this app and every other EA)'
              : 'Algo Trading is off. Click to switch it on'
          }
          className={`flex items-center gap-1 px-2 h-[24px] rounded border text-[10.5px] font-semibold transition-colors ${
            algoOn
              ? 'bg-up/15 border-up/40 text-up'
              : 'bg-warn/15 border-warn/40 text-warn hover:bg-warn/25'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${algoOn ? 'bg-up' : 'bg-warn'}`} />
          <span>{algoOn ? 'ALGO ON' : 'ALGO OFF'}</span>
        </button>

        {/* MT5 Connection Pill (clickable -> Account Login & Switcher Modal) */}
        <button
          onClick={() => setAccountModalOpen(true)}
          className="flex items-center gap-1 px-2 h-[24px] rounded bg-panel border border-line hover:border-accent text-[11px] transition-colors"
          title={
            mt5Status
              ? `${mt5Status.terminal_company} | ${mt5Status.server} (Click to Switch/Login MT5 Account)`
              : 'Click to Login / Switch MT5 Account'
          }
        >
          {wsConnected ? (
            <Wifi className="w-3 h-3 text-up" />
          ) : (
            <WifiOff className="w-3 h-3 text-down" />
          )}
          <span className={mt5Status?.connected ? 'text-up' : 'text-warn'}>
            {feedLabel(mt5Status)}
          </span>
        </button>

        {/* The icons sit side by side, each with a click area of its own */}
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => useChartStore.getState().setQuickSearchOpen(true)}
            title={`Quick search${shortcutHint('search.quick')}`}
            aria-label="Quick search"
            className={`${HEADER_BUTTON} text-fg hover:bg-line hover:text-strong`}
          >
            <SearchIcon size={HEADER_ICON} />
          </button>
          <button
            type="button"
            onClick={() => useChartStore.getState().setShortcutsOpen(true)}
            title={`Keyboard shortcuts${shortcutHint('help.shortcuts')}`}
            aria-label="Keyboard shortcuts"
            className={`${HEADER_BUTTON} text-fg hover:bg-line hover:text-strong`}
          >
            <Info size={HEADER_ICON} />
          </button>
          <button
            type="button"
            onClick={() => useChartStore.getState().setLayoutsModal('layouts')}
            title="Layouts and templates"
            aria-label="Layouts and templates"
            className={`${HEADER_BUTTON} text-fg hover:bg-line hover:text-strong`}
          >
            <SaveIcon size={HEADER_ICON} />
          </button>
          <button
            type="button"
            onClick={() => useChartStore.getState().setChartSettingsModalOpen(true)}
            title="Settings"
            aria-label="Settings"
            className={`${HEADER_BUTTON} text-fg hover:bg-line hover:text-strong`}
          >
            <GearIcon size={HEADER_ICON} />
          </button>
          <ThemeSwitcher />
          {/* Fullscreen Mode Button [ ⛶ ] */}
          <button
            type="button"
            onClick={toggleChartFullscreen}
            title={`${isChartFullscreen ? 'Exit fullscreen' : 'Fullscreen mode'}${shortcutHint('view.fullscreen')}`}
            className={`${HEADER_BUTTON} ${
              isChartFullscreen
                ? 'text-accent bg-accent/15'
                : 'text-fg hover:bg-line hover:text-strong'
            }`}
          >
            {isChartFullscreen ? (
              <Minimize size={HEADER_ICON} />
            ) : (
              <Maximize size={HEADER_ICON} />
            )}
          </button>

          {/* Chart Snapshot Button [ 📷 ] + CHART SNAPSHOT Dropdown */}
          <div className="relative" ref={snapshotRef}>
            <button
              type="button"
              onClick={() => setSnapshotMenuOpen((v) => !v)}
              title="Take a snapshot"
              className={`${HEADER_BUTTON} ${
                snapshotMenuOpen
                  ? 'text-accent bg-accent/15'
                  : 'text-fg hover:bg-line hover:text-strong'
              }`}
            >
              <Camera size={HEADER_ICON} />
            </button>
            {snapshotMenuOpen && (
              <SnapshotMenuDropdown onClose={() => setSnapshotMenuOpen(false)} />
            )}
          </div>

          <button
            onClick={toggleWatchlist}
            title={watchlistVisible ? 'Hide Right Panel' : 'Show Right Panel'}
            className={`${HEADER_BUTTON} ${
              watchlistVisible
                ? 'text-accent bg-accent/15'
                : 'text-muted hover:bg-line hover:text-fg'
            }`}
          >
            <PanelRight size={HEADER_ICON} />
          </button>
        </div>
      </div>
    </header>
  );
};
