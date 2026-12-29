import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  Bell,
  Volume2,
  RotateCcw,
  Camera,
  Minimize,
} from './components/icons';
import { api } from './services/api';
import { installAudioUnlock, playAlertSound } from './services/sound';
import {
  copySnapshotImage,
  copySnapshotLink,
  downloadSnapshot,
} from './services/chartSnapshot';
import { useChartStore } from './store/useChartStore';
import { SnapshotMenuDropdown } from './components/SnapshotMenuDropdown';
import { TopToolbar } from './components/TopToolbar';
import { HEADER_BOX } from './components/ui/header';
import { WorkspaceTabsBar } from './components/WorkspaceTabsBar';
import { LeftDrawingBar } from './components/LeftDrawingBar';
import { MultiChartGrid } from './components/MultiChartGrid';
import { RightPanel } from './components/RightPanel';
import { BottomTradingDock } from './components/BottomTradingDock';
import { StrategyTesterPanel } from './components/StrategyTesterPanel';
import { BottomStatusBar } from './components/BottomStatusBar';
import { SymbolSearchModal } from './components/SymbolSearchModal';
import { QuickSearchModal } from './components/QuickSearchModal';
import { LayoutsModal } from './components/LayoutsModal';
import { IndicatorsModal } from './components/IndicatorsModal';
import { ChartSettingsModal } from './components/ChartSettingsModal';
import { AccountLoginModal } from './components/AccountLoginModal';
import { BacktestReportModal } from './components/BacktestReportModal';
import { TradingAnalyticsModal } from './components/TradingAnalyticsModal';
import { QuickIntervalModal } from './components/QuickIntervalModal';
import { DrawingSettingsModal } from './components/DrawingSettingsModal';
import { FloatingFavoritesBar } from './components/FloatingFavoritesBar';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { startAlertWatcher } from './services/alertWatcher';
import { paneIdsFor } from './utils/layouts';
import { matchShortcut } from './utils/shortcuts';
import { ShortcutsDialog } from './components/ShortcutsDialog';

