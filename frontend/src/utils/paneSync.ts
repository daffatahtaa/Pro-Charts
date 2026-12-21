import type { PaneId } from '../types/chart';

/** Index of the last bar that opened at or before `ts`; -1 when the list is empty or starts later. */
export function barAtOrBefore(list: ReadonlyArray<{ timestamp: number }>, ts: number): number {
  let lo = 0;
  let hi = list.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].timestamp <= ts) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export interface ViewSize {
  /** Seconds in one bar of the pane's interval. */
  tfSec: number;
  /** Width of the plot in pixels. */
  width: number;
}

/** The bar width that makes pane `to` show the same stretch of time as pane `from` does. */
export function matchBarSpace(barSpace: number, from: ViewSize, to: ViewSize): number {
  if (from.tfSec <= 0 || from.width <= 0) return barSpace;
  return barSpace * (to.tfSec / from.tfSec) * (to.width / from.width);
}

type Listener<T> = (from: PaneId, value: T) => void;

/** A tiny publish/subscribe channel. The panes talk through it so a mouse move never re-renders React. */
export function createBus<T>() {
  const listeners = new Set<Listener<T>>();
  return {
    publish: (from: PaneId, value: T) => listeners.forEach((fn) => fn(from, value)),
    subscribe: (fn: Listener<T>) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

/** The time under the cursor of one pane (null when the cursor left it). */
export const crosshairBus = createBus<number | null>();

export interface PaneView extends ViewSize {
  /** Open time of the last bar on screen. */
  rightTs: number;
  barSpace: number;
}
/** What one pane shows after the user scrolled or zoomed it. */
export const viewBus = createBus<PaneView>();

/** True while a pane applies a view it received, so its own scroll/zoom events are not sent back. */
export const viewSyncGuard = { applying: false };
