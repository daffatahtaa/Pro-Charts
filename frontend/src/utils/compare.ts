import { barAtOrBefore } from './paneSync';

interface Bar {
  timestamp: number;
  close: number;
}

/** Colours for up to three compared symbols. */
export const COMPARE_COLORS = ['#f59e0b', '#a855f7', '#ec4899'];
export const MAX_COMPARE = COMPARE_COLORS.length;

/**
 * The closes of `other` laid over `main`, scaled so both start from the same price at `anchorTs`
 * (the left edge of the view). On a percent scale the two lines then start together at 0%.
 */
export function compareValues(main: Bar[], other: Bar[], anchorTs: number): Array<number | null> {
  const mainBase = main[Math.max(0, barAtOrBefore(main, anchorTs))]?.close;
  const otherBase = other[Math.max(0, barAtOrBefore(other, anchorTs))]?.close;
  if (!mainBase || !otherBase) return main.map(() => null);
  return main.map((m) => {
    const j = barAtOrBefore(other, m.timestamp);
    return j < 0 ? null : (mainBase * other[j].close) / otherBase;
  });
}