export function App() {
  const {
    setMt5Status,
    setTradeState,
    setAlerts,
    symbol,
    toastMessage,
    clearToast,
    triggeredAlertNotice,
    dismissTriggeredAlert,
    rearmAlert,
    isChartFullscreen,
    toggleChartFullscreen,
    setChartFullscreen,
    chartSettings,
    strategyTesterOpen,
  } = useChartStore();

  const [fsSnapshotOpen, setFsSnapshotOpen] = useState(false);
  const fsSnapshotRef = useRef<HTMLDivElement>(null);

  // Sync CSS --ui-scale custom property for non-canvas UI chrome (keeping KLineCharts canvas 1:1)
  useEffect(() => {
    const scale =
      typeof chartSettings.uiScale === 'number' && Number.isFinite(chartSettings.uiScale)
        ? Math.max(0.75, Math.min(1.4, chartSettings.uiScale))
        : 1.0;
    document.documentElement.style.setProperty('--ui-scale', String(scale));
    const t = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 40);
    return () => window.clearTimeout(t);
  }, [chartSettings.uiScale]);

  // Sync chart fullscreen state with native browser Fullscreen API
  useEffect(() => {
    if (isChartFullscreen) {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      }
    } else {
      setFsSnapshotOpen(false);
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    }
    const timer = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isChartFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && useChartStore.getState().isChartFullscreen) {
        setChartFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [setChartFullscreen]);

  useEffect(() => {
    if (!fsSnapshotOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (fsSnapshotRef.current && !fsSnapshotRef.current.contains(e.target as Node)) {
        setFsSnapshotOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [fsSnapshotOpen]);

  // Unlock browser WebAudio on first user gesture & disable native browser right-click menu
  useEffect(() => {
    installAudioUnlock();
    const onGlobalContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('contextmenu', onGlobalContextMenu);
    return () => window.removeEventListener('contextmenu', onGlobalContextMenu);
  }, []);

  // Poll backend /api/mt5/status periodically & fetch initial trade state + alerts
  useEffect(() => {
    let cancelled = false;
    const fetchStatus = () => {
      api
        .getStatus()
        .then((status) => {
          if (!cancelled) setMt5Status(status);
        })
        .catch(() => {});
    };
    fetchStatus();
    api
      .getTradeState()
      .then((state) => {
        if (!cancelled) setTradeState(state);
      })
      .catch(() => {});
    api
      .getAlerts()
      .then((list) => {
        if (!cancelled) setAlerts(list);
      })
      .catch(() => {});

    const timer = window.setInterval(fetchStatus, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [setMt5Status, setTradeState, setAlerts]);

  // Alerts saved under another name of this instrument (XAUUSD, GOLD) are shown under this one.
  useEffect(() => {
    let cancelled = false;
    api
      .getAlerts(symbol)
      .then((mine) => {
        if (cancelled || mine.length === 0) return;
        const ids = new Set(mine.map((a) => a.id));
        setAlerts([...useChartStore.getState().alerts.filter((a) => !ids.has(a.id)), ...mine]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [symbol, setAlerts]);

  // Price alerts are checked for every symbol, not just the one on the chart
  useEffect(() => startAlertWatcher(), []);

  // Global shortcuts (the list lives in utils/shortcuts.ts; the chart panes handle the drawing and chart ones)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      // Undo and redo belong to the chart, so they wait while a dialog is open
      const modalOpen =
        !!document.querySelector('dialog[open]') ||
        !!useChartStore.getState().drawingSettingsOverlayId;

      const action = matchShortcut(e);
      if (action === 'search.quick') {
        e.preventDefault();
        const st = useChartStore.getState();
        st.setQuickSearchOpen(!st.quickSearchOpen);
        return;
      }
      if (isInput) return;

      // Alt+1 to Alt+9 focus a pane of a multi-chart layout
      const pane = /^Digit([1-9])$/.exec(e.code);
      if (pane && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const st = useChartStore.getState();
        const idx = Number(pane[1]);
        if (st.layoutMode !== '1' && idx <= paneIdsFor(st.layoutMode).length) {
          e.preventDefault();
          st.setActivePaneId(`pane-${idx}`);
        }
        return;
      }

      switch (action) {
        case 'snapshot.download':
          e.preventDefault();
          void downloadSnapshot();
          return;
        case 'snapshot.copy':
          e.preventDefault();
          void copySnapshotImage();
          return;
        case 'snapshot.link':
          e.preventDefault();
          void copySnapshotLink();
          return;
        case 'view.fullscreen':
          e.preventDefault();
          toggleChartFullscreen();
          return;
        case 'help.shortcuts':
          e.preventDefault();
          useChartStore.getState().setShortcutsOpen(true);
          return;
        case 'edit.undo':
          if (!modalOpen) {
            e.preventDefault();
            useChartStore.getState().undoDrawing();
          }
          return;
        case 'edit.redo':
          if (!modalOpen) {
            e.preventDefault();
            useChartStore.getState().redoDrawing();
          }
          return;
      }
      // `?` on keyboards where it is not Shift+Slash
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        useChartStore.getState().setShortcutsOpen(true);
        return;
      }
      if (e.key === 'Escape' && useChartStore.getState().isChartFullscreen) {
        e.preventDefault();
        setChartFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleChartFullscreen, setChartFullscreen]);

  return (
    <div
      className={`w-screen h-screen flex flex-col bg-canvas text-fg overflow-hidden relative ${
        isChartFullscreen ? '' : 'gap-1 p-1'
      }`}
    >
      {/* Header: workspace tabs and toolbar */}
      {!isChartFullscreen && (
        <div className={HEADER_BOX}>
          <WorkspaceTabsBar />
          <TopToolbar />
        </div>
      )}

      {/* Workspace: drawing toolbar, charts with the bars below, right panel and rail */}
      <div className="flex-1 flex min-h-0 overflow-hidden gap-1">
        {!isChartFullscreen && (
          <div className="ui-scaled flex shrink-0">
            <LeftDrawingBar />
          </div>
        )}

        {/* Charts are never zoomed, so canvas pointer positions stay 1:1 */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden gap-1">
          <div className="relative flex-1 flex min-h-0 min-w-0 rounded-md overflow-hidden bg-panel">
            <MultiChartGrid />
            {/* Draggable favorites toolbar: it floats inside the chart area, centred at the top */}
            {!isChartFullscreen && <FloatingFavoritesBar />}
          </div>
          {!isChartFullscreen && strategyTesterOpen && <StrategyTesterPanel />}
          {!isChartFullscreen && (
            <div className="ui-scaled shrink-0 rounded-md overflow-hidden">
              <BottomTradingDock />
            </div>
          )}
          {!isChartFullscreen && (
            <div className="ui-scaled shrink-0 rounded-md overflow-hidden">
              <BottomStatusBar />
            </div>
          )}
        </main>

        {!isChartFullscreen && (
          <div className="ui-scaled flex shrink-0">
            <RightPanel />
          </div>
        )}
      </div>

      {/* Floating Hover Pill in Fullscreen Mode (Snapshot + Exit Fullscreen) */}
      {isChartFullscreen && (
        <div
          ref={fsSnapshotRef}
          data-no-marquee="true"
          className="fixed top-2.5 right-3 z-[65] flex items-center gap-1.5 px-2 py-1 rounded-md bg-surface/85 hover:bg-surface border border-line-strong shadow-xl backdrop-blur-sm opacity-75 hover:opacity-100 transition-opacity"
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setFsSnapshotOpen((v) => !v)}
              title="Take a snapshot"
              className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11.5px] font-medium transition-colors cursor-pointer ${
                fsSnapshotOpen
                  ? 'bg-accent text-white'
                  : 'text-fg hover:bg-line'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Snapshot</span>
            </button>
            {fsSnapshotOpen && (
              <SnapshotMenuDropdown onClose={() => setFsSnapshotOpen(false)} />
            )}
          </div>
          <div className="w-[1px] h-4 bg-line" />
          <button
            type="button"
            onClick={() => setChartFullscreen(false)}
            title="Exit Fullscreen (Esc / Shift + F)"
            className="flex items-center gap-1.5 px-2 py-1 rounded text-[11.5px] font-medium text-fg hover:bg-line hover:text-strong transition-colors cursor-pointer"
          >
            <Minimize className="w-3.5 h-3.5" />
            <span>Exit Fullscreen</span>
          </button>
        </div>
      )}

      {/* Modals (scaled consistently with UI scale) */}
      <div className="ui-scaled">
        <SymbolSearchModal />
        <QuickSearchModal />
        <ConfirmDialog />
        <ShortcutsDialog />
        <LayoutsModal />
        <IndicatorsModal />
        <ChartSettingsModal />
        <AccountLoginModal />
        <BacktestReportModal />
        <TradingAnalyticsModal />
        <QuickIntervalModal />
        <DrawingSettingsModal />
      </div>

      {/* Persistent Alert Triggered Popup (stays until user clicks OK / Re-arm) */}
      {triggeredAlertNotice && (
        <div className="fixed top-14 right-5 z-[60] w-[320px] rounded-md bg-surface border-2 border-warn shadow-tv overflow-hidden text-[12px]">
          <div className="flex items-center justify-between px-3 py-2 bg-warn/15 border-b border-warn/40">
            <div className="flex items-center gap-2 text-warn font-bold">
              <Bell className="w-4 h-4 animate-bounce" />
              <span>Alert Triggered!</span>
            </div>
            <button
              onClick={dismissTriggeredAlert}
              className="p-0.5 rounded text-muted hover:text-fg hover:bg-line cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[14px] text-strong">
                {triggeredAlertNotice.alert.symbol}
              </span>
              <span className="font-mono-num text-[13px] font-bold text-warn">
                @ {triggeredAlertNotice.alert.price}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted">
              <span>Condition: {triggeredAlertNotice.alert.condition.replace('_', ' ')}</span>
              <span>
                {new Date(triggeredAlertNotice.triggeredAt).toLocaleTimeString()}
              </span>
            </div>
            {triggeredAlertNotice.alert.note && (
              <div className="px-2 py-1.5 rounded bg-panel border border-line text-fg text-[11.5px]">
                {triggeredAlertNotice.alert.note}
              </div>
            )}
            <div className="flex items-center gap-1.5 pt-1">
              <button
                onClick={() => playAlertSound()}
                title="Replay Alert Sound"
                className="px-2.5 h-7 rounded bg-panel hover:bg-line border border-line text-fg flex items-center gap-1 text-[11px] cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-warn" />
                <span>Sound</span>
              </button>
              <button
                onClick={() => rearmAlert(triggeredAlertNotice.alert.id)}
                className="flex-1 h-7 rounded bg-line hover:bg-line-strong text-fg flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Re-arm</span>
              </button>
              <button
                onClick={dismissTriggeredAlert}
                className="flex-1 h-7 rounded bg-warn hover:bg-warn-hover text-panel font-bold text-[11.5px] cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order & Alert Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-10 right-5 z-50 flex items-center gap-2.5 px-3.5 py-2.5 rounded-md border shadow-tv max-w-md text-[12px] ${
            toastMessage.type === 'success'
              ? 'bg-surface border-up text-fg'
              : toastMessage.type === 'error'
              ? 'bg-surface border-down text-fg'
              : 'bg-surface border-accent text-fg'
          }`}
        >
          {toastMessage.type === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-up shrink-0" />
          )}
          {toastMessage.type === 'error' && (
            <AlertCircle className="w-4 h-4 text-down shrink-0" />
          )}
          {toastMessage.type === 'info' && (
            <Info className="w-4 h-4 text-accent shrink-0" />
          )}
          <span className="leading-snug">{toastMessage.message}</span>
          <button
            onClick={clearToast}
            className="text-muted hover:text-fg ml-1 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
