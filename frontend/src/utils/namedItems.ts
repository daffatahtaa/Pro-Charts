import type { LayoutSnapshot } from '../types/chart';

/** Saved layouts and chart templates are both lists of things with a name the user chose. */
export interface Named {
  id: string;
  name: string;
}

export const MAX_NAME_LENGTH = 60;

/** The name as it will be kept: single spaces, no edge spaces, not too long. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

/** Names that differ only by case or spacing count as the same one. */
export function sameName(a: string, b: string): boolean {
  return cleanName(a).toLowerCase() === cleanName(b).toLowerCase();
}

/** `item` first; an older item with the same name is replaced by it. */
export function saveNamed<T extends Named>(list: readonly T[], item: T): T[] {
  return [item, ...list.filter((x) => x.id !== item.id && !sameName(x.name, item.name))];
}

/** Renames one item; nothing changes for an empty name or one another item already has. */
export function renameNamed<T extends Named>(list: readonly T[], id: string, name: string): T[] {
  const clean = cleanName(name);
  if (!clean || list.some((x) => x.id !== id && sameName(x.name, clean))) return [...list];
  return list.map((x) => (x.id === id ? { ...x, name: clean } : x));
}

export function removeNamed<T extends Named>(list: readonly T[], id: string): T[] {
  return list.filter((x) => x.id !== id);
}

export function loadList<T>(key: string): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? 'null');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function storeList<T>(key: string, list: readonly T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {}
}

/**
 * A copy of the workspace a layout keeps. Indicators in their own pane forget the pane id, so the
 * chart makes new panes for them when the layout is loaded.
 */
export function snapshotLayout(s: LayoutSnapshot): LayoutSnapshot {
  return {
    symbol: s.symbol,
    timeframe: s.timeframe,
    chartType: s.chartType,
    layoutMode: s.layoutMode,
    activePaneId: s.activePaneId,
    secondaryPanes: structuredClone(s.secondaryPanes),
    activeIndicators: s.activeIndicators.map((i) => ({
      ...i,
      calcParams: [...i.calcParams],
      paneId: i.isMain ? i.paneId : '',
    })),
  };
}
