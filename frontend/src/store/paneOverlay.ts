import type { PaneId } from '../types/chart';
import { defaultPaneConfig } from '../utils/layouts';
import type { useChartStore } from './useChartStore';

export type Full = ReturnType<typeof useChartStore.getState>;

/**
 * What every chart pane shows is the store's `symbol`, `candles`, `liveTick` and so on. Pane 1 owns
 * those root fields; every other pane keeps its own copy here and takes its symbol and interval from
 * `secondaryPanes`. A component under a pane reads the store through `usePaneScope()`, so the same
 * code serves all panes.
 */
export interface PaneData {
  candles: Full['candles'];
  hasMoreHistory: boolean;
  liveTick: Full['liveTick'];
  symbolInfo: Full['symbolInfo'];
  isLoadingCandles: boolean;
  crosshairData: Full['crosshairData'];
  setCandles: (candles: Full['candles'], hasMore?: boolean) => void;
  prependCandles: (older: Full['candles'], hasMore: boolean) => void;
  setLoadingCandles: (loading: boolean) => void;
  setSymbolInfo: (info: Full['symbolInfo']) => void;
  setLiveTick: (tick: NonNullable<Full['liveTick']>) => void;
  setCrosshairData: (data: Full['crosshairData']) => void;
}

const EMPTY_DRAWINGS: Full['drawingsList'] = [];

const replayViews = new WeakMap<object, Full['replay']>();
/** The replay state as another pane sees it: not replaying. Cached so it keeps its identity. */
function noReplay(replay: Full['replay']): Full['replay'] {
  let view = replayViews.get(replay);
  if (!view) {
    view = { ...replay, isActive: false, isSelectingCut: false };
    replayViews.set(replay, view);
  }
  return view;
}

/** The functions a pane gets in place of the store's own. */
export interface PaneActions {
  setDrawingsList: Full['setDrawingsList'];
  syncResolvedSymbol: Full['syncResolvedSymbol'];
  registerBridge: Full['registerBridge'];
}

function symbolOf(real: Full, paneId: PaneId): string {
  return paneId === 'pane-1' ? real.symbol : (real.secondaryPanes[paneId] ?? defaultPaneConfig(paneId)).symbol;
}

/**
 * Made once per pane: they look the state up when called, so they keep their identity from one render
 * to the next (an effect that lists one of them as a dependency does not run again for nothing).
 */
export function makePaneActions(paneId: PaneId, getReal: () => Full): PaneActions {
  return {
    setDrawingsList: (list) => {
      const real = getReal();
      real.setDrawingsForSymbol(symbolOf(real, paneId), list);
    },
    syncResolvedSymbol: (resolved) => {
      const real = getReal();
      if (resolved && resolved !== symbolOf(real, paneId)) real.setSecondaryPaneSymbol(paneId, resolved);
    },
    registerBridge: (bridge) => getReal().registerPaneBridge(paneId, bridge),
  };
}

/** The store as one pane sees it: the real state with that pane's own chart data laid over it. */
export function overlayPane(real: Full, paneId: PaneId, mini: PaneData, actions: PaneActions): Full {
  if (paneId === 'pane-1') {
    // The main chart reads the root fields. Only its drawings need help while another pane is active,
    // because `drawingsList` follows the active pane.
    if (real.activePaneId === 'pane-1') return real;
    return {
      ...real,
      drawingsList: real.drawingsBySymbol[real.symbol] ?? real.drawingsList,
      setDrawingsList: actions.setDrawingsList,
    };
  }
  const cfg = real.secondaryPanes[paneId] ?? defaultPaneConfig(paneId);
  return {
    ...real,
    symbol: cfg.symbol,
    timeframe: cfg.timeframe,
    candles: mini.candles,
    hasMoreHistory: mini.hasMoreHistory,
    liveTick: mini.liveTick,
    symbolInfo: mini.symbolInfo,
    isLoadingCandles: mini.isLoadingCandles,
    crosshairData: mini.crosshairData,
    // ponytail: replay runs on pane 1 only; the other panes keep showing the live chart
    replay: noReplay(real.replay),
    drawingsList: real.drawingsBySymbol[cfg.symbol] ?? EMPTY_DRAWINGS,
    setDrawingsList: actions.setDrawingsList,
    setCandles: mini.setCandles,
    prependCandles: mini.prependCandles,
    setLoadingCandles: mini.setLoadingCandles,
    setSymbolInfo: mini.setSymbolInfo,
    setLiveTick: mini.setLiveTick,
    setCrosshairData: mini.setCrosshairData,
    syncResolvedSymbol: actions.syncResolvedSymbol,
    registerBridge: actions.registerBridge,
  };
}
