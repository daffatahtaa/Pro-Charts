import { describe, expect, it, vi } from 'vitest';
import { makePaneActions, overlayPane as overlay, type Full, type PaneData } from '../paneOverlay';

// The tests build the pane's actions from the same fake state the overlay reads
const overlayPane = (real: Full, paneId: string, mini: PaneData) =>
  overlay(real, paneId as never, mini, makePaneActions(paneId as never, () => real));

const candle = (t: number) => ({ timestamp: t, open: 1, high: 2, low: 0.5, close: 1.5, volume: 1 });

function fakes() {
  const real = {
    activePaneId: 'pane-1',
    symbol: 'XAUUSD',
    timeframe: '15m',
    candles: [candle(1)],
    replay: { isActive: true, isSelectingCut: true, speedMs: 500 },
    drawingsList: [{ id: 'main' }],
    drawingsBySymbol: { XAUUSD: [{ id: 'gold' }], GBPUSD: [{ id: 'gbp' }] },
    secondaryPanes: { 'pane-3': { id: 'pane-3', symbol: 'GBPUSD', timeframe: '4h' } },
    setDrawingsForSymbol: vi.fn(),
    setSecondaryPaneSymbol: vi.fn(),
    registerPaneBridge: vi.fn(),
  };
  const mini = {
    candles: [candle(9)],
    hasMoreHistory: false,
    liveTick: null,
    symbolInfo: { symbol: 'GBPUSD' },
    isLoadingCandles: true,
    crosshairData: null,
    setCandles: vi.fn(),
    prependCandles: vi.fn(),
    setLoadingCandles: vi.fn(),
    setSymbolInfo: vi.fn(),
    setLiveTick: vi.fn(),
    setCrosshairData: vi.fn(),
  };
  return { real: real as unknown as Full, mini: mini as unknown as PaneData, spies: { real, mini } };
}

describe('overlayPane', () => {
  it('leaves the main chart alone while it is the active pane', () => {
    const { real, mini } = fakes();
    expect(overlayPane(real, 'pane-1', mini)).toBe(real);
  });

  it('gives the main chart the drawings of its own symbol while another pane is active', () => {
    const { real, mini, spies } = fakes();
    (spies.real as { activePaneId: string }).activePaneId = 'pane-3';
    const view = overlayPane(real, 'pane-1', mini);
    expect(view.drawingsList).toEqual([{ id: 'gold' }]);
    view.setDrawingsList([]);
    expect(spies.real.setDrawingsForSymbol).toHaveBeenCalledWith('XAUUSD', []);
  });

  it('shows another pane its own symbol, interval and chart data', () => {
    const { real, mini } = fakes();
    const view = overlayPane(real, 'pane-3', mini);
    expect(view.symbol).toBe('GBPUSD');
    expect(view.timeframe).toBe('4h');
    expect(view.candles).toEqual([candle(9)]);
    expect(view.isLoadingCandles).toBe(true);
    expect(view.drawingsList).toEqual([{ id: 'gbp' }]);
    expect(view.replay.isActive).toBe(false);
  });

  it('writes a pane\'s data to the pane, not to the main chart', () => {
    const { real, mini, spies } = fakes();
    const view = overlayPane(real, 'pane-3', mini);
    view.setCandles([candle(2)], false);
    expect(spies.mini.setCandles).toHaveBeenCalled();
    view.setDrawingsList([]);
    expect(spies.real.setDrawingsForSymbol).toHaveBeenCalledWith('GBPUSD', []);
    view.registerBridge({} as never);
    expect(spies.real.registerPaneBridge).toHaveBeenCalledWith('pane-3', {});
  });

  it('renames a pane only when the broker resolved another name', () => {
    const { real, mini, spies } = fakes();
    const view = overlayPane(real, 'pane-3', mini);
    view.syncResolvedSymbol('GBPUSD');
    expect(spies.real.setSecondaryPaneSymbol).not.toHaveBeenCalled();
    view.syncResolvedSymbol('GBPUSD.m');
    expect(spies.real.setSecondaryPaneSymbol).toHaveBeenCalledWith('pane-3', 'GBPUSD.m');
  });

  it('keeps the functions it hands out the same from one render to the next', () => {
    const { real, mini } = fakes();
    const actions = makePaneActions('pane-3', () => real);
    const a = overlay(real, 'pane-3', mini, actions);
    const b = overlay(real, 'pane-3', mini, actions);
    expect(a.registerBridge).toBe(b.registerBridge);
    expect(a.setDrawingsList).toBe(b.setDrawingsList);
    expect(a.syncResolvedSymbol).toBe(b.syncResolvedSymbol);
    expect(a.replay).toBe(b.replay);
    expect(overlay(real, 'pane-3', { ...mini }, actions).drawingsList).toBe(a.drawingsList);
  });

  it('falls back to a default config for a pane the store has not seen', () => {
    const { real, mini } = fakes();
    const view = overlayPane(real, 'pane-9', mini);
    expect(view.symbol).toBe('GBPJPY');
    expect(view.timeframe).toBe('4h');
  });
});
