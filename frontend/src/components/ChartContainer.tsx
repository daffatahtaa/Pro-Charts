import React, { useEffect, useRef, useState, useCallback } from 'react';
import { init, dispose, Chart, ActionType, OverlayEvent, registerYAxis } from 'klinecharts';
import { Scissors, Loader2, Settings, X, Crosshair, GripHorizontal, ChevronsRight } from './icons';
import { api } from '../services/api';
import { tokenHex } from '../services/theme';
import { COLORS } from '../utils/palette';
import { candleBarStyle, displayDigits } from '../utils/chartStyles';
import { symbolInfoFrom } from '../utils/symbolInfo';
import { hasPineForceOverlay, mountPine, setPineRedrawer, unmountPine } from '../services/pineEngine';
import { marketWs } from '../services/ws';
import {
  getHoveredOverlayId,
  setHoveredOverlayId,
  setOverlayActiveTimeframe,
  setOverlayFromPixelConverter,
  setOverlayPixelConverter,
  setOverlayShiftPressed,
  toHairlineSize,
} from '../overlays';
import { buildDefaultRRPoints } from '../overlays/riskRewardOverlay';
import { useChartStore } from '../store/useChartStore';
import { paneStoreFor } from '../store/paneScope';
import { barAtOrBefore, crosshairBus, matchBarSpace, viewBus, viewSyncGuard } from '../utils/paneSync';
import { matchShortcut } from '../utils/shortcuts';
import { axisAt } from '../utils/chartAxes';
import { CUSTOM_SERIES, REBUILT_TYPES, klineTypeFor, liveHeikinAshi, toDisplayCandles } from '../utils/chartTypes';
import { COMPARE_INDICATORS, SERIES_INDICATOR, registerSeriesIndicators, seriesStyle } from '../utils/chartSeries';
import { COMPARE_COLORS } from '../utils/compare';
import { indexedLabel, indexedText, zoomRange } from '../utils/priceScale';
import { MEASURE_TOOL, dismissMeasure, hasMeasure } from '../utils/measure';

registerSeriesIndicators();

// The "indexed to 100" scale: a percent scale whose labels read 100 + the change
const INDEXED_AXIS = 'indexed100';
registerYAxis({
  name: INDEXED_AXIS,
  createTicks: ({ defaultTicks }) => defaultTicks.map((tick) => ({ ...tick, text: indexedText(tick.value) })),
});
import type { CopiedClipboardState, PaneId } from '../types/chart';
import {
  Candle,
  DEFAULT_PANE_SCALE,
  DrawingItem,
  getContrastTextColor,
  getTimeframeSeconds,
  SelectedOverlayInfo,
} from '../types/chart';
import { ChartLegend } from './ChartLegend';
import { DrawingFloatingBar } from './DrawingFloatingBar';
import { ReplayToolbar } from './ReplayToolbar';
import {
  ActivePositionEditor,
  InteractiveTradeLayer,
} from './InteractiveTradeLayer';
import { estimateTradeMoney, formatAccountMoney } from '../utils/calcProfit';
import { buildSavedToolDefault, persistLastUsedToolConfig } from '../utils/drawingDefaults';
import {
  enrichPointsWithTimestamps,
  haveOverlayPointsChanged,
  resolvePointsForChart,
} from '../utils/overlayPoints';
import { ChartNewsOverlay } from './ChartNewsOverlay';
import {
  ChartContextMenu,
  ChartOrderTicketModal,
  ChartTableViewModal,
  ContextMenuState,
} from './ChartContextMenu';

function reprojectDrawingsOnChart(
  chart: Chart,
  drawings: DrawingItem[],
  candles: Candle[],
  timeframe: string
): void {
  for (const d of drawings) {
    try {
      chart.overrideOverlay({
        id: d.id,
        points: resolvePointsForChart(d.points, candles, timeframe) as any,
      });
    } catch {}
  }
}

interface YAxisMarkersState {
  lastY: number | null;
  lastPrice: number | null;
  lastColor: string;
  bidY: number | null;
  bidPrice: number | null;
  askY: number | null;
  askPrice: number | null;
}

interface YAxisPillItem {
  id: 'ask' | 'bid' | 'last';
  rawY: number;
  resolvedY: number;
  h: number;
  priceText: string;
  subText?: string;
  tagLabel?: string;
  bgColor: string;
  textColor: string;
  zIndex: number;
}

function formatPriceTag(val: number, digits: number): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

function isSystemOverlay(id: string, name: string): boolean {
  return (
    name === MEASURE_TOOL ||
    name === 'tradePositionLine' ||
    name === 'priceAlertLine' ||
    name === 'bidAskLine' ||
    id.startsWith('pos_line_') ||
    id.startsWith('pos_sl_') ||
    id.startsWith('pos_tp_') ||
    id.startsWith('ord_line_') ||
    id.startsWith('alert_line_') ||
    id.startsWith('sys_bid_') ||
    id.startsWith('sys_ask_') ||
    id.startsWith('sys_hl_') ||
    id === 'sys_locked_cursor'
  );
}

function getYAxisFreeMoveSnapshot(chart: Chart) {
  try {
    const yAxisComp = (chart as any)._candlePane?.getAxisComponent?.();
    if (!yAxisComp || typeof yAxisComp.getAutoCalcTickFlag !== 'function') return null;
    const isAuto = Boolean(yAxisComp.getAutoCalcTickFlag());
    if (isAuto) return { isFreeMove: false, range: null };
    const range =
      typeof yAxisComp.getRange === 'function' && yAxisComp.getRange()
        ? { ...yAxisComp.getRange() }
        : null;
    return { isFreeMove: true, range };
  } catch {
    return null;
  }
}

function restoreYAxisFreeMoveSnapshot(
  chart: Chart,
  snap: { isFreeMove: boolean; range: any } | null
) {
  if (!snap || !snap.isFreeMove || !snap.range) return;
  try {
    const yAxisComp = (chart as any)._candlePane?.getAxisComponent?.();
    if (!yAxisComp) return;
    yAxisComp.setRange(snap.range);
    yAxisComp.setAutoCalcTickFlag(false);
    (chart as any).adjustPaneViewport?.(false, true, true, true);
  } catch {}
}

function doesSegmentIntersectBox(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  left: number,
  top: number,
  right: number,
  bottom: number
): boolean {
  if (
    (x1 >= left && x1 <= right && y1 >= top && y1 <= bottom) ||
    (x2 >= left && x2 <= right && y2 >= top && y2 <= bottom)
  ) {
    return true;
  }
  if (Math.max(x1, x2) < left || Math.min(x1, x2) > right) return false;
  if (Math.max(y1, y2) < top || Math.min(y1, y2) > bottom) return false;

  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - left, right - x1, y1 - top, bottom - y1];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-6) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

const NO_SYMBOLS: string[] = [];

/** Which drawing tool each tool shortcut picks */
const TOOL_SHORTCUTS: Record<string, string> = {
  'tool.trendline': 'segment',
  'tool.horizontal': 'horizontalStraightLine',
  'tool.horizontalRay': 'horizontalRayLine',
  'tool.vertical': 'verticalStraightLine',
  'tool.cross': 'crossLine',
  'tool.fib': 'fibonacciLine',
  'tool.rect': 'rectBox',
};

/** Time of the bar at the left edge of the view. */
function viewAnchor(chart: { getDataList(): any[]; getVisibleRange(): any }): number {
  const list = chart.getDataList();
  const range = chart.getVisibleRange();
  return list[Math.max(0, Math.floor(range?.realFrom ?? 0))]?.timestamp ?? list[0]?.timestamp ?? 0;
}

interface ChartContainerProps {
  /** Which chart pane this is. pane-1 is the main chart. */
  paneId?: PaneId;
}

