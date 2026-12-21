import { createContext, useContext, useMemo } from 'react';
import { create, useStore, type StoreApi } from 'zustand';
import type { PaneId } from '../types/chart';
import { makePaneActions, overlayPane, type Full, type PaneData } from './paneOverlay';
import { useChartStore } from './useChartStore';

const minis = new Map<PaneId, StoreApi<PaneData>>();

function miniFor(paneId: PaneId): StoreApi<PaneData> {
  let mini = minis.get(paneId);
  if (!mini) {
    const info = useChartStore.getState().symbolInfo;
    mini = create<PaneData>((set) => ({
      candles: [],
      hasMoreHistory: true,
      liveTick: null,
      symbolInfo: { ...info, symbol: '' },
      isLoadingCandles: false,
      crosshairData: null,
      setCandles: (candles, hasMore = true) => set({ candles, hasMoreHistory: hasMore }),
      prependCandles: (older, hasMore) =>
        set((s) => {
          if (older.length === 0) return { hasMoreHistory: false };
          const firstTs = s.candles[0]?.timestamp ?? Infinity;
          return {
            candles: [...older.filter((c) => c.timestamp < firstTs), ...s.candles],
            hasMoreHistory: hasMore,
          };
        }),
      setLoadingCandles: (isLoadingCandles) => set({ isLoadingCandles }),
      setSymbolInfo: (symbolInfo) => set({ symbolInfo }),
      setLiveTick: (liveTick) => set({ liveTick }),
      setCrosshairData: (crosshairData) => set({ crosshairData }),
    }));
    minis.set(paneId, mini);
  }
  return mini;
}

/** Same shape as the `useChartStore` hook: call it for the state or with a selector, or use `.getState()`. */
export interface PaneStore {
  (): Full;
  <T>(selector: (s: Full) => T): T;
  getState: () => Full;
}

const stores = new Map<PaneId, PaneStore>();

export function paneStoreFor(paneId: PaneId): PaneStore {
  let store = stores.get(paneId);
  if (!store) {
    const mini = miniFor(paneId);
    const actions = makePaneActions(paneId, useChartStore.getState);
    const hook = ((selector?: (s: Full) => unknown) => {
      const m = useStore(mini);
      if (selector) return useChartStore((s) => selector(overlayPane(s, paneId, m, actions)));
      const real = useChartStore();
      return useMemo(() => overlayPane(real, paneId, m, actions), [real, m]);
    }) as PaneStore;
    hook.getState = () => overlayPane(useChartStore.getState(), paneId, mini.getState(), actions);
    stores.set(paneId, hook);
    store = hook;
  }
  return store;
}

export const PaneContext = createContext<PaneId>('pane-1');

export const usePaneId = (): PaneId => useContext(PaneContext);

/**
 * For a component inside a chart pane: `const useChartStore = usePaneScope();` makes every read of the
 * store in that component (and `useChartStore.getState()` in its callbacks) see its own pane.
 */
export const usePaneScope = (): PaneStore => paneStoreFor(useContext(PaneContext));