export const ChartContainer: React.FC<ChartContainerProps> = ({ paneId = 'pane-1' }) => {
  // In here the store is this pane's view of it: its own symbol, interval and chart data
  const useChartStore = paneStoreFor(paneId);
  const isPrimary = paneId === 'pane-1';
  const isActive = useChartStore((s) => s.activePaneId === paneId);
  const bindPixelConvertersRef = useRef<() => void>(() => {});
  const syncLineRef = useRef<HTMLDivElement>(null);
  const syncFlagsRef = useRef({ crosshair: false, time: false });
  /** The candles as loaded, plus the bars that opened since. Price-based chart types are built from them. */
  const rawRef = useRef<Candle[]>([]);
  const feedLiveRef = useRef<(candle: Candle) => void>(() => {});
  const rebaseCompareRef = useRef<() => void>(() => {});
  const compareAnchorRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const isFetchingMoreRef = useRef(false);
  const mountedIndicatorsRef = useRef<
    Map<
      string,
      {
        name: string;
        paneId: string;
        visible: boolean;
        isMain: boolean;
        revision?: number;
        hasCompanionOverlay?: boolean;
        /** name of the part of a Pine script that draws on the main chart */
        companionName?: string;
        /** Pine scripts register one klinecharts indicator per copy; this is what to release */
        pineName?: string;
      }
    >
  >(new Map());
  const scissorHoverRef = useRef<{ x: number; dataIndex: number } | null>(null);
  const inProgressOverlayIdRef = useRef<string | null>(null);
  /** The measure once it is done. It is not a saved drawing, so this id is the only way back to it. */
  const measureRef = useRef<string | null>(null);
  const syncYAxisRef = useRef<() => void>(() => {});
  /** What the chart's own handlers need to know about the price scale (they outlive a render) */
  const scaleRef = useRef({ indexed: false, lock: false, log: false });
  const pointerInsideRef = useRef(false);
  /** Shift picked the measure tool, so letting go of Shift without a click puts the pointer back */
  const quickMeasureRef = useRef(false);
  const dragActiveRef = useRef<boolean>(false);
  const cancelDragRef = useRef<(() => void) | null>(null);
  const prevScaleRef = useRef('normal|false');
  const unselectedDragBlockedIdRef = useRef<string | null>(null);
  const pendingMoveUndoSnapshotRef = useRef<DrawingItem[] | null>(null);
  const restoreSeqRef = useRef<number>(0);

  const [scissorHover, setScissorHover] = useState<{ x: number; dataIndex: number } | null>(null);
  const [countdown, setCountdown] = useState<string>('00:00');
  const [coordTick, setCoordTick] = useState<number>(0);
  const [axisDims, setAxisDims] = useState<{ yAxisWidth: number; xAxisHeight: number }>({
    yAxisWidth: 68,
    xAxisHeight: 28,
  });
  const [hoverCursor, setHoverCursor] = useState<{ y: number; price: number } | null>(null);
  const [isScrolledAway, setIsScrolledAway] = useState<boolean>(false);
  /** Why the candles could not be shown: the server failed, or it has none for this symbol and interval */
  const [loadError, setLoadError] = useState<string | null>(null);
  const [yMarkers, setYMarkers] = useState<YAxisMarkersState>({
    lastY: null,
    lastPrice: null,
    lastColor: COLORS.up,
    bidY: null,
    bidPrice: null,
    askY: null,
    askPrice: null,
  });

  // On-Chart Interactive Trade Selection & SL/TP/Entry Editor state
  const [selectedTradeKey, setSelectedTradeKey] = useState<string | null>(null);
  const [posEditor, setPosEditor] = useState<ActivePositionEditor | null>(null);
  const [entryDraft, setEntryDraft] = useState<string>('');
  const [slDraft, setSlDraft] = useState<string>('');
  const [tpDraft, setTpDraft] = useState<string>('');
  const [pickMode, setPickMode] = useState<'sl' | 'tp' | null>(null);

  // Right-click chart context menu, locked Vertical Cursor & Modals
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [lockedCursorTs, setLockedCursorTs] = useState<number | null>(null);
  // The copied drawing lives in the store, so it can be pasted into any pane
  const copiedClipboard = useChartStore((st) => st.drawingClipboard);
  const setCopiedClipboard = useCallback(
    (v: CopiedClipboardState) => useChartStore.getState().setDrawingClipboard(v),
    [useChartStore]
  );
  const [orderDialogPrice, setOrderDialogPrice] = useState<number | null>(null);
  const [tableViewOpen, setTableViewOpen] = useState(false);

  // Ctrl + Drag Multi-Select Marquee Box & Group Move tracking
  const [marqueeBox, setMarqueeBox] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const marqueeRef = useRef<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const preMarqueeSelectionRef = useRef<{
    selectedOverlay: SelectedOverlayInfo | null;
    selectedOverlayIds: string[];
  }>({ selectedOverlay: null, selectedOverlayIds: [] });
  const marqueeJustFinishedRef = useRef<boolean>(false);
  const lastOverlaySelectedAtRef = useRef<number>(0);
  const plainMouseDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastKnownPointsRef = useRef<
    Record<string, Array<{ timestamp?: number; dataIndex?: number; value?: number }>>
  >({});
  const rightClickedOverlayRef = useRef<{ id: string; at: number } | null>(null);
  const groupDragSessionRef = useRef<{
    movedId: string;
    origMovedPt0: { timestamp?: number; dataIndex?: number; value?: number };
    siblingOrigPts: Record<
      string,
      Array<{ timestamp?: number; dataIndex?: number; value?: number }>
    >;
  } | null>(null);
  const finalizeOrCancelInProgressPathRef = useRef<(() => boolean) | null>(null);
  const selectedOverlayIds = useChartStore((s) => s.selectedOverlayIds);
  const drawingsList = useChartStore((s) => s.drawingsList);
  const [isSubmittingPos, setIsSubmittingPos] = useState(false);
  const [posEditorPos, setPosEditorPos] = useState<{ x: number; y: number } | null>(null);
  const posEditorRef = useRef<HTMLDivElement>(null);

  const handlePosEditorDragStart = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    e.preventDefault();
    const containerEl = containerRef.current;
    const panelEl = posEditorRef.current;
    if (!containerEl || !panelEl) return;

    const cRect = containerEl.getBoundingClientRect();
    const pRect = panelEl.getBoundingClientRect();
    const offsetX = e.clientX - pRect.left;
    const offsetY = e.clientY - pRect.top;

    const onMove = (ev: MouseEvent) => {
      const nextX = Math.max(
        8,
        Math.min(cRect.width - pRect.width - 8, ev.clientX - cRect.left - offsetX)
      );
      const nextY = Math.max(
        8,
        Math.min(cRect.height - pRect.height - 8, ev.clientY - cRect.top - offsetY)
      );
      setPosEditorPos({ x: nextX, y: nextY });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const {
    symbol,
    symbolReloadNonce,
    symbolInfo,
    timeframe,
    chartType,
    chartSettings,
    timezone,
    candles,
    liveTick,
    isLoadingCandles,
    activeTool,
    magnetMode,
    ctrlMagnetPressed,
    drawingsLocked,
    drawingsVisible,
    activeIndicators,
    paneScale,
    replay,
    account,
    paperAccount,
    positions,
    orders,
    setCandles,
    prependCandles,
    setLoadingCandles,
    setSymbolInfo,
    syncResolvedSymbol,
    setLiveTick,
    setWsConnected,
    setTradeState,
    setCrosshairData,
    setActiveTool,
    setCtrlMagnetPressed,
    setSelectedOverlay,
    setDrawingsList,
    setChartSettingsModalOpen,
    pushUndoSnapshot,
    showToast,
    cutReplayAtIndex,
    refreshTradeState,
    modifyPaperTrade,
    closePaperTrade,
    cancelPaperTrade,
    layoutMode,
    paneSync,
    compareByPane,
    registerBridge,
  } = useChartStore();
  const scale = paneScale[paneId] ?? DEFAULT_PANE_SCALE;
  const compareList = compareByPane[paneId] ?? NO_SYMBOLS;
  const comparing = compareList.length > 0;
  scaleRef.current = {
    indexed: scale.mode === 'indexed',
    // Percent scales (and compared symbols) shift as the chart scrolls, so a locked ratio only makes sense on the others
    lock: Boolean(scale.lock) && !comparing && (scale.mode === 'normal' || scale.mode === 'log'),
    log: scale.mode === 'log',
  };

  // Feeds the forming candle to the chart in the shape the chart type needs
  feedLiveRef.current = (candle: Candle) => {
    const chart = chartRef.current;
    if (!chart) return;
    const st = useChartStore.getState();
    const digits = st.symbolInfo.digits ?? 2;
    const raw = rawRef.current;
    const last = raw[raw.length - 1];
    let opened = false;
    if (last && candle.timestamp === last.timestamp) raw[raw.length - 1] = candle;
    else if (!last || candle.timestamp > last.timestamp) {
      raw.push(candle);
      opened = true;
    }
    if (REBUILT_TYPES.has(st.chartType)) {
      // Renko, range bars and line break only change when a bar closes: rebuild as the next one opens
      if (opened) chart.applyNewData(toDisplayCandles(st.chartType, raw, digits), false);
      return;
    }
    chart.updateData(
      st.chartType === 'heikin_ashi' ? liveHeikinAshi(chart.getDataList() as Candle[], candle, digits) : candle
    );
  };

  // Compared symbols follow the left edge of the view, so both lines start from the same point
  rebaseCompareRef.current = () => {
    const chart = chartRef.current;
    if (!chart || !comparing) return;
    const anchor = viewAnchor(chart);
    if (anchor === compareAnchorRef.current) return;
    compareAnchorRef.current = anchor;
    compareList.forEach((_, i) =>
      chart.overrideIndicator({ name: COMPARE_INDICATORS[i], calcParams: [anchor] } as any, 'candle_pane')
    );
  };
  // What this pane shares with the others (read from the chart's event handlers, so kept in a ref)
  syncFlagsRef.current = {
    crosshair: layoutMode !== '1' && paneSync.crosshair,
    time: layoutMode !== '1' && paneSync.time,
  };

  const openPositionEditor = useCallback(
    (editor: ActivePositionEditor, entry: number, sl: number, tp: number) => {
      const d = useChartStore.getState().symbolInfo.digits ?? 2;
      setSelectedTradeKey(editor.key);
      setPosEditor(editor);
      setEntryDraft(entry > 0 ? entry.toFixed(d) : '');
      setSlDraft(sl > 0 ? sl.toFixed(d) : '');
      setTpDraft(tp > 0 ? tp.toFixed(d) : '');
      setPickMode(null);
    },
    []
  );

  const cancelActiveDrawingTool = useCallback(() => {
    const chart = chartRef.current;
    if (chart && inProgressOverlayIdRef.current) {
      try {
        chart.removeOverlay({ id: inProgressOverlayIdRef.current });
      } catch {}
      inProgressOverlayIdRef.current = null;
    }
    const state = useChartStore.getState();
    if (state.activeTool) {
      state.setActiveTool(null);
    }
  }, []);

  const syncYAxisMarkers = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const state = useChartStore.getState();
    const list = chart.getDataList();
    const lastBar = list.length > 0 ? list[list.length - 1] : null;

    const toY = (val: number | null | undefined): number | null => {
      if (typeof val !== 'number' || !Number.isFinite(val)) return null;
      try {
        const res: any = chart.convertToPixel({ value: val }, { paneId: 'candle_pane' });
        const pt = Array.isArray(res) ? res[0] : res;
        if (pt && typeof pt.y === 'number' && Number.isFinite(pt.y)) {
          return pt.y;
        }
      } catch {}
      return null;
    };

    const lastPrice = lastBar ? lastBar.close : null;
    const lastColor = lastBar
      ? lastBar.close >= lastBar.open
        ? state.chartSettings.bullBodyColor
        : state.chartSettings.bearBodyColor
      : COLORS.muted;

    const showBA = state.chartSettings.showBidAskLines && !state.replay.isActive && !!state.liveTick;
    const bidPrice = showBA && state.liveTick ? state.liveTick.bid : null;
    const askPrice = showBA && state.liveTick ? state.liveTick.ask : null;

    setYMarkers({
      lastY: toY(lastPrice),
      lastPrice,
      lastColor,
      bidY: toY(bidPrice),
      bidPrice,
      askY: toY(askPrice),
      askPrice,
    });

    // Measure exact KLineCharts Y-Axis width & X-Axis height so Gear button, Y-Axis tags & trade lines align pixel-perfectly
    try {
      const yBox = chart.getSize('candle_pane', 'yAxis' as any);
      const xBox = chart.getSize('x_axis_pane');
      const nextW = yBox && yBox.width > 20 ? Math.round(yBox.width) : 68;
      const nextH = xBox && xBox.height > 14 ? Math.round(xBox.height) : 28;
      setAxisDims((prev) =>
        prev.yAxisWidth === nextW && prev.xAxisHeight === nextH
          ? prev
          : { yAxisWidth: nextW, xAxisHeight: nextH }
      );
    } catch {}

    setCoordTick((n) => (n + 1) % 1000000);

    // Track if user scrolled away from the latest bar
    if (list.length > 0) {
      const vr = chart.getVisibleRange();
      const away = Boolean(vr && vr.to < list.length - 5);
      setIsScrolledAway((prev) => (prev === away ? prev : away));
    }

    // Sync BottomStatusBar `auto` button with KLineCharts's live Y-Axis Free Move flag
    try {
      const yAxisComp = (chart as any)._candlePane?.getAxisComponent?.();
      if (yAxisComp && typeof yAxisComp.getAutoCalcTickFlag === 'function') {
        const liveAuto = Boolean(yAxisComp.getAutoCalcTickFlag());
        if (useChartStore.getState().autoScale !== liveAuto) {
          useChartStore.getState().setAutoScale(liveAuto);
        }
      }
    } catch {}

    // Sync visible-range High/Low horizontal lines if enabled
    chart.removeOverlay({ id: 'sys_hl_high' });
    chart.removeOverlay({ id: 'sys_hl_low' });
    if (state.chartSettings.showHighLowLines && list.length > 0) {
      const range = chart.getVisibleRange();
      const from = Math.max(0, range?.from ?? 0);
      const to = Math.min(list.length - 1, range?.to ?? list.length - 1);
      if (to >= from) {
        let hi = -Infinity;
        let lo = Infinity;
        for (let i = from; i <= to; i++) {
          if (list[i].high > hi) hi = list[i].high;
          if (list[i].low < lo) lo = list[i].low;
        }
        const digits = state.symbolInfo.digits ?? 2;
        if (Number.isFinite(hi)) {
          chart.createOverlay({
            id: 'sys_hl_high',
            name: 'bidAskLine',
            lock: true,
            onRightClick: () => true,
            points: [{ value: hi }],
            extendData: {
              color: state.chartSettings.highLowColor,
              label: `H ${hi.toFixed(digits)}`,
              dashed: true,
            },
          });
        }
        if (Number.isFinite(lo)) {
          chart.createOverlay({
            id: 'sys_hl_low',
            name: 'bidAskLine',
            lock: true,
            onRightClick: () => true,
            points: [{ value: lo }],
            extendData: {
              color: state.chartSettings.highLowColor,
              label: `L ${lo.toFixed(digits)}`,
              dashed: true,
            },
          });
        }
      }
    }
  }, []);

  syncYAxisRef.current = syncYAxisMarkers;

  const serializeOverlay = useCallback((overlay: any): DrawingItem | null => {
    if (!overlay || !overlay.id || !overlay.name) return null;
    const id = String(overlay.id);
    const name = String(overlay.name);
    if (isSystemOverlay(id, name)) return null;
    const state = useChartStore.getState();
    const activeCandles = (chartRef.current?.getDataList?.() as Candle[]) || state.candles;
    return {
      id,
      symbol: state.symbol,
      timeframe: state.timeframe,
      name,
      points: enrichPointsWithTimestamps(overlay.points || [], activeCandles, state.timeframe),
      styles: overlay.styles || {},
      extendData: overlay.extendData ?? {},
      locked: Boolean(overlay.lock),
      visible: overlay.visible !== false,
    };
  }, []);

  const persistOverlay = useCallback(
    (overlay: any, recordUndo = false) => {
      const item = serializeOverlay(overlay);
      if (!item) return;
      const state = useChartStore.getState();
      if (recordUndo) {
        state.pushUndoSnapshot([...state.drawingsList]);
      }
      // Update in-place to preserve exact Z-order / Object Tree index (Issue #10)
      const existingIdx = state.drawingsList.findIndex((d) => d.id === item.id);
      let nextItem: DrawingItem = item;
      let nextList: DrawingItem[];
      if (existingIdx >= 0) {
        const prev = state.drawingsList[existingIdx];
        nextItem = {
          ...item,
          sort_order: item.sort_order ?? prev.sort_order,
          created_at: item.created_at ?? prev.created_at,
        };
        nextList = state.drawingsList.map((d, i) => (i === existingIdx ? nextItem : d));
      } else {
        const maxOrder = state.drawingsList.reduce((m, d) => Math.max(m, d.sort_order ?? 0), 0);
        nextItem = {
          ...item,
          sort_order: item.sort_order ?? maxOrder + 1,
          created_at: item.created_at ?? Date.now(),
        };
        nextList = [...state.drawingsList, nextItem];
      }
      lastKnownPointsRef.current[nextItem.id] = (nextItem.points || []).map((p) => ({ ...p }));
      state.setDrawingsList(nextList);
      // A line alert on this drawing follows it to its new place
      state.followAlertDrawing(nextItem);
      api.saveDrawing(nextItem).catch(() => {});
    },
    [serializeOverlay]
  );

  const buildOverlayEvents = useCallback(
    () => ({
      onDrawEnd: (event: OverlayEvent) => {
        inProgressOverlayIdRef.current = null;
        const state = useChartStore.getState();
        const ov: any = event.overlay;

        // A finished measure stays on the chart until Esc, Delete or a click elsewhere takes it off (Issue #59)
        if (ov && ov.name === MEASURE_TOOL) {
          dismissMeasure(chartRef.current, measureRef);
          measureRef.current = String(ov.id);
        }

        // Deduplicate trailing double-click vertex on unlimited Path tool (Issue #12)
        if (ov && ov.name === 'pathTool' && Array.isArray(ov.points) && ov.points.length >= 2) {
          const deduped: any[] = [];
          for (const p of ov.points) {
            const prev = deduped[deduped.length - 1];
            if (
              prev &&
              prev.dataIndex === p.dataIndex &&
              prev.timestamp === p.timestamp &&
              typeof prev.value === 'number' &&
              typeof p.value === 'number' &&
              Math.abs(prev.value - p.value) < 1e-9
            ) {
              continue;
            }
            deduped.push({ ...p });
          }
          if (deduped.length >= 2 && deduped.length !== ov.points.length) {
            chartRef.current?.overrideOverlay({ id: String(ov.id), points: deduped });
            ov.points = deduped;
          }
        }

        persistOverlay(ov, true);

        if (ov && !isSystemOverlay(String(ov.id), String(ov.name))) {
          persistLastUsedToolConfig(String(ov.name), ov?.styles, ov?.extendData);
          const lineStyleObj = ov?.styles?.line || {};
          const rawExt = ov.extendData;
          const label =
            typeof rawExt === 'string'
              ? rawExt
              : typeof rawExt === 'object' && rawExt
              ? String(rawExt.label || '')
              : '';
          const labelPosition =
            typeof rawExt === 'object' && rawExt && rawExt.labelPosition
              ? rawExt.labelPosition
              : 'top';
          const opacity =
            typeof rawExt === 'object' && rawExt && typeof rawExt.opacity === 'number'
              ? rawExt.opacity
              : 1;
          state.setSelectedOverlay({
            id: String(ov.id),
            name: String(ov.name),
            color: lineStyleObj.color || COLORS.accent,
            lineWidth: lineStyleObj.size || 1.5,
            lineStyle: lineStyleObj.style === 'dashed' ? 'dashed' : 'solid',
            locked: Boolean(ov.lock),
            opacity,
            label,
            labelPosition,
          });
        }

        if (state.keepDrawingMode && state.activeTool) {
          const toolName = state.activeTool;
          // Issue #39: RR tools place a complete overlay per click — keep the tool armed
          if (toolName === 'riskRewardLong' || toolName === 'riskRewardShort') return false;
          window.setTimeout(() => {
            const cur = useChartStore.getState();
            if (cur.keepDrawingMode && cur.activeTool === toolName && chartRef.current) {
              const effMagnet = cur.ctrlMagnetPressed ? 'strong_magnet' : cur.magnetMode;
              const newId = chartRef.current.createOverlay({
                name: toolName,
                mode: effMagnet as any,
                lock: cur.drawingsLocked,
                visible: cur.drawingsVisible,
                ...buildSavedToolDefault(toolName),
                ...(toolName === 'iconStamp' ? { extendData: { iconGlyph: cur.activeIconGlyph } } : {}),
                ...buildOverlayEvents(),
              });
              inProgressOverlayIdRef.current = typeof newId === 'string' ? newId : null;
            }
          }, 15);
        } else {
          state.setActiveTool(null);
        }
        return false;
      },
      onPressedMoveStart: (event: OverlayEvent) => {
        const movedOv: any = event.overlay;
        const chart = chartRef.current;
        groupDragSessionRef.current = null;
        pendingMoveUndoSnapshotRef.current = null;
        unselectedDragBlockedIdRef.current = null;
        if (!movedOv || !chart || isSystemOverlay(String(movedOv.id), String(movedOv.name))) {
          return false;
        }
        const st = useChartStore.getState();
        if (movedOv.lock || st.drawingsLocked) return false;

        const movedId = String(movedOv.id);
        const isAlreadySelected =
          st.selectedOverlay?.id === movedId || st.selectedOverlayIds.includes(movedId);

        // Require select-before-move so dragging on top of an unselected drawing pans the chart smoothly (Issue #29)
        if (!isAlreadySelected) {
          unselectedDragBlockedIdRef.current = movedId;
          queueMicrotask(() => {
            try {
              (chart as any)._chartStore?.getOverlayStore?.()?.setPressedInstanceInfo?.({
                paneId: 'candle_pane',
                instance: null,
                figureType: 0,
                figureKey: '',
                figureIndex: -1,
                attrsIndex: -1,
              });
            } catch {}
          });
          return false;
        }

        // Capture immutable pre-move/pre-resize snapshot for Ctrl+Z Undo (Issue #29)
        pendingMoveUndoSnapshotRef.current = JSON.parse(JSON.stringify(st.drawingsList));

        // Only shift group/multi-selected siblings when dragging the WHOLE body — NOT a single anchor handle! (Issue #9)
        const figureKey = String((event as any)?.figureKey || '');
        if (figureKey.startsWith('overlay_point_')) {
          return false;
        }

        const movedExt = (movedOv.extendData || {}) as Record<string, any>;
        const movedGroupId = movedExt.groupId as string | undefined;
        const siblingSet = new Set<string>();
        if (movedGroupId) {
          st.drawingsList.forEach((d) => {
            if (d.id !== movedId && (d.extendData as any)?.groupId === movedGroupId) {
              siblingSet.add(d.id);
            }
          });
        }
        if (st.selectedOverlayIds.length > 1 && st.selectedOverlayIds.includes(movedId)) {
          st.selectedOverlayIds.forEach((id) => {
            if (id !== movedId) siblingSet.add(id);
          });
        }

        const curPts = movedOv.points || [];
        if (siblingSet.size > 0 && curPts[0]) {
          const siblingOrigPts: Record<
            string,
            Array<{ timestamp?: number; dataIndex?: number; value?: number }>
          > = {};
          for (const sibId of siblingSet) {
            const sibOv: any = chart.getOverlayById(sibId);
            if (!sibOv || sibOv.lock) continue;
            siblingOrigPts[sibId] = (sibOv.points || []).map((p: any) => ({ ...p }));
          }
          if (Object.keys(siblingOrigPts).length > 0) {
            groupDragSessionRef.current = {
              movedId,
              origMovedPt0: { ...curPts[0] },
              siblingOrigPts,
            };
          }
        }
        return false;
      },
      onPressedMoving: (event: OverlayEvent) => {
        const movedOv: any = event.overlay;
        const chart = chartRef.current;
        if (movedOv && unselectedDragBlockedIdRef.current === String(movedOv.id)) {
          try {
            (chart as any)?._chartStore?.getOverlayStore?.()?.setPressedInstanceInfo?.({
              paneId: 'candle_pane',
              instance: null,
              figureType: 0,
              figureKey: '',
              figureIndex: -1,
              attrsIndex: -1,
            });
          } catch {}
          return true;
        }
        const sess = groupDragSessionRef.current;
        if (sess && chart && movedOv && String(movedOv.id) === sess.movedId) {
          const curPt0 = movedOv.points?.[0];
          const origPt0 = sess.origMovedPt0;
          if (curPt0 && origPt0) {
            const dVal =
              typeof curPt0.value === 'number' && typeof origPt0.value === 'number'
                ? curPt0.value - origPt0.value
                : 0;
            const dIdx =
              typeof curPt0.dataIndex === 'number' && typeof origPt0.dataIndex === 'number'
                ? curPt0.dataIndex - origPt0.dataIndex
                : 0;
            const dTs =
              typeof curPt0.timestamp === 'number' && typeof origPt0.timestamp === 'number'
                ? curPt0.timestamp - origPt0.timestamp
                : 0;
            for (const [sibId, origSibPts] of Object.entries(sess.siblingOrigPts)) {
              const shifted = origSibPts.map((p) => ({
                ...(typeof p.timestamp === 'number' ? { timestamp: p.timestamp + dTs } : {}),
                ...(typeof p.dataIndex === 'number' ? { dataIndex: p.dataIndex + dIdx } : {}),
                ...(typeof p.value === 'number' ? { value: p.value + dVal } : {}),
              }));
              chart.overrideOverlay({ id: sibId, points: shifted });
            }
          }
        }
        setCoordTick((n) => (n + 1) % 1000000);
        return false;
      },
      onPressedMoveEnd: (event: OverlayEvent) => {
        const movedOv: any = event.overlay;
        const chart = chartRef.current;
        const st = useChartStore.getState();

        if (movedOv && unselectedDragBlockedIdRef.current === String(movedOv.id)) {
          unselectedDragBlockedIdRef.current = null;
          pendingMoveUndoSnapshotRef.current = null;
          groupDragSessionRef.current = null;
          return false;
        }

        // Strict lock guard (Issue #8): never persist or shift siblings if locked
        if (!movedOv || movedOv.lock || st.drawingsLocked) {
          groupDragSessionRef.current = null;
          pendingMoveUndoSnapshotRef.current = null;
          return false;
        }

        const sess = groupDragSessionRef.current;
        groupDragSessionRef.current = null;
        const moveSnap = pendingMoveUndoSnapshotRef.current;
        pendingMoveUndoSnapshotRef.current = null;

        // Check whether coordinates actually changed (avoid pushing undo snapshot on simple click)
        const movedId = String(movedOv.id);
        const prevEntry = moveSnap?.find((d) => d.id === movedId);
        const curPts = movedOv.points || [];
        const activeCandles = (chart?.getDataList?.() as Candle[]) || st.candles;
        const pointsChanged = haveOverlayPointsChanged(
          prevEntry?.points,
          curPts,
          activeCandles,
          st.timeframe
        );

        const sibIds =
          sess && chart && String(movedOv.id) === sess.movedId
            ? Object.keys(sess.siblingOrigPts)
            : [];

        if (moveSnap && (pointsChanged || sibIds.length > 0)) {
          st.pushUndoSnapshot(moveSnap);
        }

        if (sibIds.length > 0 && chart) {
          for (const sibId of sibIds) {
            const updated = chart.getOverlayById(sibId);
            if (updated && !updated.lock) persistOverlay(updated, false);
          }
        }

        if (pointsChanged || sibIds.length > 0 || !prevEntry) {
          persistOverlay(movedOv, false);
        }
        setCoordTick((n) => (n + 1) % 1000000);
        return false;
      },
      onMouseEnter: (event: OverlayEvent) => {
        const ov: any = event.overlay;
        if (!ov || isSystemOverlay(String(ov.id), String(ov.name))) return false;
        const id = String(ov.id);
        if (getHoveredOverlayId() !== id) {
          setHoveredOverlayId(id);
          if (ov.name === 'riskRewardLong' || ov.name === 'riskRewardShort') {
            chartRef.current?.overrideOverlay({ id });
          }
        }
        return false;
      },
      onMouseLeave: (event: OverlayEvent) => {
        const ov: any = event.overlay;
        if (!ov || isSystemOverlay(String(ov.id), String(ov.name))) return false;
        const id = String(ov.id);
        if (getHoveredOverlayId() === id) {
          setHoveredOverlayId(null);
          if (ov.name === 'riskRewardLong' || ov.name === 'riskRewardShort') {
            chartRef.current?.overrideOverlay({ id });
          }
        }
        return false;
      },
      onSelected: (event: OverlayEvent) => {
        const ov: any = event.overlay;
        if (!ov || isSystemOverlay(String(ov.id), String(ov.name))) return false;
        lastOverlaySelectedAtRef.current = Date.now();
        const lineStyleObj = ov?.styles?.line || {};
        const rawExt = (ov.extendData || {}) as Record<string, any>;
        const info: SelectedOverlayInfo = {
          id: String(ov.id),
          name: String(ov.name),
          color: lineStyleObj.color || COLORS.accent,
          lineWidth: lineStyleObj.size || 1,
          lineStyle: lineStyleObj.style === 'dashed' ? 'dashed' : 'solid',
          locked: Boolean(ov.lock),
          opacity: typeof rawExt.opacity === 'number' ? rawExt.opacity : 1,
          label: String(rawExt.label || ''),
          labelPosition: rawExt.labelPosition || 'top',
        };
        useChartStore.getState().setSelectedOverlay(info);
        if (ov.name === 'riskRewardLong' || ov.name === 'riskRewardShort') {
          chartRef.current?.overrideOverlay({ id: String(ov.id) });
        }
        return false;
      },
      onDeselected: (event: OverlayEvent) => {
        // A click anywhere else on the chart ends the measure (Issue #59)
        const measured: any = event?.overlay;
        if (measured && measured.name === MEASURE_TOOL) {
          if (String(measured.id) === measureRef.current) dismissMeasure(chartRef.current, measureRef);
          return false;
        }
        if (marqueeRef.current || marqueeJustFinishedRef.current) return false;
        useChartStore.getState().setSelectedOverlay(null);
        const ov: any = event?.overlay;
        if (ov && (ov.name === 'riskRewardLong' || ov.name === 'riskRewardShort')) {
          chartRef.current?.overrideOverlay({ id: String(ov.id) });
        }
        return false;
      },
      onDoubleClick: (event: OverlayEvent) => {
        const ov: any = event.overlay;
        if (!ov || isSystemOverlay(String(ov.id), String(ov.name))) return false;
        useChartStore.getState().setDrawingSettingsOverlayId(String(ov.id));
        return true;
      },
      // CRITICAL (Issue #14 & #12): Always return true so KLineCharts v9 never auto-deletes the overlay on right-click!
      onRightClick: (event: OverlayEvent) => {
        const ov: any = event.overlay;
        if (!ov) return true;
        const id = String(ov.id);
        const name = String(ov.name);
        if (isSystemOverlay(id, name)) return true;

        // If actively drawing an unlimited Path tool, right-clicking finalizes it cleanly instead of deleting!
        if (inProgressOverlayIdRef.current === id && name === 'pathTool') {
          finalizeOrCancelInProgressPathRef.current?.();
          return true;
        }

        rightClickedOverlayRef.current = { id, at: Date.now() };
        lastOverlaySelectedAtRef.current = Date.now();

        const st = useChartStore.getState();
        if (!st.selectedOverlayIds.includes(id)) {
          const lineStyleObj = ov?.styles?.line || {};
          const rawExt = (ov.extendData || {}) as Record<string, any>;
          st.setSelectedOverlay({
            id,
            name,
            color: lineStyleObj.color || COLORS.accent,
            lineWidth: lineStyleObj.size || 1,
            lineStyle: lineStyleObj.style === 'dashed' ? 'dashed' : 'solid',
            locked: Boolean(ov.lock),
            opacity: typeof rawExt.opacity === 'number' ? rawExt.opacity : 1,
            label: String(rawExt.label || ''),
            labelPosition: rawExt.labelPosition || 'top',
          });
          st.setSelectedOverlayIds([id]);
        }
        return true;
      },
    }),
    [persistOverlay]
  );

  // Unlimited Path tool lifecycle (Issue #12): finalize >= 2 committed points cleanly on Esc / Enter / Right-Click,
  // or cancel if < 2 points were placed.
  const finalizeOrCancelInProgressPath = useCallback((): boolean => {
    const chart = chartRef.current;
    const inProgId = inProgressOverlayIdRef.current;
    if (!chart || !inProgId) {
      cancelActiveDrawingTool();
      return false;
    }
    const ov: any = chart.getOverlayById(inProgId);
    if (!ov || ov.name !== 'pathTool') {
      cancelActiveDrawingTool();
      return false;
    }

    const rawPts: any[] = Array.isArray(ov.points) ? ov.points : [];
    const currentStep: number = typeof ov.currentStep === 'number' ? ov.currentStep : rawPts.length;
    const committedCount = Math.min(rawPts.length, Math.max(0, currentStep - 1));
    const committedPts: Array<{ timestamp?: number; dataIndex?: number; value?: number }> = [];
    for (let i = 0; i < committedCount; i++) {
      const p = rawPts[i];
      if (!p || typeof p.value !== 'number') continue;
      const prev = committedPts[committedPts.length - 1];
      if (
        prev &&
        prev.dataIndex === p.dataIndex &&
        prev.timestamp === p.timestamp &&
        typeof prev.value === 'number' &&
        Math.abs(prev.value - p.value) < 1e-9
      ) {
        continue;
      }
      committedPts.push({
        ...(typeof p.timestamp === 'number' ? { timestamp: p.timestamp } : {}),
        ...(typeof p.dataIndex === 'number' ? { dataIndex: p.dataIndex } : {}),
        value: p.value,
      });
    }

    const savedStyles = ov.styles ? JSON.parse(JSON.stringify(ov.styles)) : undefined;
    const savedExt = ov.extendData ? JSON.parse(JSON.stringify(ov.extendData)) : {};

    try {
      chart.removeOverlay({ id: inProgId });
    } catch {}
    inProgressOverlayIdRef.current = null;

    const state = useChartStore.getState();
    if (committedPts.length < 2) {
      if (state.activeTool) state.setActiveTool(null);
      return false;
    }

    const finalId = `pathTool_${Date.now()}`;
    const maxOrder = state.drawingsList.reduce((m, d) => Math.max(m, d.sort_order ?? 0), 0);
    chart.createOverlay({
      id: finalId,
      name: 'pathTool',
      points: committedPts,
      styles: savedStyles,
      extendData: savedExt,
      lock: state.drawingsLocked,
      visible: state.drawingsVisible,
      zLevel: maxOrder + 1,
      ...buildOverlayEvents(),
    });
    const finalOv: any = chart.getOverlayById(finalId);
    if (finalOv) {
      persistOverlay(finalOv, true);
      const lineStyleObj = finalOv?.styles?.line || {};
      state.setSelectedOverlay({
        id: finalId,
        name: 'pathTool',
        color: lineStyleObj.color || COLORS.accent,
        lineWidth: lineStyleObj.size || 1.8,
        lineStyle: lineStyleObj.style === 'dashed' ? 'dashed' : 'solid',
        locked: Boolean(finalOv.lock),
        opacity: typeof savedExt.opacity === 'number' ? savedExt.opacity : 1,
        label: String(savedExt.label || ''),
        labelPosition: savedExt.labelPosition || 'top',
      });
    }

    if (state.keepDrawingMode && state.activeTool === 'pathTool') {
      window.setTimeout(() => {
        const cur = useChartStore.getState();
        if (cur.keepDrawingMode && cur.activeTool === 'pathTool' && chartRef.current) {
          const effMagnet = cur.ctrlMagnetPressed ? 'strong_magnet' : cur.magnetMode;
          const nextId = chartRef.current.createOverlay({
            name: 'pathTool',
            mode: effMagnet as any,
            lock: cur.drawingsLocked,
            visible: cur.drawingsVisible,
            ...buildOverlayEvents(),
          });
          inProgressOverlayIdRef.current = typeof nextId === 'string' ? nextId : null;
        }
      }, 15);
    } else {
      state.setActiveTool(null);
    }
    return true;
  }, [buildOverlayEvents, cancelActiveDrawingTool, persistOverlay]);

  finalizeOrCancelInProgressPathRef.current = finalizeOrCancelInProgressPath;

  const transformForChartType = useCallback(
    (raw: Candle[]): Candle[] => {
      const state = useChartStore.getState();
      return toDisplayCandles(state.chartType, raw, state.symbolInfo.digits ?? 2);
    },
    []
  );

  // 1. Initialize KLineCharts instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = init(el);
    if (!chart) return;
    chartRef.current = chart;

    // The drawing tools convert pixels with one shared pair of functions: the active pane's chart
    bindPixelConvertersRef.current = () => {
      setOverlayPixelConverter((pts) => {
        const res: any = chart.convertToPixel(pts, { paneId: 'candle_pane' });
        return Array.isArray(res) ? res : res ? [res] : [];
      });
      setOverlayFromPixelConverter((pts) => {
        const res: any = chart.convertFromPixel(pts, { paneId: 'candle_pane' });
        return Array.isArray(res) ? res : res ? [res] : [];
      });
    };
    if (useChartStore.getState().activePaneId === paneId) bindPixelConvertersRef.current();

    // Crosshair subscription -> Legend + Replay Scissor Hover
    chart.subscribeAction(ActionType.OnCrosshairChange, (data: any) => {
      const state = useChartStore.getState();
      if (data && data.kLineData) {
        const idx = typeof data.dataIndex === 'number' ? data.dataIndex : -1;
        const list = chart.getDataList();
        const prev = idx > 0 ? list[idx - 1] : null;
        state.setCrosshairData({
          candle: data.kLineData as Candle,
          prevClose: prev ? prev.close : data.kLineData.open,
          dataIndex: idx,
          x: data.x ?? 0,
          y: data.y ?? 0,
        });
        if (state.replay.isActive && state.replay.isSelectingCut && typeof data.x === 'number') {
          const hover = { x: data.x, dataIndex: idx };
          scissorHoverRef.current = hover;
          setScissorHover(hover);
        }
        if (syncFlagsRef.current.crosshair) crosshairBus.publish(paneId, (data.kLineData as Candle).timestamp);
      } else {
        state.setCrosshairData(null);
        if (syncFlagsRef.current.crosshair) crosshairBus.publish(paneId, null);
      }
    });

    // Shared Deep History Fetch Helper
    const fetchMoreHistory = (beforeTs: number, count = 5000) => {
      const state = useChartStore.getState();
      // Price-based types are built from the whole series, so older bars are not added to them
      if (!beforeTs || state.replay.isActive || isFetchingMoreRef.current || REBUILT_TYPES.has(state.chartType)) return;
      isFetchingMoreRef.current = true;
      api
        .getCandles(state.symbol, state.timeframe, count, beforeTs)
        .then((res) => {
          const snap = getYAxisFreeMoveSnapshot(chart);
          const transformed = toDisplayCandles(useChartStore.getState().chartType, res.candles, res.digits);
          rawRef.current = [...res.candles, ...rawRef.current];
          chart.applyMoreData(transformed, res.has_more);
          if (snap?.isFreeMove) {
            restoreYAxisFreeMoveSnapshot(chart, snap);
          }
          state.prependCandles(res.candles, res.has_more);
          const nextSt = useChartStore.getState();
          reprojectDrawingsOnChart(
            chart,
            nextSt.drawingsList,
            (chart.getDataList() as Candle[]) || nextSt.candles,
            nextSt.timeframe
          );
        })
        .catch(() => {
          chart.applyMoreData([], false);
        })
        .finally(() => {
          isFetchingMoreRef.current = false;
        });
    };

    // Lazy load past candles on scroll left (disabled during Replay)
    chart.loadMore((timestamp: number | null) => {
      if (timestamp) fetchMoreHistory(timestamp, 5000);
    });

    // Proactive Deep Left-Scroll Trigger when approaching leftmost 30 bars
    const checkNearLeftEdge = () => {
      const state = useChartStore.getState();
      if (state.replay.isActive || isFetchingMoreRef.current || !state.hasMoreHistory) return;
      const range = chart.getVisibleRange();
      const list = chart.getDataList();
      if (range && range.from <= 30 && list.length > 0 && list[0]?.timestamp) {
        fetchMoreHistory(list[0].timestamp, 5000);
      }
    };
    // The other panes follow this one's time window when "Time" sync is on
    const publishView = () => {
      if (!syncFlagsRef.current.time || viewSyncGuard.applying) return;
      const list = chart.getDataList();
      const range = chart.getVisibleRange();
      if (list.length === 0 || !range) return;
      const last = list[Math.min(list.length - 1, Math.max(0, Math.floor(range.realTo)))];
      viewBus.publish(paneId, {
        rightTs: last.timestamp,
        barSpace: chart.getBarSpace(),
        tfSec: getTimeframeSeconds(useChartStore.getState().timeframe),
        width: el.clientWidth,
      });
    };
    chart.subscribeAction(ActionType.OnScroll, () => {
      checkNearLeftEdge();
      syncYAxisRef.current();
      publishView();
      rebaseCompareRef.current();
    });
    // Lock price to bar ratio: the price axis zooms with the time axis, around its middle
    const keepPriceToBarRatio = (factor: number) => {
      if (!scaleRef.current.lock) return;
      const axis = (chart as any)._candlePane?.getAxisComponent?.();
      const next = axis && zoomRange(axis.getRange(), factor, scaleRef.current.log);
      if (!next) return;
      axis.setRange(next);
      (chart as any).adjustPaneViewport?.(false, true, true, true);
    };
    // On the indexed scale the crosshair label reads 102.45 where the library says 2.45%
    const crosshairLabel = (chart as any)._candlePane?.getYAxisWidget?.()?._crosshairHorizontalLabelView;
    if (typeof crosshairLabel?.getText === 'function') {
      const libraryText = crosshairLabel.getText.bind(crosshairLabel);
      crosshairLabel.getText = (...args: unknown[]) => {
        const text = libraryText(...args);
        return scaleRef.current.indexed ? indexedLabel(text) : text;
      };
    }
    chart.subscribeAction(ActionType.OnZoom, (data: any) => {
      keepPriceToBarRatio(data?.scale);
      checkNearLeftEdge();
      syncYAxisRef.current();
      publishView();
      rebaseCompareRef.current();
    });
    // New data or a new size can move the left edge without any scroll or zoom
    chart.subscribeAction(ActionType.OnVisibleRangeChange, () => rebaseCompareRef.current());
    const offCrosshairSync = crosshairBus.subscribe((from, ts) => {
      const line = syncLineRef.current;
      if (!line) return;
      let x = -1;
      if (from !== paneId && ts !== null && syncFlagsRef.current.crosshair) {
        const list = chart.getDataList();
        const i = barAtOrBefore(list, ts);
        if (i >= 0) {
          const pt: any = chart.convertToPixel({ timestamp: list[i].timestamp }, { paneId: 'candle_pane' });
          const px = Array.isArray(pt) ? pt[0]?.x : pt?.x;
          const plot = chart.getSize('candle_pane', 'main' as any);
          if (typeof px === 'number' && (!plot || px <= plot.width)) x = px;
        }
      }
      line.style.display = x >= 0 ? 'block' : 'none';
      if (x >= 0) line.style.left = `${x}px`;
    });
    const offViewSync = viewBus.subscribe((from, v) => {
      if (from === paneId || !syncFlagsRef.current.time) return;
      viewSyncGuard.applying = true;
      try {
        const mine = { tfSec: getTimeframeSeconds(useChartStore.getState().timeframe), width: el.clientWidth };
        chart.setBarSpace(matchBarSpace(v.barSpace, v, mine));
        chart.scrollToTimestamp(v.rightTs);
      } finally {
        viewSyncGuard.applying = false;
      }
    });

    // Register imperative bridge methods
    registerBridge({
      applyReplaySlice: (sliced) => {
        rawRef.current = [...sliced];
        chart.applyNewData(transformForChartType(sliced), false);
        const st = useChartStore.getState();
        reprojectDrawingsOnChart(chart, st.drawingsList, sliced, st.timeframe);
      },
      updateReplayCandle: (candle) => feedLiveRef.current(candle),
      restoreAllCandles: (all) => {
        rawRef.current = [...all];
        chart.applyNewData(transformForChartType(all), true);
        const st = useChartStore.getState();
        reprojectDrawingsOnChart(chart, st.drawingsList, all, st.timeframe);
      },
      captureChartBaseImage: () => {
        try {
          const bg = useChartStore.getState().chartSettings.canvasBgColor || COLORS.ink;
          return chart.getConvertPictureUrl(true, 'png', bg);
        } catch {
          return null;
        }
      },
      setVisibleRangeBars: (bars) => {
        const width = el.clientWidth || 1000;
        const space = Math.max(2, Math.min(30, (width - 80) / bars));
        chart.setBarSpace(space);
        chart.scrollToRealTime();
      },
      resetChartScale: () => {
        try {
          const yAxisComp = (chart as any)._candlePane?.getAxisComponent?.();
          yAxisComp?.setAutoCalcTickFlag?.(true);
          (chart as any).adjustPaneViewport?.(false, true, true, true);
          useChartStore.getState().setAutoScale(true);
          useChartStore.getState().setPaneScale(paneId, { lock: false });
        } catch {}
        chart.setBarSpace(8);
        chart.scrollToRealTime();
      },
      setYAxisAutoScale: (auto: boolean) => {
        try {
          const yAxisComp = (chart as any)._candlePane?.getAxisComponent?.();
          if (!yAxisComp) return;
          yAxisComp.setAutoCalcTickFlag(auto);
          (chart as any).adjustPaneViewport?.(false, true, true, true);
          useChartStore.getState().setAutoScale(auto);
          // Fitting the data to the screen and keeping the price to bar ratio exclude each other
          if (auto) useChartStore.getState().setPaneScale(paneId, { lock: false });
          syncYAxisRef.current();
        } catch {}
      },
      updateSelectedOverlayStyle: (patch) => {
        const sel = useChartStore.getState().selectedOverlay;
        if (!sel) return;
        const next: SelectedOverlayInfo = { ...sel, ...patch };
        const styleOverride: any = {
          line: {
            color: next.color,
            size: next.lineWidth,
            style: next.lineStyle,
            dashedValue: [4, 4],
          },
          polygon: {
            color: `${next.color}2e`,
            borderColor: next.color,
            borderSize: next.lineWidth,
          },
          rect: {
            color: `${next.color}2e`,
            borderColor: next.color,
            borderSize: next.lineWidth,
          },
        };
        const ovBefore: any = chart.getOverlayById(sel.id);
        const overridePayload: any = {
          id: sel.id,
          lock: next.locked,
          styles: styleOverride,
        };
        if (patch.opacity !== undefined) {
          const prevExt =
            ovBefore?.extendData && typeof ovBefore.extendData === 'object'
              ? ovBefore.extendData
              : {};
          overridePayload.extendData = { ...prevExt, opacity: patch.opacity };
        }
        chart.overrideOverlay(overridePayload);
        useChartStore.getState().setSelectedOverlay(next);
        const ov = chart.getOverlayById(sel.id);
        if (ov) {
          persistOverlay(ov, true);
          // Issue #38: floating-bar style edits become the tool default
          persistLastUsedToolConfig(String(sel.name), ov?.styles, ov?.extendData);
        }
      },
      updateSelectedOverlayLabel: (label, labelPosition) => {
        const sel = useChartStore.getState().selectedOverlay;
        if (!sel) return;
        const ov = chart.getOverlayById(sel.id);
        const prevExt = (ov?.extendData as Record<string, any>) || {};
        const nextPos = labelPosition ?? prevExt.labelPosition ?? 'top';
        chart.overrideOverlay({
          id: sel.id,
          extendData: { ...prevExt, label, labelPosition: nextPos },
        });
        useChartStore.getState().setSelectedOverlay({ ...sel, label, labelPosition: nextPos });
        const updatedOv = chart.getOverlayById(sel.id);
        if (updatedOv) persistOverlay(updatedOv, true);
      },
      updateOverlayConfig: (id, patch, persist = false) => {
        const overridePayload: any = { id };
        if (patch.points) {
          const st = useChartStore.getState();
          overridePayload.points = resolvePointsForChart(
            patch.points,
            (chart.getDataList() as Candle[]) || st.candles,
            st.timeframe
          );
        }
        if (patch.styles) overridePayload.styles = patch.styles;
        if (patch.extendData !== undefined) overridePayload.extendData = patch.extendData;
        if (patch.lock !== undefined) overridePayload.lock = patch.lock;
        if (patch.visible !== undefined) overridePayload.visible = patch.visible;
        chart.overrideOverlay(overridePayload);
        const updatedOv: any = chart.getOverlayById(id);
        if (updatedOv) {
          const sel = useChartStore.getState().selectedOverlay;
          if (sel && sel.id === id) {
            const lineStyleObj = updatedOv?.styles?.line || {};
            const rawExt = (updatedOv.extendData || {}) as Record<string, any>;
            useChartStore.getState().setSelectedOverlay({
              ...sel,
              color: lineStyleObj.color || sel.color,
              lineWidth: lineStyleObj.size || sel.lineWidth,
              lineStyle: lineStyleObj.style === 'dashed' ? 'dashed' : 'solid',
              locked: Boolean(updatedOv.lock),
              opacity: typeof rawExt.opacity === 'number' ? rawExt.opacity : sel.opacity ?? 1,
              label: String(rawExt.label || ''),
              labelPosition: rawExt.labelPosition || sel.labelPosition,
            });
          }
          if (persist) {
            persistOverlay(updatedOv, true);
          }
        }
      },
      deleteSelectedOverlay: () => {
        const state = useChartStore.getState();
        const sel = state.selectedOverlay;
        if (!sel) return;
        const item = state.drawingsList.find((d) => d.id === sel.id);
        const liveOv: any = chart.getOverlayById(sel.id);
        if (state.drawingsLocked || item?.locked || sel.locked || liveOv?.lock) {
          state.showToast('info', 'Drawing is locked — unlock it first to delete');
          return;
        }
        // A drawing that carries an alert asks about the alert first
        state.afterDrawingAlerts([sel.id], () => {
          const st = useChartStore.getState();
          st.pushUndoSnapshot([...st.drawingsList]);
          chart.removeOverlay({ id: sel.id });
          api.deleteDrawing(sel.id).catch(() => {});
          st.setDrawingsList(st.drawingsList.filter((d) => d.id !== sel.id));
          st.setSelectedOverlay(null);
        });
      },
      clearAllOverlays: () => {
        // The measure is not a saved drawing, so neither the list below nor the lock covers it (Issue #59)
        dismissMeasure(chart, measureRef);
        const state = useChartStore.getState();
        if (state.drawingsLocked && state.drawingsList.length > 0) {
          state.showToast('info', 'All drawings are globally locked — unlock them first to clear');
          return;
        }
        const deletable = state.drawingsList.filter((d) => {
          const liveOv: any = chart.getOverlayById(d.id);
          return !d.locked && !liveOv?.lock;
        });
        const kept = state.drawingsList.filter((d) => !deletable.some((del) => del.id === d.id));
        if (deletable.length === 0) {
          if (state.drawingsList.length > 0) {
            state.showToast('info', 'All drawings are locked — unlock them first to clear');
          }
          return;
        }
        state.afterDrawingAlerts(
          deletable.map((d) => d.id),
          () => {
            const st = useChartStore.getState();
            st.pushUndoSnapshot([...st.drawingsList]);
            for (const d of deletable) {
              chart.removeOverlay({ id: d.id });
            }
            if (kept.length === 0) {
              api.deleteDrawingsForSymbol(st.symbol).catch(() => {});
            } else {
              for (const d of deletable) {
                api.deleteDrawing(d.id).catch(() => {});
              }
              st.showToast('info', `Cleared ${deletable.length} drawing(s) (kept ${kept.length} locked)`);
            }
            st.setDrawingsList(kept);
            st.setSelectedOverlay(null);
            st.setSelectedOverlayIds([]);
          }
        );
      },
      getOverlayPoints: (id: string) => {
        const ov = chart.getOverlayById(id);
        return (ov?.points || []).map((p: any) => ({
          timestamp: p.timestamp,
          dataIndex: p.dataIndex,
          value: p.value,
        }));
      },
      getOverlayExtendData: (id: string) => {
        const ov = chart.getOverlayById(id);
        return (ov?.extendData as Record<string, any>) || {};
      },
      restoreDrawingsSnapshot: (items: DrawingItem[]) => {
        const state = useChartStore.getState();
        const events = buildOverlayEvents();
        // Synchronously clear ALL non-system overlays currently on chart (not state.drawingsList, which was already replaced!)
        try {
          const allOvs: any[] =
            (chart as any)._chartStore?.getOverlayStore?.()?.getInstances?.('candle_pane') || [];
          for (const ov of [...allOvs]) {
            const oid = String(ov.id);
            if (!isSystemOverlay(oid, String(ov.name))) {
              chart.removeOverlay({ id: oid });
            }
          }
        } catch {
          for (const d of items) {
            try {
              chart.removeOverlay({ id: d.id });
            } catch {}
          }
        }

        const activeCandles = (chart.getDataList() as Candle[]) || state.candles;
        items.forEach((d, idx) => {
          try {
            const pts = resolvePointsForChart(d.points, activeCandles, state.timeframe);
            chart.createOverlay({
              id: d.id,
              name: d.name,
              points: pts,
              styles: d.styles,
              extendData: d.extendData,
              lock: state.drawingsLocked || d.locked,
              visible: state.drawingsVisible && d.visible !== false,
              zLevel: d.sort_order ?? idx + 1,
              ...events,
            });
          } catch {}
        });

        // Sync backend cleanly without delaying UI undo/redo
        const seq = ++restoreSeqRef.current;
        api
          .deleteDrawingsForSymbol(state.symbol)
          .then(async () => {
            if (restoreSeqRef.current !== seq) return;
            for (const d of items) {
              if (restoreSeqRef.current !== seq) return;
              await api.saveDrawing(d).catch(() => {});
            }
          })
          .catch(() => {});
      },
      toggleSingleOverlayLock: (id: string) => {
        const state = useChartStore.getState();
        const target = state.drawingsList.find((d) => d.id === id);
        if (!target) return;
        const nextLocked = !target.locked;
        chart.overrideOverlay({ id, lock: state.drawingsLocked || nextLocked });
        const ov: any = chart.getOverlayById(id);
        if (ov) {
          ov.lock = nextLocked;
          persistOverlay(ov, true);
        }
        if (state.selectedOverlay?.id === id) {
          state.setSelectedOverlay({ ...state.selectedOverlay, locked: nextLocked });
        }
      },
      toggleSingleOverlayVisible: (id: string) => {
        const state = useChartStore.getState();
        const target = state.drawingsList.find((d) => d.id === id);
        if (!target) return;
        const nextVis = !target.visible;
        chart.overrideOverlay({ id, visible: state.drawingsVisible && nextVis });
        const ov: any = chart.getOverlayById(id);
        if (ov) {
          ov.visible = nextVis;
          persistOverlay(ov, true);
        }
      },
      deleteSingleOverlay: (id: string) => {
        const state = useChartStore.getState();
        const target = state.drawingsList.find((d) => d.id === id);
        const liveOv: any = chart.getOverlayById(id);
        if (state.drawingsLocked || target?.locked || liveOv?.lock) {
          state.showToast('info', 'Drawing is locked — unlock it first to delete');
          return;
        }
        state.afterDrawingAlerts([id], () => {
          const st = useChartStore.getState();
          st.pushUndoSnapshot([...st.drawingsList]);
          chart.removeOverlay({ id });
          api.deleteDrawing(id).catch(() => {});
          st.setDrawingsList(st.drawingsList.filter((d) => d.id !== id));
          if (st.selectedOverlay?.id === id) st.setSelectedOverlay(null);
        });
      },
      deleteMultipleOverlays: (ids: string[]) => {
        if (!ids || ids.length === 0) return;
        const state = useChartStore.getState();
        if (state.drawingsLocked) {
          state.showToast('info', 'All drawings are globally locked — unlock them first to delete');
          return;
        }
        const deletable = ids.filter((id) => {
          const item = state.drawingsList.find((d) => d.id === id);
          const liveOv: any = chart.getOverlayById(id);
          return !item?.locked && !liveOv?.lock;
        });
        const skippedCount = ids.length - deletable.length;
        if (deletable.length === 0) {
          state.showToast('info', 'All selected drawings are locked — unlock them first to delete');
          return;
        }
        state.afterDrawingAlerts(deletable, () => {
          const st = useChartStore.getState();
          st.pushUndoSnapshot([...st.drawingsList]);
          const idSet = new Set(deletable);
          for (const id of deletable) {
            chart.removeOverlay({ id });
            api.deleteDrawing(id).catch(() => {});
          }
          st.setDrawingsList(st.drawingsList.filter((d) => !idSet.has(d.id)));
          st.setSelectedOverlay(null);
          st.setSelectedOverlayIds([]);
          st.showToast(
            'info',
            skippedCount > 0
              ? `Deleted ${deletable.length} drawing(s) (skipped ${skippedCount} locked)`
              : `Deleted ${deletable.length} ${deletable.length === 1 ? 'drawing' : 'drawings'}`
          );
        });
      },
      updateMultipleOverlaysStyle: (ids, patch) => {
        if (!ids || ids.length === 0) return;
        const state = useChartStore.getState();
        state.pushUndoSnapshot([...state.drawingsList]);
        for (const id of ids) {
          const ov: any = chart.getOverlayById(id);
          if (!ov) continue;
          const prevLine = ov?.styles?.line || {};
          const nextColor = patch.color ?? prevLine.color ?? COLORS.accent;
          const nextSize = patch.lineWidth ?? prevLine.size ?? 1;
          const nextStyle = patch.lineStyle ?? (prevLine.style === 'dashed' ? 'dashed' : 'solid');
          const overrideObj: any = { id };
          if (patch.color !== undefined || patch.lineWidth !== undefined || patch.lineStyle !== undefined) {
            overrideObj.styles = {
              line: { color: nextColor, size: nextSize, style: nextStyle, dashedValue: [4, 4] },
              polygon: { color: `${nextColor}2e`, borderColor: nextColor, borderSize: nextSize },
              rect: { color: `${nextColor}2e`, borderColor: nextColor, borderSize: nextSize },
            };
          }
          if (patch.opacity !== undefined) {
            const prevExt =
              ov.extendData && typeof ov.extendData === 'object' ? ov.extendData : {};
            overrideObj.extendData = { ...prevExt, opacity: patch.opacity };
          }
          if (patch.locked !== undefined) overrideObj.lock = state.drawingsLocked || patch.locked;
          if (patch.visible !== undefined) overrideObj.visible = state.drawingsVisible && patch.visible;
          chart.overrideOverlay(overrideObj);
          const updated: any = chart.getOverlayById(id);
          if (updated) {
            if (patch.locked !== undefined) updated.lock = patch.locked;
            if (patch.visible !== undefined) updated.visible = patch.visible;
            persistOverlay(updated, false);
          }
        }
      },
      groupOverlays: (ids: string[], customName?: string) => {
        if (!ids || ids.length < 1) return;
        const state = useChartStore.getState();
        state.pushUndoSnapshot([...state.drawingsList]);
        const existingGroups = new Set<string>();
        state.drawingsList.forEach((d) => {
          const gid = (d.extendData as any)?.groupId;
          if (gid) existingGroups.add(gid);
        });
        const groupId = `grp_${Date.now()}`;
        const groupName = customName?.trim() || `Group ${existingGroups.size + 1}`;
        for (const id of ids) {
          const ov: any = chart.getOverlayById(id);
          if (!ov) continue;
          const prevExt =
            ov.extendData && typeof ov.extendData === 'object' ? ov.extendData : {};
          chart.overrideOverlay({
            id,
            extendData: { ...prevExt, groupId, groupName },
          });
          const updated = chart.getOverlayById(id);
          if (updated) persistOverlay(updated, false);
        }
        state.showToast(
          'success',
          `Grouped ${ids.length} ${ids.length === 1 ? 'drawing' : 'drawings'} into "${groupName}"`
        );
      },
      addOverlaysToGroup: (ids: string[], groupId: string, groupName: string) => {
        if (!ids || ids.length === 0 || !groupId) return;
        const state = useChartStore.getState();
        state.pushUndoSnapshot([...state.drawingsList]);
        for (const id of ids) {
          const ov: any = chart.getOverlayById(id);
          if (!ov) continue;
          const prevExt =
            ov.extendData && typeof ov.extendData === 'object' ? ov.extendData : {};
          chart.overrideOverlay({
            id,
            extendData: { ...prevExt, groupId, groupName },
          });
          const updated = chart.getOverlayById(id);
          if (updated) persistOverlay(updated, false);
        }
        state.showToast('success', `Moved ${ids.length} drawing(s) into "${groupName}"`);
      },
      removeOverlayFromGroup: (id: string) => {
        const state = useChartStore.getState();
        const ov: any = chart.getOverlayById(id);
        if (!ov) return;
        const prevExt =
          ov.extendData && typeof ov.extendData === 'object' ? { ...ov.extendData } : {};
        if (!prevExt.groupId) return;
        state.pushUndoSnapshot([...state.drawingsList]);
        delete prevExt.groupId;
        delete prevExt.groupName;
        chart.overrideOverlay({ id, extendData: prevExt });
        const updated = chart.getOverlayById(id);
        if (updated) persistOverlay(updated, false);
        state.showToast('info', 'Removed drawing from group');
      },
      cloneOverlayGroup: (groupId: string) => {
        const state = useChartStore.getState();
        const members = state.drawingsList.filter(
          (d) => (d.extendData as any)?.groupId === groupId
        );
        if (members.length === 0) return;
        state.pushUndoSnapshot([...state.drawingsList]);
        const origName = String((members[0].extendData as any)?.groupName || 'Group');
        const newGroupId = `grp_${Date.now()}`;
        const newGroupName = `${origName} (Copy)`;
        const events = buildOverlayEvents();
        const priceOffset = (state.symbolInfo.point || 0.01) * 15;
        const clonedIds: string[] = [];
        members.forEach((m, idx) => {
          const newId = `${m.name}_${Date.now()}_${idx}`;
          const shiftedPts = (m.points || []).map((p) => ({
            ...p,
            ...(typeof p.dataIndex === 'number' ? { dataIndex: p.dataIndex + 2 } : {}),
            ...(typeof p.value === 'number' ? { value: p.value + priceOffset } : {}),
          }));
          const prevExt =
            m.extendData && typeof m.extendData === 'object'
              ? JSON.parse(JSON.stringify(m.extendData))
              : {};
          chart.createOverlay({
            id: newId,
            name: m.name,
            points: shiftedPts,
            styles: m.styles ? JSON.parse(JSON.stringify(m.styles)) : undefined,
            extendData: { ...prevExt, groupId: newGroupId, groupName: newGroupName },
            lock: false,
            visible: true,
            ...events,
          });
          const created = chart.getOverlayById(newId);
          if (created) {
            persistOverlay(created, false);
            clonedIds.push(newId);
          }
        });
        if (clonedIds.length > 0) {
          state.setSelectedOverlayIds(clonedIds);
        }
        state.showToast('success', `Cloned "${origName}" into "${newGroupName}"`);
      },
      copyOverlayById: (id: string) => {
        const ov: any = chart.getOverlayById(id);
        const item = ov ? serializeOverlay(ov) : null;
        if (!item) return;
        setCopiedClipboard({ type: 'overlay', item });
        useChartStore.getState().showToast('info', `Copied ${item.name} — press Ctrl+V to paste`);
      },
      ungroupOverlays: (ids: string[]) => {
        if (!ids || ids.length === 0) return;
        const state = useChartStore.getState();
        state.pushUndoSnapshot([...state.drawingsList]);
        for (const id of ids) {
          const ov: any = chart.getOverlayById(id);
          if (!ov) continue;
          const prevExt =
            ov.extendData && typeof ov.extendData === 'object' ? { ...ov.extendData } : {};
          delete prevExt.groupId;
          delete prevExt.groupName;
          chart.overrideOverlay({ id, extendData: prevExt });
          const updated = chart.getOverlayById(id);
          if (updated) persistOverlay(updated, false);
        }
        state.showToast('info', 'Ungrouped drawings');
      },
      renameOverlayGroup: (groupId: string, newName: string) => {
        const trimmed = newName.trim();
        if (!groupId || !trimmed) return;
        const state = useChartStore.getState();
        const members = state.drawingsList.filter(
          (d) => (d.extendData as any)?.groupId === groupId
        );
        for (const m of members) {
          const ov: any = chart.getOverlayById(m.id);
          if (!ov) continue;
          const prevExt =
            ov.extendData && typeof ov.extendData === 'object' ? ov.extendData : {};
          chart.overrideOverlay({
            id: m.id,
            extendData: { ...prevExt, groupId, groupName: trimmed },
          });
          const updated = chart.getOverlayById(m.id);
          if (updated) persistOverlay(updated, false);
        }
      },
      selectOverlayById: (id: string) => {
        const ov: any = chart.getOverlayById(id);
        if (!ov) return;
        const lineStyleObj = ov?.styles?.line || {};
        const rawExt = (ov.extendData || {}) as Record<string, any>;
        useChartStore.getState().setSelectedOverlay({
          id: String(ov.id),
          name: String(ov.name),
          color: lineStyleObj.color || COLORS.accent,
          lineWidth: lineStyleObj.size || 1,
          lineStyle: lineStyleObj.style === 'dashed' ? 'dashed' : 'solid',
          locked: Boolean(ov.lock),
          opacity: typeof rawExt.opacity === 'number' ? rawExt.opacity : 1,
          label: String(rawExt.label || ''),
          labelPosition: rawExt.labelPosition || 'top',
        });
      },
      loadMoreDeepHistory: (bars = 5000) => {
        const list = chart.getDataList();
        if (list.length > 0 && list[0]?.timestamp) {
          fetchMoreHistory(list[0].timestamp, bars);
          useChartStore.getState().showToast('info', `Loading ${bars.toLocaleString()} deeper historical bars...`);
        }
      },
      jumpToDate: (dateStr: string) => {
        const targetMs = Date.parse(`${dateStr}T23:59:59Z`);
        if (Number.isNaN(targetMs)) return;
        const state = useChartStore.getState();
        api
          .getCandles(state.symbol, state.timeframe, 3000, targetMs)
          .then((res) => {
            if (res.candles.length === 0) {
              state.showToast('error', `No historical bars available before ${dateStr}`);
              return;
            }
            const transformed = toDisplayCandles(useChartStore.getState().chartType, res.candles, res.digits);
            rawRef.current = [...res.candles];
            chart.applyNewData(transformed, res.has_more);
            state.setCandles(res.candles, res.has_more);
            reprojectDrawingsOnChart(
              chart,
              useChartStore.getState().drawingsList,
              res.candles,
              state.timeframe
            );
            state.showToast('success', `Jumped to ${dateStr} (${res.candles.length} bars loaded)`);
          })
          .catch(() => {});
      },
      zoomInChart: () => {
        try {
          const curSpace = chart.getBarSpace();
          chart.setBarSpace(Math.min(50, Math.max(2, curSpace * 1.25)));
        } catch {}
      },
    });

    const ro = new ResizeObserver(() => {
      chart.resize();
      syncYAxisRef.current();
    });
    ro.observe(el);

    // Double-click on the price axis fits the price range to the bars; on the time axis it resets the zoom
    const onAxisDoubleClick = (e: MouseEvent) => {
      const box = el.getBoundingClientRect();
      const yBox = chart.getSize('candle_pane', 'yAxis' as any);
      const xBox = chart.getSize('x_axis_pane');
      const hit = axisAt(
        e.clientX - box.left,
        e.clientY - box.top,
        { width: box.width, height: box.height },
        { yAxisWidth: yBox?.width ?? 68, xAxisHeight: xBox?.height ?? 28 }
      );
      if (hit === 'price') {
        try {
          const yAxisComp = (chart as any)._candlePane?.getAxisComponent?.();
          yAxisComp?.setAutoCalcTickFlag?.(true);
          (chart as any).adjustPaneViewport?.(false, true, true, true);
          useChartStore.getState().setAutoScale(true);
          useChartStore.getState().setPaneScale(paneId, { lock: false });
          syncYAxisRef.current();
        } catch {}
      } else if (hit === 'time') {
        chart.setBarSpace(8);
        chart.scrollToRealTime();
      }
    };
    el.addEventListener('dblclick', onAxisDoubleClick);

    return () => {
      el.removeEventListener('dblclick', onAxisDoubleClick);
      if (useChartStore.getState().activePaneId === paneId) {
        setOverlayPixelConverter(null);
        setOverlayFromPixelConverter(null);
      }
      setOverlayShiftPressed(false);
      offCrosshairSync();
      offViewSync();
      ro.disconnect();
      mountedIndicatorsRef.current.forEach((m) => m.pineName && unmountPine(m.pineName));
      mountedIndicatorsRef.current.clear();
      dispose(el);
      chartRef.current = null;
    };
  }, [buildOverlayEvents, persistOverlay, registerBridge, transformForChartType]);

  useEffect(() => {
    if (isActive) bindPixelConvertersRef.current();
  }, [isActive]);

  // Turning crosshair sync off (or leaving the layout) clears the line the other panes drew
  useEffect(() => {
    if (!syncFlagsRef.current.crosshair && syncLineRef.current) syncLineRef.current.style.display = 'none';
  }, [layoutMode, paneSync.crosshair]);

  // 2. Apply Chart Settings + Chart Type + Log Scale + Timezone
  useEffect(() => {
    chartRef.current?.setPriceVolumePrecision(
      displayDigits(chartSettings.pricePrecision, symbolInfo.digits ?? 2),
      0
    );
  }, [chartSettings.pricePrecision, symbolInfo.digits]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const scaleKey = `${scale.mode}|${scale.invert}`;
    const scaleChanged = prevScaleRef.current !== scaleKey;
    prevScaleRef.current = scaleKey;
    const freeMoveSnap = !scaleChanged ? getYAxisFreeMoveSnapshot(chart) : null;

    const mappedCandleType = klineTypeFor(chartType);

    // The types the library has no style for are drawn by an indicator over an invisible candle series
    seriesStyle.type = chartType;
    seriesStyle.up = chartSettings.bullBodyColor;
    seriesStyle.down = chartSettings.bearBodyColor;
    seriesStyle.line = COLORS.accent;
    const hasSeries = !!chart.getIndicatorByPaneId('candle_pane', SERIES_INDICATOR);
    if (CUSTOM_SERIES.has(chartType) && !hasSeries) {
      chart.createIndicator(
        { name: SERIES_INDICATOR, styles: { tooltip: { showRule: 'none' } } as any },
        true,
        { id: 'candle_pane' }
      );
    } else if (!CUSTOM_SERIES.has(chartType) && hasSeries) {
      chart.removeIndicator('candle_pane', SERIES_INDICATOR);
    }

    const curCandles = useChartStore.getState().candles;
    const lastClose = curCandles.length > 0 ? curCandles[curCandles.length - 1].close : 0;
    const firstOpen = curCandles.length > 0 ? curCandles[0].open : 0;
    const baselineColor = lastClose >= firstOpen ? chartSettings.bullBodyColor : chartSettings.bearBodyColor;
    const hairline = toHairlineSize(1);

    chart.setStyles({
      grid: {
        show: chartSettings.showGridHoriz || chartSettings.showGridVert,
        horizontal: {
          show: chartSettings.showGridHoriz,
          size: hairline,
          color: chartSettings.gridHorizColor,
          style: 'solid' as any,
        },
        vertical: {
          show: chartSettings.showGridVert,
          size: hairline,
          color: chartSettings.gridVertColor,
          style: 'solid' as any,
        },
      },
      candle: {
        type: mappedCandleType as any,
        bar: candleBarStyle(chartSettings, CUSTOM_SERIES.has(chartType)),
        area: {
          lineSize: 2,
          lineColor: chartType === 'baseline' ? baselineColor : COLORS.accent,
          backgroundColor:
            chartType === 'line'
              ? [
                  { offset: 0, color: 'transparent' },
                  { offset: 1, color: 'transparent' },
                ]
              : chartType === 'baseline'
              ? [
                  { offset: 0, color: `${baselineColor}33` },
                  { offset: 1, color: `${baselineColor}05` },
                ]
              : [
                  { offset: 0, color: 'rgba(41, 98, 255, 0.28)' },
                  { offset: 1, color: 'rgba(41, 98, 255, 0.02)' },
                ],
        },
        priceMark: {
          show: true,
          high: {
            show: chartSettings.showHighLowMarks,
            color: chartSettings.highLowColor,
            textSize: 10,
          },
          low: {
            show: chartSettings.showHighLowMarks,
            color: chartSettings.highLowColor,
            textSize: 10,
          },
          last: {
            show: chartSettings.showLastPriceLine,
            upColor: chartSettings.bullBodyColor,
            downColor: chartSettings.bearBodyColor,
            noChangeColor: COLORS.muted,
            line: {
              show: chartSettings.showLastPriceLine,
              style: 'dashed' as any,
              dashedValue: [4, 4],
              size: hairline,
            },
            text: {
              show: false,
            },
          },
        },
        tooltip: { showRule: 'none' as any },
      },
      xAxis: {
        axisLine: { show: true, color: tokenHex('line'), size: 1 },
        tickText: {
          color: tokenHex('muted'),
          size: Math.round(11 * (chartSettings.uiScale || 1)),
          family: 'Trebuchet MS, sans-serif',
        },
        tickLine: { show: true, size: 1, length: 3, color: tokenHex('line') },
      },
      yAxis: {
        type: (scale.mode === 'log'
          ? 'log'
          : scale.mode === 'percent' || scale.mode === 'indexed' || comparing
          ? 'percentage'
          : 'normal') as any,
        reverse: scale.invert,
        axisLine: { show: true, color: tokenHex('line'), size: 1 },
        tickText: {
          color: tokenHex('muted'),
          size: Math.round(11 * (chartSettings.uiScale || 1)),
          family: 'JetBrains Mono, monospace',
        },
        tickLine: { show: true, size: 1, length: 3, color: tokenHex('line') },
      },
      crosshair: {
        show: true,
        horizontal: {
          show: chartSettings.crosshairMode !== 'arrow',
          line: {
            show: chartSettings.crosshairMode === 'cross',
            style: 'dashed' as any,
            dashedValue: [4, 4],
            size: hairline,
            color: chartSettings.crosshairColor,
          },
          text: {
            show: true,
            color: COLORS.white,
            size: Math.round(11 * (chartSettings.uiScale || 1)),
            backgroundColor: COLORS.accent,
            borderColor: COLORS.accent,
          },
        },
        vertical: {
          show: chartSettings.crosshairMode !== 'arrow',
          line: {
            show: chartSettings.crosshairMode === 'cross',
            style: 'dashed' as any,
            dashedValue: [4, 4],
            size: hairline,
            color: chartSettings.crosshairColor,
          },
          text: {
            show: true,
            color: COLORS.white,
            size: Math.round(11 * (chartSettings.uiScale || 1)),
            backgroundColor: COLORS.accent,
            borderColor: COLORS.accent,
          },
        },
      },
      separator: {
        size: 1,
        color: tokenHex('line'),
        fill: true,
        activeBackgroundColor: 'rgba(41, 98, 255, 0.25)',
      },
      overlay: {
        line: { color: COLORS.accent, size: hairline },
        rect: { color: 'rgba(41, 98, 255, 0.18)', borderColor: COLORS.accent, borderSize: hairline },
        polygon: { color: 'rgba(41, 98, 255, 0.18)', borderColor: COLORS.accent, borderSize: hairline },
        point: {
          color: tokenHex('panel'),
          borderColor: COLORS.accent,
          borderSize: 2,
          radius: 5,
          activeColor: COLORS.white,
          activeBorderColor: COLORS.accent,
          activeBorderSize: 2,
          activeRadius: 6,
        },
        text: {
          color: tokenHex('fg'),
          size: 11,
          family: 'Trebuchet MS, sans-serif',
          backgroundColor: 'transparent',
          borderColor: 'transparent',
          borderSize: 0,
          paddingLeft: 0,
          paddingRight: 0,
          paddingTop: 0,
          paddingBottom: 0,
        },
      },
    } as any);
    // The indexed scale writes its own tick labels; the others use the library's
    chart.setPaneOptions({ id: 'candle_pane', axisOptions: { name: scale.mode === 'indexed' ? INDEXED_AXIS : 'default' } });

    if (freeMoveSnap?.isFreeMove) {
      restoreYAxisFreeMoveSnapshot(chart, freeMoveSnap);
    }

    try {
      chart.setTimezone(timezone);
    } catch {}
  }, [chartSettings, chartType, scale.mode, scale.invert, timezone, comparing]);

  // Symbols laid over this chart: loaded at the chart's interval and drawn as lines on a percent scale
  const compareKey = compareList.join(',');
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    let cancelled = false;
    COMPARE_INDICATORS.forEach((name, i) => {
      if (!compareList[i] && chart.getIndicatorByPaneId('candle_pane', name)) chart.removeIndicator('candle_pane', name);
    });
    compareList.forEach((sym, i) => {
      api
        .getCandles(sym, timeframe, 1500)
        .then((res) => {
          if (cancelled || !chartRef.current) return;
          const name = COMPARE_INDICATORS[i];
          const anchor = viewAnchor(chart);
          compareAnchorRef.current = anchor;
          const spec: any = {
            name,
            calcParams: [anchor],
            extendData: { candles: res.candles },
            styles: {
              lines: [{ color: COMPARE_COLORS[i], size: 2, style: 'solid', smooth: false, dashedValue: [2, 2] }],
            },
          };
          if (chart.getIndicatorByPaneId('candle_pane', name)) chart.overrideIndicator(spec, 'candle_pane');
          else chart.createIndicator(spec, true, { id: 'candle_pane' });
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareKey, timeframe, symbol]);

  // Re-apply data when toggling Heikin Ashi on/off
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || candles.length === 0) return;
    const raw = rawRef.current.length > 0 ? rawRef.current : candles;
    chart.applyNewData(transformForChartType(raw), useChartStore.getState().hasMoreHistory);
    const st = useChartStore.getState();
    reprojectDrawingsOnChart(chart, st.drawingsList, candles, st.timeframe);
  }, [chartType, transformForChartType]);

  // 3. Load candles when symbol, timeframe, or symbolReloadNonce changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    // During active Bar Replay, timeframe switches are handled lookahead-free by reloadReplayForTimeframe
    if (useChartStore.getState().replay.isActive) return;
    let cancelled = false;
    // A new symbol or interval is a new view: the measure of the old one goes (Issue #59)
    dismissMeasure(chart, measureRef);

    setLoadingCandles(true);
    setLoadError(null);
    api
      .getCandles(symbol, timeframe, 1500)
      .then((res) => {
        if (cancelled) return;
        if (res.candles.length === 0) setLoadError('The server has no candles for this symbol and interval.');
        if (res.symbol && res.symbol !== symbol) {
          syncResolvedSymbol(res.symbol);
        }
        setSymbolInfo(symbolInfoFrom(useChartStore.getState().symbolInfo, res));
        if (useChartStore.getState().symbolInfo.description === res.symbol) {
          // No name yet (a pane that opened on its own symbol): ask the symbol list once
          api
            .getSymbols(res.symbol)
            .then((list) => {
              const hit = list.find((s) => s.symbol === res.symbol);
              const now = useChartStore.getState().symbolInfo;
              if (hit && now.symbol === hit.symbol) setSymbolInfo({ ...now, description: hit.description, category: hit.category });
            })
            .catch(() => {});
        }
        chart.setPriceVolumePrecision(
          displayDigits(useChartStore.getState().chartSettings.pricePrecision, res.digits),
          0
        );
        rawRef.current = [...res.candles];
        const displayCandles = toDisplayCandles(useChartStore.getState().chartType, res.candles, res.digits);
        chart.applyNewData(displayCandles, res.has_more);
        setCandles(res.candles, res.has_more);
        reprojectDrawingsOnChart(
          chart,
          useChartStore.getState().drawingsList,
          res.candles,
          timeframe
        );
        if (isPrimary) marketWs.subscribe(res.symbol || symbol, timeframe);
        window.requestAnimationFrame(() => syncYAxisRef.current());
      })
      .catch((err) => {
        console.error('Failed to load candles:', err);
        if (!cancelled) setLoadError(err?.message || 'The server did not answer.');
      })
      .finally(() => {
        if (!cancelled) setLoadingCandles(false);
      });

    return () => {
      cancelled = true;
    };
  }, [symbol, timeframe, symbolReloadNonce, setCandles, setLoadingCandles, setSymbolInfo, syncResolvedSymbol]);

  // 4. Load saved drawings when symbol changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    let cancelled = false;

    chart.removeOverlay();
    setSelectedOverlay(null);

    api
      .getDrawings(symbol)
      .then((drawings) => {
        if (cancelled) return;
        const st = useChartStore.getState();
        setDrawingsList(drawings);
        const events = buildOverlayEvents();
        const activeCandles = (chart.getDataList() as Candle[]) || st.candles;
        drawings.forEach((d, idx) => {
          try {
            const pts = resolvePointsForChart(d.points, activeCandles, st.timeframe);
            chart.createOverlay({
              id: d.id,
              name: d.name,
              points: pts,
              styles: d.styles,
              extendData: d.extendData,
              lock: st.drawingsLocked || d.locked,
              visible: st.drawingsVisible && d.visible !== false,
              zLevel: d.sort_order ?? idx + 1,
              ...events,
            });
          } catch {}
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [symbol, buildOverlayEvents, setDrawingsList, setSelectedOverlay]);

  // 5. WebSocket tick and trade state (price alerts are checked in services/alertWatcher.ts)
  useEffect(() => {
    // The connection status and the account feed are global: the main chart reports them for every pane
    const offStatus = isPrimary ? marketWs.onStatus((connected) => setWsConnected(connected)) : () => {};
    const offTrade = isPrimary ? marketWs.onTradeState((payload) => setTradeState(payload)) : () => {};
    const offTick = marketWs.onTick((tick) => {
      const state = useChartStore.getState();

      if (state.replay.isActive) return;
      if (tick.symbol !== state.symbol || tick.tf !== state.timeframe) return;

      setLiveTick(tick);
      if (tick.candle && chartRef.current) {
        feedLiveRef.current(tick.candle);
        syncYAxisRef.current();
      }
    });
    return () => {
      offStatus();
      offTrade();
      offTick();
    };
  }, [isPrimary, setLiveTick, setTradeState, setWsConnected]);

  // 6. Visualize Bid/Ask Lines on Canvas (Positions, Pending Orders & Draggable Price Alerts are rendered by InteractiveTradeLayer)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    chart.removeOverlay({ name: 'tradePositionLine' });
    chart.removeOverlay({ name: 'priceAlertLine' });
    chart.removeOverlay({ id: 'sys_bid_line' });
    chart.removeOverlay({ id: 'sys_ask_line' });

    const d = symbolInfo.digits ?? 2;

    // Bid / Ask horizontal lines
    if (chartSettings.showBidAskLines && !replay.isActive && liveTick) {
      if (typeof liveTick.bid === 'number' && liveTick.bid > 0) {
        chart.createOverlay({
          id: 'sys_bid_line',
          name: 'bidAskLine',
          lock: true,
          onRightClick: () => true,
          points: [{ value: liveTick.bid }],
          extendData: {
            color: chartSettings.bidLineColor,
            label: `BID ${liveTick.bid.toFixed(d)}`,
            dashed: true,
          },
        });
      }
      if (typeof liveTick.ask === 'number' && liveTick.ask > 0) {
        chart.createOverlay({
          id: 'sys_ask_line',
          name: 'bidAskLine',
          lock: true,
          onRightClick: () => true,
          points: [{ value: liveTick.ask }],
          extendData: {
            color: chartSettings.askLineColor,
            label: `ASK ${liveTick.ask.toFixed(d)}`,
            dashed: true,
          },
        });
      }
    }
  }, [
    symbol,
    symbolInfo.digits,
    liveTick,
    replay.isActive,
    chartSettings.showBidAskLines,
    chartSettings.bidLineColor,
    chartSettings.askLineColor,
  ]);

  // Keep dynamic Y-Axis tags synced on settings / replay / candle changes
  useEffect(() => {
    window.requestAnimationFrame(() => syncYAxisRef.current());
  }, [candles.length, liveTick, chartSettings, replay.isActive, replay.cutIndex]);

  // 7. Activate Drawing Tool when selected (only in the active pane of a multi-chart layout)
  const activePaneId = useChartStore((s) => s.activePaneId);
  const isPaneFocused = layoutMode === '1' || activePaneId === paneId;

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (inProgressOverlayIdRef.current) {
      try {
        chart.removeOverlay({ id: inProgressOverlayIdRef.current });
      } catch {}
      inProgressOverlayIdRef.current = null;
    }
    if (!activeTool || !isPaneFocused) return;
    // Issue #39: Long/Short position tools place a complete overlay on chart click —
    // no in-progress overlay is pre-created for them.
    if (activeTool === 'riskRewardLong' || activeTool === 'riskRewardShort') return;

    const cur = useChartStore.getState();
    const events = buildOverlayEvents();
    const effectiveMagnet = cur.ctrlMagnetPressed ? 'strong_magnet' : cur.magnetMode;
    const createdId = chart.createOverlay({
      name: activeTool,
      mode: effectiveMagnet as any,
      lock: cur.drawingsLocked,
      visible: cur.drawingsVisible,
      ...buildSavedToolDefault(activeTool),
      ...(activeTool === 'iconStamp' ? { extendData: { iconGlyph: cur.activeIconGlyph } } : {}),
      ...events,
    });
    inProgressOverlayIdRef.current = typeof createdId === 'string' ? createdId : null;
  }, [activeTool, isPaneFocused, buildOverlayEvents]);

  // 7b. Cross-pane live drawing sync: if another pane modifies drawingsBySymbol[symbol], mirror the changes here
  const primarySymDrawings = useChartStore((s) => s.drawingsBySymbol[s.symbol]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !primarySymDrawings) return;
    if (layoutMode === '1' || activePaneId === paneId) return;
    const st = useChartStore.getState();
    const events = buildOverlayEvents();
    const existingIds = new Set(primarySymDrawings.map((d) => d.id));
    // Remove overlays deleted from another pane
    try {
      const allOvs: any[] =
        (chart as any)._chartStore?.getOverlayStore?.()?.getInstances?.('candle_pane') || [];
      for (const ov of allOvs) {
        const oid = String(ov.id);
        if (!isSystemOverlay(oid, String(ov.name)) && !existingIds.has(oid)) {
          chart.removeOverlay({ id: oid });
        }
      }
    } catch {}
    const activeCandles = (chart.getDataList() as Candle[]) || st.candles;
    primarySymDrawings.forEach((d, idx) => {
      const pts = resolvePointsForChart(d.points, activeCandles, st.timeframe);
      const curOv = chart.getOverlayById(d.id);
      if (curOv) {
        chart.overrideOverlay({
          id: d.id,
          points: pts,
          styles: d.styles,
          extendData: d.extendData,
          lock: st.drawingsLocked || Boolean(d.locked),
          visible: st.drawingsVisible && d.visible !== false,
        });
      } else {
        try {
          chart.createOverlay({
            id: d.id,
            name: d.name,
            points: pts,
            styles: d.styles,
            extendData: d.extendData,
            lock: st.drawingsLocked || Boolean(d.locked),
            visible: st.drawingsVisible && d.visible !== false,
            zLevel: d.sort_order ?? idx + 1,
            ...events,
          });
        } catch {}
      }
    });
  }, [primarySymDrawings, layoutMode, activePaneId, buildOverlayEvents]);

  // 8. Sync global drawings lock / visibility / magnet WITHOUT clobbering individual drawing lock/visible states (Issue #8)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const effectiveMagnet = ctrlMagnetPressed ? 'strong_magnet' : magnetMode;
    const list = useChartStore.getState().drawingsList;
    for (const d of list) {
      try {
        chart.overrideOverlay({
          id: d.id,
          lock: drawingsLocked || Boolean(d.locked),
          visible: drawingsVisible && d.visible !== false,
          mode: effectiveMagnet as any,
        });
      } catch {}
    }
    if (inProgressOverlayIdRef.current) {
      try {
        chart.overrideOverlay({
          id: inProgressOverlayIdRef.current,
          mode: effectiveMagnet as any,
        });
      } catch {}
    }
  }, [drawingsLocked, drawingsVisible, magnetMode, ctrlMagnetPressed]);

  // 9. Sync Active Indicators (supports re-compile revision, overlay<->subpane switches & force_overlay companion)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const mounted = mountedIndicatorsRef.current;
    const activeMap = new Map(activeIndicators.map((i) => [i.id, i]));

    const unmountEntry = (
      id: string,
      info: { name: string; paneId: string; hasCompanionOverlay?: boolean; companionName?: string; pineName?: string }
    ) => {
      try {
        chart.removeIndicator(info.paneId, info.name);
      } catch {}
      if (info.hasCompanionOverlay && info.companionName) {
        try {
          chart.removeIndicator('candle_pane', info.companionName);
        } catch {}
      }
      if (info.pineName) unmountPine(info.pineName);
      mounted.delete(id);
    };

    for (const [id, info] of mounted.entries()) {
      const target = activeMap.get(id);
      if (
        !target ||
        !target.visible ||
        target.isMain !== info.isMain ||
        target.revision !== info.revision ||
        Boolean(info.hasCompanionOverlay) !== (!target.isMain && hasPineForceOverlay(target.name))
      ) {
        unmountEntry(id, info);
      }
    }

    for (const ind of activeIndicators) {
      if (!ind.visible) continue;
      const existing = mounted.get(ind.id);
      const needsCompanion = !ind.isMain && hasPineForceOverlay(ind.name);
      if (!existing) {
        // A saved Pine script gets a klinecharts indicator of its own per copy; built-in indicators keep their name
        const pine = mountPine(ind.name);
        const name = pine?.name ?? ind.name;
        if (pine) {
          // a tick that came while the script's last result was fresh is calculated later; the chart takes the same candle again to draw it
          setPineRedrawer(pine.name, () => {
            try {
              const list = chart.getDataList();
              const last = list[list.length - 1];
              if (last) chart.updateData(last);
            } catch {}
          });
        }
        if (ind.isMain) {
          chart.createIndicator(
            {
              name,
              calcParams: ind.calcParams as any[],
              styles: { tooltip: { showRule: 'none' } } as any,
            },
            true,
            { id: 'candle_pane' }
          );
          mounted.set(ind.id, {
            name,
            paneId: 'candle_pane',
            visible: true,
            isMain: true,
            revision: ind.revision,
            pineName: pine?.name,
          });
        } else {
          const paneId = chart.createIndicator(
            { name, calcParams: ind.calcParams as any[] },
            false,
            { height: 110, dragEnabled: true }
          );
          const companionName = pine?.mainName;
          if (needsCompanion && companionName) {
            try {
              chart.createIndicator(
                {
                  name: companionName,
                  calcParams: ind.calcParams as any[],
                  styles: { tooltip: { showRule: 'none' } } as any,
                },
                true,
                { id: 'candle_pane' }
              );
            } catch {}
          }
          if (paneId) {
            mounted.set(ind.id, {
              name,
              paneId,
              visible: true,
              isMain: false,
              revision: ind.revision,
              hasCompanionOverlay: needsCompanion,
              companionName,
              pineName: pine?.name,
            });
          } else if (pine) unmountPine(pine.name);
        }
      } else {
        // Keep calcParams synced when editing inputs of an already-mounted indicator
        try {
          chart.overrideIndicator(
            {
              name: existing.name,
              calcParams: ind.calcParams as any[],
              ...(ind.isMain ? { styles: { tooltip: { showRule: 'none' } } as any } : {}),
            },
            existing.paneId
          );
          if (existing.hasCompanionOverlay && existing.companionName) {
            chart.overrideIndicator(
              {
                name: existing.companionName,
                calcParams: ind.calcParams as any[],
                styles: { tooltip: { showRule: 'none' } } as any,
              },
              'candle_pane'
            );
          }
        } catch {}
      }
    }
  }, [activeIndicators]);

  // 10. Countdown to Bar Close Timer & Sync Active Timeframe for Overlay Visibility
  useEffect(() => {
    if (isActive) setOverlayActiveTimeframe(timeframe);
    if (chartRef.current) {
      // Trigger KLineCharts to re-evaluate overlay createPointFigures for per-timeframe visibility
      for (const d of useChartStore.getState().drawingsList) {
        try {
          chartRef.current.overrideOverlay({ id: d.id });
        } catch {}
      }
    }
    const updateCountdown = () => {
      const tfSec = getTimeframeSeconds(timeframe);
      const nowSec = Math.floor(Date.now() / 1000);
      const remaining = tfSec - (nowSec % tfSec);
      setCountdown(formatCountdown(remaining));
    };
    updateCountdown();
    const t = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(t);
  }, [timeframe, isActive]);

  // 10b. Sync Locked Vertical Cursor Line by Time
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.removeOverlay({ id: 'sys_locked_cursor' });
    if (lockedCursorTs !== null) {
      chart.createOverlay({
        id: 'sys_locked_cursor',
        name: 'verticalStraightLine',
        lock: true,
        onRightClick: () => true,
        points: [{ timestamp: lockedCursorTs }],
        styles: {
          line: {
            color: COLORS.accent,
            size: 1,
            style: 'dashed' as any,
            dashedValue: [4, 4],
          },
        },
      });
    }
  }, [lockedCursorTs, symbol, timeframe, candles.length]);

  const handleCopyPrice = useCallback((price: number) => {
    const st = useChartStore.getState();
    const d = st.symbolInfo.digits ?? 2;
    const text = price.toFixed(d);
    try {
      navigator.clipboard?.writeText(text).catch(() => {});
    } catch {}
    setCopiedClipboard({ type: 'price', price });
    st.showToast('info', `Copied price ${text}`);
  }, []);

  const handlePasteFromClipboard = useCallback(
    (targetPrice: number, targetTs: number | null, targetIdx: number | null) => {
      const chart = chartRef.current;
      if (!chart || !copiedClipboard) return;
      const st = useChartStore.getState();

      if (copiedClipboard.type === 'price') {
        const newId = `hline_${Date.now()}`;
        chart.createOverlay({
          id: newId,
          name: 'horizontalStraightLine',
          points: [{ value: copiedClipboard.price }],
          styles: { line: { color: COLORS.accent, size: 1.5 } },
          ...buildOverlayEvents(),
        });
        const ov = chart.getOverlayById(newId);
        if (ov) persistOverlay(ov, true);
        st.showToast('success', `Pasted horizontal line @ ${copiedClipboard.price}`);
        return;
      }

      const src = copiedClipboard.item;
      const srcPts = src.points || [];
      if (srcPts.length === 0) return;

      const baseVal = srcPts[0].value ?? targetPrice;
      const deltaVal = targetPrice - baseVal;
      const baseTs = srcPts[0].timestamp;
      const deltaTs = baseTs && targetTs ? targetTs - baseTs : 0;
      const baseIdx = srcPts[0].dataIndex;
      const deltaIdx =
        typeof baseIdx === 'number' && typeof targetIdx === 'number' ? targetIdx - baseIdx : 0;

      const shiftedPts = srcPts.map((p) => ({
        ...(p.timestamp !== undefined ? { timestamp: p.timestamp + deltaTs } : {}),
        ...(typeof p.dataIndex === 'number' ? { dataIndex: p.dataIndex + deltaIdx } : {}),
        ...(typeof p.value === 'number' ? { value: p.value + deltaVal } : {}),
      }));

      const newId = `${src.name}_${Date.now()}`;
      chart.createOverlay({
        id: newId,
        name: src.name,
        points: shiftedPts,
        styles: src.styles ? JSON.parse(JSON.stringify(src.styles)) : undefined,
        extendData: src.extendData ? JSON.parse(JSON.stringify(src.extendData)) : undefined,
        lock: false,
        visible: true,
        ...buildOverlayEvents(),
      });
      const ov = chart.getOverlayById(newId);
      if (ov) persistOverlay(ov, true);
      st.showToast('success', `Pasted ${src.name}`);
    },
    [buildOverlayEvents, copiedClipboard, persistOverlay]
  );

  // 11. Hold Ctrl for Temporary Strong Magnet + Context Menu & Drawing Shortcuts + Esc to Cancel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Every pane listens, but only the active one acts on a key
      if (useChartStore.getState().activePaneId !== paneId) return;
      if (e.key === 'Control' && !e.repeat) {
        setCtrlMagnetPressed(true);
      }
      if (e.key === 'Shift') {
        setOverlayShiftPressed(true);
        // Shift then click twice measures, with no tool picked first
        const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '');
        const st = useChartStore.getState();
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typing && pointerInsideRef.current && !st.activeTool) {
          quickMeasureRef.current = true;
          st.setActiveTool('rulerMeasure');
        }
      }

      const target = e.target as HTMLElement | null;
      const isInputFocused =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const getCursorOrLastPrice = () => {
        const st = useChartStore.getState();
        if (hoverCursor && Number.isFinite(hoverCursor.price)) return hoverCursor.price;
        if (!st.replay.isActive && st.liveTick?.bid) return st.liveTick.bid;
        return st.candles.length > 0 ? st.candles[st.candles.length - 1].close : 0;
      };

      // Ctrl + C / V / G (undo and redo are handled once, in App.tsx)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !isInputFocused) {
        const key = e.key.toLowerCase();
        if (key === 'g') {
          const st = useChartStore.getState();
          if (e.shiftKey) {
            if (st.selectedOverlayIds.length > 0) {
              e.preventDefault();
              st.bridge.ungroupOverlays?.(st.selectedOverlayIds);
              return;
            }
          } else if (st.selectedOverlayIds.length > 1) {
            e.preventDefault();
            st.bridge.groupOverlays?.(st.selectedOverlayIds);
            return;
          }
        }
        if (key === 'c') {
          const st = useChartStore.getState();
          if (st.selectedOverlay && chartRef.current) {
            const ov = chartRef.current.getOverlayById(st.selectedOverlay.id);
            const serialized = serializeOverlay(ov);
            if (serialized) {
              e.preventDefault();
              setCopiedClipboard({ type: 'overlay', item: serialized });
              st.showToast('info', `Copied ${serialized.name}`);
              return;
            }
          }
        }
        if (key === 'v' && copiedClipboard) {
          e.preventDefault();
          const p = getCursorOrLastPrice();
          const st = useChartStore.getState();
          const lastCandle = st.candles[st.candles.length - 1];
          handlePasteFromClipboard(p, lastCandle?.timestamp ?? null, st.candles.length - 1);
          return;
        }
      }

      // Shift + T -> Open Order Ticket Modal at cursor price
      if (e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !isInputFocused) {
        if (e.key.toLowerCase() === 't') {
          e.preventDefault();
          const p = getCursorOrLastPrice();
          if (p > 0) setOrderDialogPrice(p);
          return;
        }
      }

      const action = isInputFocused ? null : matchShortcut(e);
      if (action) {
        const st = useChartStore.getState();
        const tool = TOOL_SHORTCUTS[action];
        if (tool) {
          e.preventDefault();
          st.setActiveTool(tool);
          return;
        }
        const scale = st.paneScale[paneId] ?? DEFAULT_PANE_SCALE;
        switch (action) {
          case 'view.reset':
            e.preventDefault();
            st.bridge.resetChartScale?.();
            return;
          case 'scale.log':
            e.preventDefault();
            st.setPaneScale(paneId, { mode: scale.mode === 'log' ? 'normal' : 'log' });
            return;
          case 'scale.percent':
            e.preventDefault();
            st.setPaneScale(paneId, { mode: scale.mode === 'percent' ? 'normal' : 'percent' });
            return;
          case 'scale.invert':
            e.preventDefault();
            st.setPaneScale(paneId, { invert: !scale.invert });
            return;
          case 'view.goto':
            e.preventDefault();
            st.setGoToOpen(true);
            return;
          case 'watchlist.add':
            e.preventDefault();
            if (st.watchlistSymbols.includes(st.symbol)) {
              st.showToast('info', `${st.symbol} is already in the watchlist`);
            } else {
              st.addWatchlistSymbol(st.symbol);
              st.showToast('success', `Added ${st.symbol} to the watchlist`);
            }
            return;
          case 'pan.left':
          case 'pan.right': {
            // Arrow keys belong to a dialog while one is open
            if (document.querySelector('dialog[open]') || !chartRef.current) return;
            e.preventDefault();
            const step = chartRef.current.getBarSpace() * (e.shiftKey ? 10 : 1);
            chartRef.current.scrollByDistance(action === 'pan.left' ? step : -step);
            return;
          }
          case 'alert.cursor': {
            e.preventDefault();
            const d = st.symbolInfo.digits ?? 2;
            const p = Number(getCursorOrLastPrice().toFixed(d));
            const curP =
              !st.replay.isActive && st.liveTick?.bid
                ? st.liveTick.bid
                : st.candles[st.candles.length - 1]?.close ?? p;
            if (p > 0) {
              st.addAlert({
                id: `alert_${Date.now()}`,
                symbol: st.symbol,
                price: p,
                condition: p >= curP ? 'CROSSING_UP' : 'CROSSING_DOWN',
                note: `Alert @ ${p.toFixed(d)}`,
                active: true,
                triggered: false,
              });
              st.showToast('success', `Alert added on ${st.symbol} @ ${p.toFixed(d)}`);
            }
            return;
          }
          case 'order.sellLimit':
          case 'order.buyLimit': {
            e.preventDefault();
            const p = Number(getCursorOrLastPrice().toFixed(st.symbolInfo.digits ?? 2));
            if (p > 0) {
              const side = action === 'order.sellLimit' ? 'SELL' : 'BUY';
              if (st.replay.isActive) {
                st.placePaperOrder({ side, order_mode: 'PENDING', entry_price: p, volume: st.defaultLot });
              } else {
                st.executeOrder({
                  symbol: st.symbol,
                  side,
                  order_mode: 'PENDING',
                  entry_price: p,
                  volume: st.defaultLot,
                  comment: 'Shortcut order',
                });
              }
            }
            return;
          }
        }
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (isInputFocused) return;

        const st = useChartStore.getState();
        const anyModalOpen =
          Boolean(st.drawingSettingsOverlayId) ||
          st.symbolModalOpen ||
          st.indicatorsModalOpen ||
          st.chartSettingsModalOpen ||
          st.accountModalOpen ||
          st.backtestModalOpen ||
          st.analyticsHubOpen ||
          orderDialogPrice !== null ||
          tableViewOpen;
        if (anyModalOpen) return;

        if (st.selectedOverlayIds.length > 1) {
          e.preventDefault();
          st.bridge.deleteMultipleOverlays?.(st.selectedOverlayIds);
          return;
        }
        if (st.selectedOverlay) {
          e.preventDefault();
          st.bridge.deleteSelectedOverlay?.();
          return;
        }
        // No drawing is selected: the measure on the chart goes (Issue #59)
        if (dismissMeasure(chartRef.current, measureRef)) {
          e.preventDefault();
          return;
        }
      }
      if (e.key === 'Escape') {
        if (marqueeRef.current) {
          marqueeRef.current = null;
          setMarqueeBox(null);
          const prev = preMarqueeSelectionRef.current;
          useChartStore.getState().setSelectedOverlay(prev.selectedOverlay);
          useChartStore.getState().setSelectedOverlayIds(prev.selectedOverlayIds);
          return;
        }
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (orderDialogPrice !== null) {
          setOrderDialogPrice(null);
          return;
        }
        if (tableViewOpen) {
          setTableViewOpen(false);
          return;
        }
        if (dragActiveRef.current && cancelDragRef.current) {
          cancelDragRef.current();
          return;
        }
        if (pickMode) {
          setPickMode(null);
          return;
        }
        if (selectedTradeKey || posEditor) {
          setSelectedTradeKey(null);
          setPosEditor(null);
          return;
        }
        if (useChartStore.getState().activeTool || inProgressOverlayIdRef.current) {
          finalizeOrCancelInProgressPath();
        } else if (!isInputFocused && !document.querySelector('dialog[open]')) {
          // Nothing else wanted the key: the measure goes (Issue #59)
          dismissMeasure(chartRef.current, measureRef);
        }
      }
      if (e.key === 'Enter' && !isInputFocused) {
        if (useChartStore.getState().activeTool === 'pathTool' && inProgressOverlayIdRef.current) {
          e.preventDefault();
          finalizeOrCancelInProgressPath();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control') {
        setCtrlMagnetPressed(false);
      }
      if (e.key === 'Shift') {
        setOverlayShiftPressed(false);
        endQuickMeasure();
      }
    };
    const endQuickMeasure = () => {
      if (!quickMeasureRef.current) return;
      quickMeasureRef.current = false;
      const st = useChartStore.getState();
      // A measure already started carries on to its second click
      if (st.activeTool === 'rulerMeasure' && !inProgressOverlayIdRef.current) st.setActiveTool(null);
    };
    const onBlur = () => {
      setCtrlMagnetPressed(false);
      setOverlayShiftPressed(false);
      endQuickMeasure();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    cancelActiveDrawingTool,
    finalizeOrCancelInProgressPath,
    contextMenu,
    copiedClipboard,
    handlePasteFromClipboard,
    hoverCursor,
    orderDialogPrice,
    pickMode,
    posEditor,
    selectedTradeKey,
    serializeOverlay,
    setCtrlMagnetPressed,
    tableViewOpen,
  ]);

  // Populate lastKnownPointsRef whenever drawingsList changes (for group/multi-select move deltas)
  useEffect(() => {
    for (const d of drawingsList) {
      if (!lastKnownPointsRef.current[d.id] || d.points?.length) {
        lastKnownPointsRef.current[d.id] = (d.points || []).map((p) => ({ ...p }));
      }
    }
  }, [drawingsList]);

  const findDrawingsIntersectingBox = useCallback(
    (left: number, top: number, right: number, bottom: number): string[] => {
      const chart = chartRef.current;
      if (!chart) return [];
      const list = useChartStore.getState().drawingsList;
      const matched: string[] = [];

      for (const d of list) {
        if (d.visible === false) continue;
        const liveOv: any = chart.getOverlayById(d.id);
        if (liveOv && liveOv.visible === false) continue;
        const pts = liveOv?.points?.length ? liveOv.points : d.points;
        if (!pts || pts.length === 0) continue;
        try {
          const raw: any = chart.convertToPixel(pts, { paneId: 'candle_pane' });
          const coords: Array<{ x?: number; y?: number }> = Array.isArray(raw)
            ? raw
            : raw
            ? [raw]
            : [];
          if (coords.length === 0) continue;

          const c0x = coords[0]?.x;
          const c0y = coords[0]?.y;

          if (d.name === 'horizontalStraightLine') {
            if (typeof c0y === 'number' && Number.isFinite(c0y) && c0y >= top && c0y <= bottom) {
              matched.push(d.id);
            }
            continue;
          }
          if (d.name === 'horizontalRayLine' || d.name === 'priceLine') {
            if (
              typeof c0y === 'number' &&
              Number.isFinite(c0y) &&
              c0y >= top &&
              c0y <= bottom &&
              (typeof c0x !== 'number' || !Number.isFinite(c0x) || c0x <= right)
            ) {
              matched.push(d.id);
            }
            continue;
          }
          if (d.name === 'verticalStraightLine') {
            if (typeof c0x === 'number' && Number.isFinite(c0x) && c0x >= left && c0x <= right) {
              matched.push(d.id);
            }
            continue;
          }
          if (d.name === 'crossLine') {
            if (
              (typeof c0y === 'number' && Number.isFinite(c0y) && c0y >= top && c0y <= bottom) ||
              (typeof c0x === 'number' && Number.isFinite(c0x) && c0x >= left && c0x <= right)
            ) {
              matched.push(d.id);
            }
            continue;
          }

          const valid = coords.filter(
            (c): c is { x: number; y: number } =>
              typeof c?.x === 'number' &&
              Number.isFinite(c.x) &&
              typeof c?.y === 'number' &&
              Number.isFinite(c.y)
          );
          if (valid.length === 0) continue;

          if (valid.length === 1) {
            if (
              valid[0].x >= left &&
              valid[0].x <= right &&
              valid[0].y >= top &&
              valid[0].y <= bottom
            ) {
              matched.push(d.id);
            }
            continue;
          }

          let hit = false;
          for (let i = 0; i < valid.length - 1; i++) {
            if (
              doesSegmentIntersectBox(
                valid[i].x,
                valid[i].y,
                valid[i + 1].x,
                valid[i + 1].y,
                left,
                top,
                right,
                bottom
              )
            ) {
              hit = true;
              break;
            }
          }
          if (!hit) {
            const minX = Math.min(...valid.map((p) => p.x));
            const maxX = Math.max(...valid.map((p) => p.x));
            const minY = Math.min(...valid.map((p) => p.y));
            const maxY = Math.max(...valid.map((p) => p.y));
            if (maxX >= left && minX <= right && maxY >= top && minY <= bottom) {
              hit = true;
            }
          }
          if (hit) matched.push(d.id);
        } catch {}
      }
      return matched;
    },
    []
  );

  const cancelMarqueeSelection = useCallback(() => {
    if (!marqueeRef.current) return;
    marqueeRef.current = null;
    setMarqueeBox(null);
    const prev = preMarqueeSelectionRef.current;
    const st = useChartStore.getState();
    st.setSelectedOverlay(prev.selectedOverlay);
    st.setSelectedOverlayIds(prev.selectedOverlayIds);
  }, []);

  const handleContainerMouseDownCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (!e.ctrlKey && !e.metaKey) {
      plainMouseDownPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }
    plainMouseDownPosRef.current = null;

    const st = useChartStore.getState();
    if (st.activeTool || inProgressOverlayIdRef.current || pickMode || dragActiveRef.current) {
      return;
    }

    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl &&
      targetEl.closest('button, input, select, textarea, [data-no-marquee="true"]')
    ) {
      return;
    }

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (x > rect.width - axisDims.yAxisWidth || y > rect.height - axisDims.xAxisHeight) {
      return;
    }

    e.stopPropagation();
    e.preventDefault();

    const initBox = { startX: x, startY: y, curX: x, curY: y };
    preMarqueeSelectionRef.current = {
      selectedOverlay: st.selectedOverlay,
      selectedOverlayIds: [...st.selectedOverlayIds],
    };
    marqueeRef.current = initBox;
    setMarqueeBox(initBox);
  };

  useEffect(() => {
    if (!marqueeBox) return;

    const onMove = (ev: MouseEvent) => {
      if (!marqueeRef.current) return;
      // CRITICAL RULE: Releasing Ctrl while dragging cancels the selection box
      if (!ev.ctrlKey && !ev.metaKey) {
        cancelMarqueeSelection();
        return;
      }
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const curX = Math.max(0, Math.min(rect.width - axisDims.yAxisWidth, ev.clientX - rect.left));
      const curY = Math.max(0, Math.min(rect.height - axisDims.xAxisHeight, ev.clientY - rect.top));
      const next = { ...marqueeRef.current, curX, curY };
      marqueeRef.current = next;
      setMarqueeBox(next);

      const left = Math.min(next.startX, next.curX);
      const right = Math.max(next.startX, next.curX);
      const top = Math.min(next.startY, next.curY);
      const bottom = Math.max(next.startY, next.curY);
      const matchedIds = findDrawingsIntersectingBox(left, top, right, bottom);
      useChartStore.getState().setSelectedOverlayIds(matchedIds);
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.key === 'Control' || ev.key === 'Meta') {
        cancelMarqueeSelection();
      }
    };

    const onUp = () => {
      if (!marqueeRef.current) return;
      const box = marqueeRef.current;
      marqueeRef.current = null;
      setMarqueeBox(null);

      // Guard against trailing click / KLineCharts onDeselected immediately after marquee mouseup
      marqueeJustFinishedRef.current = true;
      window.setTimeout(() => {
        marqueeJustFinishedRef.current = false;
      }, 180);

      const left = Math.min(box.startX, box.curX);
      const right = Math.max(box.startX, box.curX);
      const top = Math.min(box.startY, box.curY);
      const bottom = Math.max(box.startY, box.curY);
      const matchedIds = findDrawingsIntersectingBox(left, top, right, bottom);
      const st = useChartStore.getState();

      if (matchedIds.length === 1) {
        st.setSelectedOverlayIds(matchedIds);
        st.bridge.selectOverlayById?.(matchedIds[0]);
      } else if (matchedIds.length > 1) {
        st.setSelectedOverlayIds(matchedIds);
        const first = st.drawingsList.find((d) => d.id === matchedIds[0]);
        if (first) {
          const ls = (first.styles as any)?.line || {};
          st.setSelectedOverlay({
            id: first.id,
            name: first.name,
            color: ls.color || COLORS.accent,
            lineWidth: ls.size || 1,
            lineStyle: ls.style === 'dashed' ? 'dashed' : 'solid',
            locked: Boolean(first.locked),
            label: String((first.extendData as any)?.label || ''),
          });
        }
      } else {
        st.setSelectedOverlay(null);
        st.setSelectedOverlayIds([]);
      }
      setCoordTick((n) => (n + 1) % 1000000);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    marqueeBox !== null,
    axisDims.xAxisHeight,
    axisDims.yAxisWidth,
    cancelMarqueeSelection,
    findDrawingsIntersectingBox,
  ]);

  // Clear selected trade zone if symbol changes
  useEffect(() => {
    setSelectedTradeKey(null);
    setPosEditor(null);
  }, [symbol]);

  const handleContainerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    pointerInsideRef.current = true;
    setOverlayShiftPressed(e.shiftKey);
    const chart = chartRef.current;
    const el = containerRef.current;
    if (!chart || !el) return;
    const rect = el.getBoundingClientRect();
    const y = e.clientY - rect.top;
    if (y < 14 || y > rect.height - 30) {
      setHoverCursor(null);
      return;
    }
    try {
      const res: any = chart.convertFromPixel([{ x: 100, y }], { paneId: 'candle_pane' });
      const pt = Array.isArray(res) ? res[0] : res;
      if (pt && typeof pt.value === 'number' && Number.isFinite(pt.value)) {
        setHoverCursor({ y, price: pt.value });
        return;
      }
    } catch {}
    setHoverCursor(null);
  };

  const handleContainerMouseLeave = () => {
    pointerInsideRef.current = false;
    setHoverCursor(null);
  };

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // 1. Pick SL/TP price directly on chart canvas
    if (pickMode && chartRef.current && containerRef.current) {      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      try {
        const res: any = chartRef.current.convertFromPixel([{ x, y }], { paneId: 'candle_pane' });
        const pt = Array.isArray(res) ? res[0] : res;
        if (pt && typeof pt.value === 'number' && Number.isFinite(pt.value)) {
          const d = symbolInfo.digits ?? 2;
          const formatted = pt.value.toFixed(d);
          if (pickMode === 'sl') setSlDraft(formatted);
          else setTpDraft(formatted);
          setPickMode(null);
          showToast('info', `${pickMode.toUpperCase()} set to ${formatted} from chart.`);
          return;
        }
      } catch {}
    }

    // 1b. Issue #39: single-click placement for Long/Short position tools (default 1:1)
    const stRR = useChartStore.getState();
    if (
      (stRR.activeTool === 'riskRewardLong' || stRR.activeTool === 'riskRewardShort') &&
      chartRef.current &&
      containerRef.current
    ) {
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      try {
        const res: any = chartRef.current.convertFromPixel([{ x, y }], { paneId: 'candle_pane' });
        const pt = Array.isArray(res) ? res[0] : res;
        if (pt && typeof pt.value === 'number' && Number.isFinite(pt.value)) {
          const events = buildOverlayEvents();
          const points = buildDefaultRRPoints(pt.value, pt.dataIndex, pt.timestamp);
          const createdId = chartRef.current.createOverlay({
            name: stRR.activeTool,
            mode: (stRR.ctrlMagnetPressed ? 'strong_magnet' : stRR.magnetMode) as any,
            lock: stRR.drawingsLocked,
            visible: stRR.drawingsVisible,
            points: points as any,
            ...events,
          });
          const ov =
            typeof createdId === 'string' ? chartRef.current.getOverlayById(createdId) : null;
          if (ov) {
            inProgressOverlayIdRef.current = null;
            events.onDrawEnd?.({ overlay: ov } as any);
          }
          return;
        }
      } catch {}
    }

    // 2. Bar Replay Scissor Cut
    const state = useChartStore.getState();
    if (state.replay.isActive && state.replay.isSelectingCut && scissorHoverRef.current) {
      cutReplayAtIndex(scissorHoverRef.current.dataIndex);
      setScissorHover(null);
      scissorHoverRef.current = null;
      return;
    }

    // 3. Click on empty chart canvas hides active trade SL/TP detail zone
    if (selectedTradeKey && !dragActiveRef.current) {
      setSelectedTradeKey(null);
      setPosEditor(null);
    }

    // 4. Plain click on empty chart canvas clears multi-selected / box-selected drawings
    if (
      !e.ctrlKey &&
      !e.metaKey &&
      !marqueeRef.current &&
      !marqueeJustFinishedRef.current &&
      state.selectedOverlayIds.length > 0 &&
      Date.now() - lastOverlaySelectedAtRef.current > 180
    ) {
      const targetEl = e.target as HTMLElement | null;
      const isUiControl = Boolean(
        targetEl?.closest('button, input, select, textarea, [data-no-marquee="true"]')
      );
      const downPos = plainMouseDownPosRef.current;
      const dist = downPos
        ? Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y)
        : 0;
      if (!isUiControl && dist < 5) {
        state.setSelectedOverlay(null);
        state.setSelectedOverlayIds([]);
      }
    }
    plainMouseDownPosRef.current = null;
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const state = useChartStore.getState();

    // 1. Keep existing right-click-to-cancel behavior when an operation is in progress
    if (dragActiveRef.current && cancelDragRef.current) {
      cancelDragRef.current();
      return;
    }
    if (pickMode) {
      setPickMode(null);
      return;
    }
    if (selectedTradeKey || posEditor) {
      setSelectedTradeKey(null);
      setPosEditor(null);
      return;
    }
    if (state.activeTool || inProgressOverlayIdRef.current) {
      finalizeOrCancelInProgressPath();
      return;
    }
    if (state.replay.isActive && state.replay.isSelectingCut) {
      setScissorHover(null);
      scissorHoverRef.current = null;
      return;
    }

    // 2. Otherwise open Context-Aware Drawing or Chart Context Menu at clicked coordinates
    const chart = chartRef.current;
    const el = containerRef.current;
    if (!chart || !el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const recentRightClick = rightClickedOverlayRef.current;
    const targetOverlayId =
      recentRightClick && Date.now() - recentRightClick.at < 400 ? recentRightClick.id : null;
    rightClickedOverlayRef.current = null;

    let clickedPrice =
      hoverCursor?.price ??
      (state.candles.length > 0 ? state.candles[state.candles.length - 1].close : 0);
    let clickedTs: number | null = null;
    let clickedIdx: number | null = null;

    try {
      const converted: any = chart.convertFromPixel([{ x, y }], { paneId: 'candle_pane' });
      const pt = Array.isArray(converted) ? converted[0] : converted;
      if (pt && typeof pt.value === 'number' && Number.isFinite(pt.value)) {
        clickedPrice = pt.value;
      }
      if (pt && typeof pt.timestamp === 'number') {
        clickedTs = pt.timestamp;
      }
      if (pt && typeof pt.dataIndex === 'number') {
        clickedIdx = pt.dataIndex;
      }
    } catch {}

    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      price: clickedPrice,
      timestamp: clickedTs,
      dataIndex: clickedIdx,
      targetOverlayId,
      measure: hasMeasure(chart, measureRef),
    });
  };

  const digits = symbolInfo.digits ?? 2;
  const pipSize = (symbolInfo.point || 0.01) * 10;

  const applyQuickSlPips = (pips: number) => {
    if (!posEditor) return;
    const baseEntry =
      posEditor.isPending && parseFloat(entryDraft) > 0
        ? parseFloat(entryDraft)
        : posEditor.entryPrice;
    const price =
      pips === 0
        ? baseEntry
        : posEditor.side === 'BUY'
        ? baseEntry - pips * pipSize
        : baseEntry + pips * pipSize;
    setSlDraft(price.toFixed(digits));
  };

  const applyQuickTpPips = (pips: number) => {
    if (!posEditor) return;
    const baseEntry =
      posEditor.isPending && parseFloat(entryDraft) > 0
        ? parseFloat(entryDraft)
        : posEditor.entryPrice;
    const price =
      posEditor.side === 'BUY'
        ? baseEntry + pips * pipSize
        : baseEntry - pips * pipSize;
    setTpDraft(price.toFixed(digits));
  };

  const applyQuickTpRR = (rr: number) => {
    if (!posEditor) return;
    const baseEntry =
      posEditor.isPending && parseFloat(entryDraft) > 0
        ? parseFloat(entryDraft)
        : posEditor.entryPrice;
    const slVal = parseFloat(slDraft);
    const slDist = Number.isFinite(slVal) && slVal > 0 ? Math.abs(baseEntry - slVal) : 20 * pipSize;
    const price =
      posEditor.side === 'BUY'
        ? baseEntry + slDist * rr
        : baseEntry - slDist * rr;
    setTpDraft(price.toFixed(digits));
  };

  const handleSubmitPosEditor = async () => {
    if (!posEditor) return;
    const entryVal = parseFloat(entryDraft) || posEditor.entryPrice;
    const slVal = parseFloat(slDraft) || 0;
    const tpVal = parseFloat(tpDraft) || 0;

    if (posEditor.mode === 'paper') {
      modifyPaperTrade(String(posEditor.id), {
        entry_price: posEditor.isPending ? entryVal : undefined,
        sl: slVal,
        tp: tpVal,
      });
      showToast('success', 'Paper trade updated.');
      setSelectedTradeKey(null);
      setPosEditor(null);
      return;
    }

    setIsSubmittingPos(true);
    try {
      const res = await api.modifyTrade({
        ticket: Number(posEditor.id),
        symbol: posEditor.symbol,
        price: posEditor.isPending ? entryVal : undefined,
        sl: slVal,
        tp: tpVal,
        is_pending: posEditor.isPending,
      });
      if (res.success) {
        showToast('success', `Updated #${posEditor.id}`);
        await refreshTradeState();
        setSelectedTradeKey(null);
        setPosEditor(null);
      } else {
        showToast('error', res.message || 'Failed to modify trade');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Modify trade error');
    } finally {
      setIsSubmittingPos(false);
    }
  };

  const handleClosePosFromEditor = async () => {
    if (!posEditor) return;
    if (posEditor.mode === 'paper') {
      if (posEditor.isPending) cancelPaperTrade(String(posEditor.id));
      else closePaperTrade(String(posEditor.id));
      setSelectedTradeKey(null);
      setPosEditor(null);
      return;
    }

    setIsSubmittingPos(true);
    try {
      const res = posEditor.isPending
        ? await api.cancelOrder(Number(posEditor.id))
        : await api.closePosition(Number(posEditor.id));
      if (res.success) {
        showToast(
          'success',
          posEditor.isPending
            ? `Cancelled pending order #${posEditor.id}`
            : `Closed position #${posEditor.id}`
        );
        await refreshTradeState();
        setSelectedTradeKey(null);
        setPosEditor(null);
      } else {
        showToast('error', res.message || 'Failed to close/cancel');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Close/cancel error');
    } finally {
      setIsSubmittingPos(false);
    }
  };

  // Compute live-synced profit for open editor
  const liveEditorPos =
    posEditor?.mode === 'live' && !posEditor.isPending
      ? positions.find((p) => p.ticket === posEditor.id)
      : null;
  const liveEditorOrder =
    posEditor?.mode === 'live' && posEditor.isPending
      ? orders.find((o) => o.ticket === posEditor.id)
      : null;
  const paperEditorPos =
    posEditor?.mode === 'paper'
      ? paperAccount.trades.find((t) => t.id === posEditor.id)
      : null;
  const activeEditorProfit = liveEditorPos
    ? liveEditorPos.profit
    : paperEditorPos
    ? paperEditorPos.pnl_money
    : posEditor?.profit ?? 0;
  const activeEditorCurrency =
    posEditor?.mode === 'paper' ? 'USD' : account?.currency || 'USD';

  const activeEntryRef =
    posEditor?.isPending && parseFloat(entryDraft) > 0
      ? parseFloat(entryDraft)
      : posEditor?.entryPrice ?? 0;
  const slNum = parseFloat(slDraft);
  const tpNum = parseFloat(tpDraft);
  const slPipsDist =
    posEditor && Number.isFinite(slNum) && slNum > 0
      ? ((posEditor.side === 'BUY' ? slNum - activeEntryRef : activeEntryRef - slNum) / pipSize).toFixed(1)
      : null;
  const tpPipsDist =
    posEditor && Number.isFinite(tpNum) && tpNum > 0
      ? ((posEditor.side === 'BUY' ? tpNum - activeEntryRef : activeEntryRef - tpNum) / pipSize).toFixed(1)
      : null;
  const editorValSpec = {
    tickSize: liveEditorPos?.tick_size ?? liveEditorOrder?.tick_size ?? symbolInfo.tick_size,
    tickValue: liveEditorPos?.tick_value ?? liveEditorOrder?.tick_value ?? symbolInfo.tick_value,
    tickValueProfit:
      liveEditorPos?.tick_value_profit ??
      liveEditorOrder?.tick_value_profit ??
      symbolInfo.tick_value_profit,
    tickValueLoss:
      liveEditorPos?.tick_value_loss ??
      liveEditorOrder?.tick_value_loss ??
      symbolInfo.tick_value_loss,
    contractSize:
      liveEditorPos?.contract_size ?? liveEditorOrder?.contract_size ?? symbolInfo.contract_size,
  };
  const slMoneyEst =
    posEditor && Number.isFinite(slNum) && slNum > 0
      ? estimateTradeMoney({
          side: posEditor.side,
          entryPrice: activeEntryRef,
          targetPrice: slNum,
          volume: posEditor.volume,
          ...editorValSpec,
        })
      : null;
  const tpMoneyEst =
    posEditor && Number.isFinite(tpNum) && tpNum > 0
      ? estimateTradeMoney({
          side: posEditor.side,
          entryPrice: activeEntryRef,
          targetPrice: tpNum,
          volume: posEditor.volume,
          ...editorValSpec,
        })
      : null;

  return (
    <div
      className={`flex-1 relative overflow-hidden ${
        (replay.isActive && replay.isSelectingCut) || pickMode ? 'cursor-crosshair' : ''
      }`}
      style={{ backgroundColor: chartSettings.canvasBgColor }}
      onMouseDownCapture={handleContainerMouseDownCapture}
      onClick={handleContainerClick}
      onContextMenu={handleContextMenu}
      onMouseMove={handleContainerMouseMove}
      onMouseLeave={handleContainerMouseLeave}
    >
      {/* Background Symbol Watermark */}
      {chartSettings.showWatermark && (
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center opacity-[0.05] select-none z-0">
          <span className="text-6xl font-bold tracking-widest text-fg">
            {symbol} · {timeframe}
          </span>
          <span className="text-xl tracking-wider text-fg mt-1">
            {symbolInfo.description}
          </span>
        </div>
      )}

      {/* Top-left chart legend */}
      <ChartLegend />

      {/* Drawing Style + Label + R:R Execution Floating Toolbar */}
      <DrawingFloatingBar />

      {/* KLineCharts Canvas Mount */}
      <div ref={containerRef} className="w-full h-full relative z-[1]" />
      {/* The cursor of another pane, at the same moment in time */}
      <div
        ref={syncLineRef}
        className="absolute top-0 bottom-0 z-[2] pointer-events-none border-l border-dashed border-accent/70"
        style={{ display: 'none' }}
      />

      {/* Anchor handles of selected & live marquee-hovered drawings (stay lit on all selected items) */}
      {selectedOverlayIds.length > 0 &&
        chartRef.current &&
        (() => {
          void coordTick;
          type RectHandleKind = 'tl' | 'tr' | 'bl' | 'br' | 'tc' | 'bc' | 'ml' | 'mr';
          const handles: Array<{
            key: string;
            x: number;
            y: number;
            shape: 'circle' | 'square';
            rrExpandOverlayId?: string;
            rectResize?: { overlayId: string; handle: RectHandleKind };
          }> = [];
          const idSet = new Set(selectedOverlayIds);
          const cw = containerRef.current?.clientWidth ?? 800;
          const ch = containerRef.current?.clientHeight ?? 500;
          const usableW = Math.max(80, cw - axisDims.yAxisWidth);
          const usableH = Math.max(80, ch - axisDims.xAxisHeight);

          const pushHandle = (
            key: string,
            x: number,
            y: number,
            shape: 'circle' | 'square' = 'circle',
            rrExpandOverlayId?: string,
            rectResize?: { overlayId: string; handle: RectHandleKind }
          ) => {
            if (
              Number.isFinite(x) &&
              Number.isFinite(y) &&
              x >= 0 &&
              x <= usableW &&
              y >= 0 &&
              y <= usableH
            ) {
              handles.push({ key, x, y, shape, rrExpandOverlayId, rectResize });
            }
          };

          for (const d of drawingsList) {
            if (!idSet.has(d.id) || d.visible === false) continue;
            const liveOv: any = chartRef.current.getOverlayById(d.id);
            const pts = liveOv?.points?.length ? liveOv.points : d.points;
            if (!pts?.length) continue;
            try {
              const raw: any = chartRef.current.convertToPixel(pts, { paneId: 'candle_pane' });
              const coords: Array<{ x?: number; y?: number }> = Array.isArray(raw)
                ? raw
                : raw
                ? [raw]
                : [];
              const valid = coords.filter(
                (c): c is { x: number; y: number } =>
                  typeof c?.x === 'number' &&
                  Number.isFinite(c.x) &&
                  typeof c?.y === 'number' &&
                  Number.isFinite(c.y)
              );

              if (d.name === 'rectBox' && valid.length >= 2) {
                // 8-handle rectangle: all 4 corners + 4 edges are draggable when single-selected & unlocked (Issue #2)
                const x1 = Math.min(valid[0].x, valid[1].x);
                const x2 = Math.max(valid[0].x, valid[1].x);
                const y1 = Math.min(valid[0].y, valid[1].y);
                const y2 = Math.max(valid[0].y, valid[1].y);
                const xm = (x1 + x2) / 2;
                const ym = (y1 + y2) / 2;
                const canResize =
                  selectedOverlayIds.length === 1 &&
                  !d.locked &&
                  !drawingsLocked &&
                  !liveOv?.lock;
                const mk = (handle: RectHandleKind) =>
                  canResize ? { overlayId: d.id, handle } : undefined;
                pushHandle(`${d.id}_tl`, x1, y1, 'circle', undefined, mk('tl'));
                pushHandle(`${d.id}_tr`, x2, y1, 'circle', undefined, mk('tr'));
                pushHandle(`${d.id}_bl`, x1, y2, 'circle', undefined, mk('bl'));
                pushHandle(`${d.id}_br`, x2, y2, 'circle', undefined, mk('br'));
                pushHandle(`${d.id}_tc`, xm, y1, 'square', undefined, mk('tc'));
                pushHandle(`${d.id}_bc`, xm, y2, 'square', undefined, mk('bc'));
                pushHandle(`${d.id}_ml`, x1, ym, 'square', undefined, mk('ml'));
                pushHandle(`${d.id}_mr`, x2, ym, 'square', undefined, mk('mr'));
                continue;
              }

              if ((d.name === 'riskRewardLong' || d.name === 'riskRewardShort') && valid.length >= 3) {
                // 4-handle position: Top-Left square, Mid-Left circle, Bot-Left square,
                // and Mid-Right interactive circle handle (horizontal-only expand/shrink!)
                const xLeft = Math.min(...valid.map((p) => p.x));
                const xRight = Math.max(xLeft + 24, Math.max(...valid.map((p) => p.x)));
                const ys = [valid[0].y, valid[1].y, valid[2].y].sort((a, b) => a - b);
                const canRrExpand = !d.locked && !drawingsLocked && !liveOv?.lock;
                pushHandle(`${d.id}_top`, xLeft, ys[0], 'square');
                pushHandle(`${d.id}_entryL`, xLeft, ys[1], 'circle');
                pushHandle(`${d.id}_entryR`, xRight, ys[1], 'circle', canRrExpand ? d.id : undefined);
                pushHandle(`${d.id}_bot`, xLeft, ys[2], 'square');
                continue;
              }

              let addedForDrawing = false;
              valid.forEach((c, idx) => {
                if (c.x >= 0 && c.x <= usableW && c.y >= 0 && c.y <= usableH) {
                  handles.push({ key: `${d.id}_${idx}`, x: c.x, y: c.y, shape: 'circle' });
                  addedForDrawing = true;
                }
              });

              // Fallback visible handle for horizontal / vertical lines whose anchor is off-screen
              if (!addedForDrawing && coords[0]) {
                const c0x = coords[0].x;
                const c0y = coords[0].y;
                if (
                  (d.name === 'horizontalStraightLine' ||
                    d.name === 'horizontalRayLine' ||
                    d.name === 'priceLine') &&
                  typeof c0y === 'number' &&
                  Number.isFinite(c0y) &&
                  c0y >= 0 &&
                  c0y <= usableH
                ) {
                  handles.push({ key: `${d.id}_hmid`, x: usableW / 2, y: c0y, shape: 'circle' });
                } else if (
                  d.name === 'verticalStraightLine' &&
                  typeof c0x === 'number' &&
                  Number.isFinite(c0x) &&
                  c0x >= 0 &&
                  c0x <= usableW
                ) {
                  handles.push({ key: `${d.id}_vmid`, x: c0x, y: usableH / 2, shape: 'circle' });
                }
              }
            } catch {}
          }

          // Issue #2: Interactive 8-handle Rectangle Box resize controller (normalized TL/BR independent of draw direction)
          const startRectBoxResize = (
            e: React.MouseEvent<HTMLDivElement>,
            overlayId: string,
            handle: RectHandleKind
          ) => {
            e.stopPropagation();
            e.preventDefault();
            const chart = chartRef.current;
            const el = containerRef.current;
            if (!chart || !el) return;
            const ov: any = chart.getOverlayById(overlayId);
            const stNow = useChartStore.getState();
            if (!ov || ov.lock || stNow.drawingsLocked || !Array.isArray(ov.points) || ov.points.length < 2) {
              return;
            }

            const origPts = ov.points.map((p: any) => ({ ...p }));
            const pxRaw: any = chart.convertToPixel([origPts[0], origPts[1]], { paneId: 'candle_pane' });
            const pxArr: Array<{ x?: number; y?: number }> = Array.isArray(pxRaw) ? pxRaw : [pxRaw];
            const px0x = pxArr[0]?.x ?? 0;
            const px1x = pxArr[1]?.x ?? 0;
            const px0y = pxArr[0]?.y ?? 0;
            const px1y = pxArr[1]?.y ?? 0;

            const leftAnchor = px0x <= px1x ? origPts[0] : origPts[1];
            const rightAnchor = px0x <= px1x ? origPts[1] : origPts[0];
            const topAnchor = px0y <= px1y ? origPts[0] : origPts[1];
            const bottomAnchor = px0y <= px1y ? origPts[1] : origPts[0];

            const baseLeftX = {
              ...(typeof leftAnchor.timestamp === 'number' ? { timestamp: leftAnchor.timestamp } : {}),
              ...(typeof leftAnchor.dataIndex === 'number' ? { dataIndex: leftAnchor.dataIndex } : {}),
            };
            const baseRightX = {
              ...(typeof rightAnchor.timestamp === 'number' ? { timestamp: rightAnchor.timestamp } : {}),
              ...(typeof rightAnchor.dataIndex === 'number' ? { dataIndex: rightAnchor.dataIndex } : {}),
            };
            const baseTopY: number = topAnchor.value;
            const baseBotY: number = bottomAnchor.value;

            const modifiesLeft = handle === 'tl' || handle === 'bl' || handle === 'ml';
            const modifiesRight = handle === 'tr' || handle === 'br' || handle === 'mr';
            const modifiesTop = handle === 'tl' || handle === 'tr' || handle === 'tc';
            const modifiesBottom = handle === 'bl' || handle === 'br' || handle === 'bc';

            let moved = false;
            const undoSnap = [...stNow.drawingsList];
            dragActiveRef.current = true;
            lastOverlaySelectedAtRef.current = Date.now();

            const onMove = (ev: MouseEvent) => {
              const rect = el.getBoundingClientRect();
              const mx = Math.max(0, Math.min(rect.width - axisDims.yAxisWidth, ev.clientX - rect.left));
              const my = Math.max(0, Math.min(rect.height - axisDims.xAxisHeight, ev.clientY - rect.top));
              try {
                const res: any = chart.convertFromPixel([{ x: mx, y: my }], { paneId: 'candle_pane' });
                const pt = Array.isArray(res) ? res[0] : res;
                if (!pt) return;

                let nextVal: number | undefined =
                  typeof pt.value === 'number' && Number.isFinite(pt.value) ? pt.value : undefined;

                // Optional Magnet OHLC snap on Y when Magnet mode or Ctrl is active
                const curSt = useChartStore.getState();
                const isMagnet = curSt.magnetMode !== 'normal' || curSt.ctrlMagnetPressed;
                if (
                  isMagnet &&
                  nextVal !== undefined &&
                  typeof pt.dataIndex === 'number' &&
                  Number.isFinite(pt.dataIndex)
                ) {
                  const bar = chart.getDataList()?.[Math.round(pt.dataIndex)];
                  if (bar) {
                    const ohlc = [bar.open, bar.high, bar.low, bar.close];
                    let best = nextVal;
                    let bestDist = Infinity;
                    for (const v of ohlc) {
                      const dist = Math.abs(v - nextVal);
                      if (dist < bestDist) {
                        bestDist = dist;
                        best = v;
                      }
                    }
                    nextVal = best;
                  }
                }

                // Do NOT retain stale timestamp when dragging into future empty space!
                const nextX: { dataIndex?: number; timestamp?: number } = {};
                if (typeof pt.dataIndex === 'number' && Number.isFinite(pt.dataIndex)) {
                  nextX.dataIndex = Math.round(pt.dataIndex);
                }
                if (typeof pt.timestamp === 'number' && Number.isFinite(pt.timestamp)) {
                  nextX.timestamp = pt.timestamp;
                }

                const p0: any = {
                  ...(modifiesLeft && nextX.dataIndex !== undefined ? nextX : baseLeftX),
                  value: modifiesTop && nextVal !== undefined ? nextVal : baseTopY,
                };
                const p1: any = {
                  ...(modifiesRight && nextX.dataIndex !== undefined ? nextX : baseRightX),
                  value: modifiesBottom && nextVal !== undefined ? nextVal : baseBotY,
                };

                if (!moved) {
                  moved = true;
                  curSt.pushUndoSnapshot(undoSnap);
                }
                chart.overrideOverlay({ id: overlayId, points: [p0, p1] });
                setCoordTick((n) => (n + 1) % 1000000);
              } catch {}
            };

            const onUp = () => {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
              lastOverlaySelectedAtRef.current = Date.now();
              window.setTimeout(() => {
                dragActiveRef.current = false;
              }, 120);
              if (moved) {
                const updated = chart.getOverlayById(overlayId);
                if (updated) persistOverlay(updated, false);
              }
              setCoordTick((n) => (n + 1) % 1000000);
            };

            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
          };

          const rectHandleCursor = (handle: RectHandleKind): string => {
            if (handle === 'tl' || handle === 'br') return 'cursor-nwse-resize';
            if (handle === 'tr' || handle === 'bl') return 'cursor-nesw-resize';
            if (handle === 'tc' || handle === 'bc') return 'cursor-ns-resize';
            return 'cursor-ew-resize';
          };

          const startRrHorizontalExpand = (
            e: React.MouseEvent<HTMLDivElement>,
            overlayId: string
          ) => {
            e.stopPropagation();
            e.preventDefault();
            const chart = chartRef.current;
            const el = containerRef.current;
            if (!chart || !el) return;
            const ov: any = chart.getOverlayById(overlayId);
            if (
              !ov ||
              ov.lock ||
              useChartStore.getState().drawingsLocked ||
              !Array.isArray(ov.points) ||
              ov.points.length < 3
            ) {
              return;
            }

            dragActiveRef.current = true;
            lastOverlaySelectedAtRef.current = Date.now();
            const origPts = ov.points.map((p: any) => ({ ...p }));

            // Resolve actual pixel X of each point to find left edge and right-edge point reliably
            const pxRaw: any = chart.convertToPixel(origPts, { paneId: 'candle_pane' });
            const pxArr: Array<{ x?: number; y?: number }> = Array.isArray(pxRaw)
              ? pxRaw
              : pxRaw
              ? [pxRaw]
              : [];
            const leftPx = Math.min(
              ...pxArr.map((p) => (typeof p?.x === 'number' && Number.isFinite(p.x) ? p.x : Infinity))
            );
            const leftConvRaw: any = Number.isFinite(leftPx)
              ? chart.convertFromPixel([{ x: leftPx, y: 100 }], { paneId: 'candle_pane' })
              : null;
            const leftConv = Array.isArray(leftConvRaw) ? leftConvRaw[0] : leftConvRaw;
            const leftBarIdx =
              typeof leftConv?.dataIndex === 'number' && Number.isFinite(leftConv.dataIndex)
                ? Math.round(leftConv.dataIndex)
                : typeof origPts[0]?.dataIndex === 'number'
                ? Math.round(origPts[0].dataIndex)
                : 0;

            // Point index 1 is always the independent right-edge point (points 0 & 2 are locked to left edge)
            const rightPtIdx = 1;

            const onMove = (ev: MouseEvent) => {
              const rect = el.getBoundingClientRect();
              const mx = Math.max(0, Math.min(rect.width - axisDims.yAxisWidth, ev.clientX - rect.left));
              const my = Math.max(0, Math.min(rect.height - axisDims.xAxisHeight, ev.clientY - rect.top));
              try {
                const res: any = chart.convertFromPixel([{ x: mx, y: my }], { paneId: 'candle_pane' });
                const pt = Array.isArray(res) ? res[0] : res;
                if (!pt || typeof pt.dataIndex !== 'number' || !Number.isFinite(pt.dataIndex)) return;

                const nextIdx = Math.max(leftBarIdx + 1, Math.round(pt.dataIndex));
                // CRITICAL: Do NOT retain stale `origPts[rightPtIdx].timestamp` when dragging into future space,
                // because KLineCharts prioritizes `timestamp` over `dataIndex` if present!
                const nextRightPt: any = {
                  value: origPts[rightPtIdx].value,
                  dataIndex: nextIdx,
                };
                if (typeof pt.timestamp === 'number' && Number.isFinite(pt.timestamp)) {
                  nextRightPt.timestamp = pt.timestamp;
                }

                const nextPts = origPts.map((p: any, idx: number) =>
                  idx === rightPtIdx ? nextRightPt : { ...p }
                );
                chart.overrideOverlay({ id: overlayId, points: nextPts });
                setCoordTick((n) => (n + 1) % 1000000);
              } catch {}
            };

            const onUp = () => {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
              lastOverlaySelectedAtRef.current = Date.now();
              window.setTimeout(() => {
                dragActiveRef.current = false;
              }, 120);
              const updated = chart.getOverlayById(overlayId);
              if (updated) persistOverlay(updated, false);
              setCoordTick((n) => (n + 1) % 1000000);
            };

            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
          };

          return (
            <div className="absolute inset-0 pointer-events-none z-[26] overflow-hidden">
              {handles.map((h) =>
                h.rectResize ? (
                  <div
                    key={h.key}
                    data-no-marquee="true"
                    title="Drag to resize rectangle"
                    onMouseDown={(e) =>
                      startRectBoxResize(e, h.rectResize!.overlayId, h.rectResize!.handle)
                    }
                    onClick={(e) => e.stopPropagation()}
                    style={{ left: `${h.x}px`, top: `${h.y}px` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-[18px] h-[18px] flex items-center justify-center pointer-events-auto group ${rectHandleCursor(
                      h.rectResize.handle
                    )}`}
                  >
                    <span
                      className={`w-[10px] h-[10px] bg-white border-[2px] border-accent shadow-sm group-hover:scale-125 transition-transform ${
                        h.shape === 'square' ? 'rounded-[2px]' : 'rounded-full'
                      }`}
                    />
                  </div>
                ) : h.rrExpandOverlayId ? (
                  <div
                    key={h.key}
                    data-no-marquee="true"
                    title="Drag left / right to resize position width"
                    onMouseDown={(e) => startRrHorizontalExpand(e, h.rrExpandOverlayId!)}
                    onClick={(e) => e.stopPropagation()}
                    style={{ left: `${h.x}px`, top: `${h.y}px` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-[18px] h-[18px] flex items-center justify-center pointer-events-auto cursor-ew-resize group"
                  >
                    <span className="w-[11px] h-[11px] bg-white border-[2px] border-accent rounded-full shadow-sm group-hover:scale-125 transition-transform" />
                  </div>
                ) : (
                  <div
                    key={h.key}
                    style={{ left: `${h.x}px`, top: `${h.y}px` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-[10px] h-[10px] bg-white border-[2px] border-accent shadow-sm ${
                      h.shape === 'square' ? 'rounded-[2px]' : 'rounded-full'
                    }`}
                  />
                )
              )}
            </div>
          );
        })()}

      {/* Unlimited Path Tool Hint Pill (Issue #12) */}
      {activeTool === 'pathTool' && (
        <div className="absolute bottom-9 left-1/2 -translate-x-1/2 z-[28] pointer-events-none px-3 py-1 rounded-full bg-surface/95 border border-accent/50 text-[11px] text-fg shadow-tv backdrop-blur-sm">
          <span className="text-accent font-semibold">Path:</span> Click to add unlimited points
          {' · '}Double-click / Right-click / Esc / Enter to finish
        </div>
      )}

      {/* Ctrl + Drag Blue Translucent Multi-Select Marquee Box */}
      {marqueeBox && (
        <div
          className="absolute pointer-events-none z-[25]"
          style={{
            left: `${Math.min(marqueeBox.startX, marqueeBox.curX)}px`,
            top: `${Math.min(marqueeBox.startY, marqueeBox.curY)}px`,
            width: `${Math.abs(marqueeBox.curX - marqueeBox.startX)}px`,
            height: `${Math.abs(marqueeBox.curY - marqueeBox.startY)}px`,
            backgroundColor: 'rgba(41, 98, 255, 0.22)',
            border: `1px solid ${COLORS.accent}`,
          }}
        />
      )}

      {/* Interactive On-Chart Position/Pending Drag Layer + Visual SL/TP Zone + Quick '+' Alert */}
      <InteractiveTradeLayer
        chartRef={chartRef}
        containerRef={containerRef}
        coordTick={coordTick}
        yAxisWidth={axisDims.yAxisWidth}
        selectedTradeKey={selectedTradeKey}
        setSelectedTradeKey={(k) => {
          setSelectedTradeKey(k);
          if (!k) setPosEditor(null);
        }}
        onSelectTrade={openPositionEditor}
        entryDraft={entryDraft}
        slDraft={slDraft}
        tpDraft={tpDraft}
        setEntryDraft={setEntryDraft}
        setSlDraft={setSlDraft}
        setTpDraft={setTpDraft}
        hoverCursor={hoverCursor}
        dragActiveRef={dragActiveRef}
        cancelDragRef={cancelDragRef}
      />

      {/* Parameterized Pair-Correlated News & Economic Events Strip (Issue #17) */}
      <ChartNewsOverlay
        chartRef={chartRef}
        containerRef={containerRef}
        yAxisWidth={axisDims.yAxisWidth}
        xAxisHeight={axisDims.xAxisHeight}
        coordTick={coordTick}
      />

      {/* Pick-on-Chart Banner */}
      {pickMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded bg-accent text-white text-[11.5px] font-medium shadow-tv">
          <Crosshair className="w-3.5 h-3.5" />
          <span>Click on chart to pick {pickMode.toUpperCase()} price (Esc / Right-click to cancel)</span>
        </div>
      )}

      {/* Y-axis split price pills (Ask, Bid, Symbol | Countdown) — Aligned Exact to Y-Axis Divider */}
      {(() => {
        const pills: YAxisPillItem[] = [];
        const showBA = chartSettings.showBidAskLines && !replay.isActive;
        const showCd = chartSettings.showCountdown && !replay.isActive;

        if (showBA && (yMarkers.bidY !== null || yMarkers.askY !== null)) {
          const anchorBidY = Math.max(24, yMarkers.bidY ?? yMarkers.lastY ?? 40);
          const rawAskY = Math.max(12, yMarkers.askY ?? anchorBidY - 20);
          // Bidirectional anti-overlap: keep Bid exact on candle close, push Ask UP if spread < 20px, lock Symbol|Countdown 1px BELOW Bid!
          const resolvedBidY = anchorBidY;
          const resolvedAskY = Math.min(rawAskY, resolvedBidY - 20);
          const resolvedCdY = resolvedBidY + 20;

          if (yMarkers.askPrice !== null) {
            pills.push({
              id: 'ask',
              rawY: rawAskY,
              resolvedY: resolvedAskY,
              h: 19,
              priceText: formatPriceTag(yMarkers.askPrice, digits),
              tagLabel: chartSettings.showBidAskLabels ? 'Ask' : undefined,
              bgColor: chartSettings.askLineColor,
              textColor: getContrastTextColor(chartSettings.askLineColor),
              zIndex: 14,
            });
          }
          if (yMarkers.bidPrice !== null) {
            pills.push({
              id: 'bid',
              rawY: anchorBidY,
              resolvedY: resolvedBidY,
              h: 19,
              priceText: formatPriceTag(yMarkers.bidPrice, digits),
              tagLabel: chartSettings.showBidAskLabels ? 'Bid' : undefined,
              bgColor: chartSettings.bidLineColor,
              textColor: getContrastTextColor(chartSettings.bidLineColor),
              zIndex: 15,
            });
          }
          if (showCd) {
            const cdBg = chartSettings.bidLineColor;
            pills.push({
              id: 'last',
              rawY: resolvedCdY,
              resolvedY: resolvedCdY,
              h: 19,
              priceText: countdown,
              tagLabel: chartSettings.showSymbolOnPriceLabel ? symbol : undefined,
              bgColor: cdBg,
              textColor: getContrastTextColor(cdBg),
              zIndex: 15,
            });
          }
        } else if (yMarkers.lastY !== null && yMarkers.lastPrice !== null) {
          const h = showCd ? 30 : 19;
          pills.push({
            id: 'last',
            rawY: Math.max(18, yMarkers.lastY),
            resolvedY: Math.max(18, yMarkers.lastY),
            h,
            priceText: formatPriceTag(yMarkers.lastPrice, digits),
            subText: showCd ? countdown : undefined,
            tagLabel: chartSettings.showSymbolOnPriceLabel ? symbol : undefined,
            bgColor: yMarkers.lastColor,
            textColor: getContrastTextColor(yMarkers.lastColor),
            zIndex: 15,
          });
        }

        return pills.map((p) => (
          <div
            key={p.id}
            className="absolute right-0 -translate-y-1/2 pointer-events-none flex items-stretch"
            style={{ top: `${p.resolvedY}px`, zIndex: p.zIndex }}
          >
            {/* Left Tag inside Chart Area (1px gap right on Y-Axis vertical divider!) */}
            {p.tagLabel && (
              <div
                className="px-1.5 flex items-center justify-center rounded-l-[3px] text-[10.5px] font-semibold tracking-tight whitespace-nowrap shadow-sm"
                style={{
                  backgroundColor: p.bgColor,
                  color: p.textColor,
                  height: `${p.h}px`,
                  marginRight: '1px',
                }}
              >
                {p.tagLabel}
              </div>
            )}
            {/* Right Price Box inside Y-Axis Column (exact width = yAxisWidth - 1, left-aligned with scale numbers!) */}
            <div
              className={`px-1.5 font-mono-num flex flex-col justify-center items-start shadow-sm ${
                p.tagLabel ? 'rounded-r-[3px]' : 'rounded-[3px]'
              }`}
              style={{
                minWidth: `${Math.max(48, axisDims.yAxisWidth - 1)}px`,
                height: `${p.h}px`,
                backgroundColor: p.bgColor,
                color: p.textColor,
              }}
            >
              <div className="text-[11px] font-bold leading-none tracking-tight whitespace-nowrap">
                {p.priceText}
              </div>
              {p.subText && (
                <div className="text-[10px] font-semibold leading-none mt-[2px] opacity-95">
                  {p.subText}
                </div>
              )}
            </div>
          </div>
        ));
      })()}

      {/* Scroll to Last Bar Button (Bottom-Right Corner of Chart Canvas) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          chartRef.current?.scrollToRealTime(200);
          setIsScrolledAway(false);
        }}
        title="Back to the last bar"
        style={{
          right: `${axisDims.yAxisWidth + 12}px`,
          bottom: `${axisDims.xAxisHeight + 12}px`,
        }}
        aria-hidden={!isScrolledAway}
        tabIndex={isScrolledAway ? 0 : -1}
        className={`absolute z-20 w-8 h-8 rounded-full flex items-center justify-center border shadow-tv transition-all cursor-pointer ${
          isScrolledAway
            ? 'bg-surface/95 border-accent text-accent hover:bg-accent hover:text-white opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
      >
        <ChevronsRight className="w-4 h-4" />
      </button>

      {/* Bottom-Right Chart Settings Gear under Y-Axis (Pixel-perfect aligned to KLineCharts Y-Axis & X-Axis) */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          setChartSettingsModalOpen(true);
        }}
        title="Chart Settings"
        style={{
          width: `${axisDims.yAxisWidth}px`,
          height: `${axisDims.xAxisHeight}px`,
          backgroundColor: chartSettings.canvasBgColor,
        }}
        className="absolute right-0 bottom-0 z-20 flex items-center justify-center hover:bg-line/70 border-t border-l border-line text-muted hover:text-fg transition-colors cursor-pointer"
      >
        <Settings className="w-3.5 h-3.5" />
      </button>

      {/* Interactive Running Position / Pending Order SL/TP Editor Popover (Draggable) */}
      {posEditor && (
        <div
          ref={posEditorRef}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          style={
            posEditorPos
              ? { left: `${posEditorPos.x}px`, top: `${posEditorPos.y}px` }
              : { right: `${axisDims.yAxisWidth + 16}px`, top: '64px' }
          }
          className="absolute z-30 w-[300px] rounded-md bg-surface border border-line shadow-tv overflow-hidden text-[12px]"
        >
          {/* Draggable Header */}
          <div
            onMouseDown={handlePosEditorDragStart}
            title="Drag to move panel"
            className="flex items-center justify-between px-3 py-2 bg-panel border-b border-line cursor-grab active:cursor-grabbing select-none"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <GripHorizontal className="w-3.5 h-3.5 text-muted shrink-0" />
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  posEditor.isPending
                    ? 'bg-accent/20 text-accent'
                    : posEditor.side === 'BUY'
                    ? 'bg-up/20 text-up'
                    : 'bg-down/20 text-down'
                }`}
              >
                {posEditor.isPending ? posEditor.orderType.replace('_', ' ') : posEditor.side}
              </span>
              <span className="font-mono-num font-semibold text-fg">
                {posEditor.volume.toFixed(2)} {posEditor.symbol}
              </span>
              <span className="text-[10px] text-muted">
                {posEditor.mode === 'paper' ? 'PAPER' : `#${posEditor.id}`}
              </span>
            </div>
            <button
              onClick={() => {
                setSelectedTradeKey(null);
                setPosEditor(null);
                setPickMode(null);
              }}
              className="p-0.5 rounded text-muted hover:text-fg hover:bg-line cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3 space-y-3">
            {/* Entry & Floating PnL (or Editable Entry for Pending Order) */}
            {posEditor.isPending ? (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-accent">
                    Pending Entry Price (Drag on Chart or Type)
                  </span>
                </div>
                <input
                  type="number"
                  step={symbolInfo.point || 0.01}
                  value={entryDraft}
                  onChange={(e) => setEntryDraft(e.target.value)}
                  className="w-full h-7 px-2 rounded bg-panel border border-line text-fg font-mono-num text-[12px] focus:outline-none focus:border-accent"
                />
              </div>
            ) : (
              <div className="flex items-center justify-between text-[11px] px-2 py-1.5 rounded bg-panel border border-line">
                <div>
                  <span className="text-muted">Entry: </span>
                  <span className="font-mono-num text-fg font-medium">
                    {posEditor.entryPrice.toFixed(digits)}
                  </span>
                </div>
                <div
                  className={`font-mono-num font-bold ${
                    activeEditorProfit >= 0 ? 'text-up' : 'text-down'
                  }`}
                >
                  {formatAccountMoney(activeEditorProfit, activeEditorCurrency, { signed: true })}
                </div>
              </div>
            )}

            {/* Stop Loss Controls */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-down">Stop Loss (SL)</span>
                {slPipsDist !== null && (
                  <span className="text-[10px] font-mono-num text-muted">
                    {Number(slPipsDist) >= 0 ? `+${slPipsDist}` : slPipsDist}p
                    {slMoneyEst !== null
                      ? ` (${formatAccountMoney(slMoneyEst, activeEditorCurrency, { signed: true })})`
                      : ''}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step={symbolInfo.point || 0.01}
                  value={slDraft}
                  onChange={(e) => setSlDraft(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 h-7 px-2 rounded bg-panel border border-line text-fg font-mono-num text-[12px] focus:outline-none focus:border-down"
                />
                <button
                  onClick={() => setPickMode(pickMode === 'sl' ? null : 'sl')}
                  title="Pick SL price directly on chart"
                  className={`h-7 px-2 rounded border text-[10.5px] flex items-center gap-1 cursor-pointer ${
                    pickMode === 'sl'
                      ? 'bg-down border-down text-white'
                      : 'bg-panel border-line text-fg hover:bg-line'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Pick</span>
                </button>
              </div>
              <div className="flex items-center gap-1 mt-1.5">
                <button
                  onClick={() => applyQuickSlPips(0)}
                  className="flex-1 py-0.5 rounded bg-line hover:bg-line-strong text-fg text-[10px] font-medium cursor-pointer"
                >
                  BE
                </button>
                <button
                  onClick={() => applyQuickSlPips(20)}
                  className="flex-1 py-0.5 rounded bg-line hover:bg-line-strong text-fg text-[10px] font-mono-num cursor-pointer"
                >
                  -20p
                </button>
                <button
                  onClick={() => applyQuickSlPips(50)}
                  className="flex-1 py-0.5 rounded bg-line hover:bg-line-strong text-fg text-[10px] font-mono-num cursor-pointer"
                >
                  -50p
                </button>
                <button
                  onClick={() => setSlDraft('')}
                  className="px-2 py-0.5 rounded bg-panel border border-line hover:text-down text-muted text-[10px] cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Take Profit Controls */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-up">Take Profit (TP)</span>
                {tpPipsDist !== null && (
                  <span className="text-[10px] font-mono-num text-muted">
                    {Number(tpPipsDist) >= 0 ? `+${tpPipsDist}` : tpPipsDist}p
                    {tpMoneyEst !== null
                      ? ` (${formatAccountMoney(tpMoneyEst, activeEditorCurrency, { signed: true })})`
                      : ''}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step={symbolInfo.point || 0.01}
                  value={tpDraft}
                  onChange={(e) => setTpDraft(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 h-7 px-2 rounded bg-panel border border-line text-fg font-mono-num text-[12px] focus:outline-none focus:border-up"
                />
                <button
                  onClick={() => setPickMode(pickMode === 'tp' ? null : 'tp')}
                  title="Pick TP price directly on chart"
                  className={`h-7 px-2 rounded border text-[10.5px] flex items-center gap-1 cursor-pointer ${
                    pickMode === 'tp'
                      ? 'bg-up border-up text-white'
                      : 'bg-panel border-line text-fg hover:bg-line'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Pick</span>
                </button>
              </div>
              <div className="flex items-center gap-1 mt-1.5">
                <button
                  onClick={() => applyQuickTpRR(1)}
                  className="flex-1 py-0.5 rounded bg-line hover:bg-line-strong text-fg text-[10px] font-mono-num cursor-pointer"
                >
                  1:1
                </button>
                <button
                  onClick={() => applyQuickTpRR(2)}
                  className="flex-1 py-0.5 rounded bg-line hover:bg-line-strong text-fg text-[10px] font-mono-num cursor-pointer"
                >
                  1:2
                </button>
                <button
                  onClick={() => applyQuickTpRR(3)}
                  className="flex-1 py-0.5 rounded bg-line hover:bg-line-strong text-fg text-[10px] font-mono-num cursor-pointer"
                >
                  1:3
                </button>
                <button
                  onClick={() => applyQuickTpPips(50)}
                  className="flex-1 py-0.5 rounded bg-line hover:bg-line-strong text-fg text-[10px] font-mono-num cursor-pointer"
                >
                  +50p
                </button>
                <button
                  onClick={() => setTpDraft('')}
                  className="px-1.5 py-0.5 rounded bg-panel border border-line hover:text-down text-muted text-[10px] cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 pt-1 border-t border-line">
              <button
                onClick={handleSubmitPosEditor}
                disabled={isSubmittingPos}
                className="flex-1 h-8 rounded bg-accent hover:bg-accent-hover disabled:opacity-50 text-white font-semibold text-[11.5px] cursor-pointer"
              >
                {isSubmittingPos ? 'Saving...' : 'Update SL / TP'}
              </button>
              <button
                onClick={handleClosePosFromEditor}
                disabled={isSubmittingPos}
                className="h-8 px-3 rounded bg-down/15 hover:bg-down/25 border border-down/40 text-down font-semibold text-[11.5px] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {isLoadingCandles && (
        <div className="absolute inset-0 bg-panel/60 flex items-center justify-center z-20 pointer-events-none">
          <div className="flex items-center gap-2 px-3 py-2 rounded bg-surface border border-line text-[12px] text-fg">
            <Loader2 className="w-4 h-4 animate-spin text-accent" />
            <span>Loading {symbol} ({timeframe})...</span>
          </div>
        </div>
      )}

      {/* Loading failed, or there is nothing to show */}
      {loadError && !isLoadingCandles && (
        <div role="alert" className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
          <div className="pointer-events-auto flex flex-col items-center gap-2 px-4 py-3 rounded-md bg-surface border border-line shadow-tv text-[12px] text-fg max-w-[320px] text-center">
            <span className="font-semibold">
              Could not load {symbol} ({timeframe})
            </span>
            <span className="text-muted">{loadError}</span>
            <button
              type="button"
              onClick={() => useChartStore.getState().retryLoad()}
              className="px-3 py-1 rounded bg-accent text-white font-semibold hover:opacity-90 cursor-pointer"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Bar Replay Scissor Cut Overlay */}
      {replay.isActive && replay.isSelectingCut && scissorHover && (
        <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
          <div
            className="absolute top-0 bottom-0 right-0"
            style={{
              left: `${scissorHover.x}px`,
              backgroundColor: 'rgba(19, 23, 34, 0.55)',
            }}
          />
          <div
            className="absolute top-0 bottom-0"
            style={{
              left: `${scissorHover.x}px`,
              borderLeft: `2px dashed ${COLORS.accent}`,
            }}
          >
            <div className="mt-14 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded bg-accent text-white text-[11px] font-medium whitespace-nowrap shadow-tv">
              <Scissors className="w-3.5 h-3.5" />
              <span>
                Click to start replay here
                {(() => {
                  const ts = replay.allCandles[scissorHover.dataIndex]?.timestamp;
                  if (!ts) return '';
                  try {
                    const fmt = new Intl.DateTimeFormat('en-GB', {
                      timeZone: timezone,
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    }).format(new Date(ts));
                    return ` · ${fmt}`;
                  } catch {
                    return '';
                  }
                })()}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bar Replay Toolbar */}
      {isPrimary && <ReplayToolbar />}

      {/* Right-click chart context menu + order ticket + table view */}
      <ChartContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        lockedCursorTs={lockedCursorTs}
        onToggleLockedCursor={setLockedCursorTs}
        copiedClipboard={copiedClipboard}
        onCopyPrice={handleCopyPrice}
        onPaste={handlePasteFromClipboard}
        onOpenOrderDialog={(price) => setOrderDialogPrice(price)}
        onOpenTableView={() => setTableViewOpen(true)}
      />
      <ChartOrderTicketModal
        initialPrice={orderDialogPrice}
        onClose={() => setOrderDialogPrice(null)}
      />
      <ChartTableViewModal open={tableViewOpen} onClose={() => setTableViewOpen(false)} />
    </div>
  );
};
