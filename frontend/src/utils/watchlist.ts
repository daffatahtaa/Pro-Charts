export const SECTION_PREFIX = '###SECTION:';

// Sections made for one asset class open that class in the symbol search from their "+".
const CLASS_OF_LABEL: Record<string, string> = {
  FOREX: 'Forex',
  METALS: 'Metals',
  'OIL & GAS': 'Oil & Gas',
  COMMODITIES: 'Commodities',
  INDICES: 'Indices',
  STOCKS: 'Stocks',
  ETFS: 'ETFs',
  FUTURES: 'Futures',
  CRYPTO: 'Crypto',
  OTHER: 'Other',
};
export const classOfSection = (label: string): string =>
  CLASS_OF_LABEL[label.trim().toUpperCase()] ?? 'All';

export interface Quote {
  bid: number;
  change_pct: number;
  ask?: number;
  spread_points?: number;
}

/** The move since the previous close in price units, from the percentage the server sends. */
export const changeOf = (q: Quote): number => q.bid - q.bid / (1 + q.change_pct / 100);

export type SortKey = 'last' | 'chg' | 'pct' | 'ask' | 'spread';
const valueOf = (q: Quote, key: SortKey) =>
  key === 'last'
    ? q.bid
    : key === 'chg'
    ? changeOf(q)
    : key === 'ask'
    ? q.ask ?? q.bid
    : key === 'spread'
    ? q.spread_points ?? 0
    : q.change_pct;

/** Every column a watchlist can show, in the order they appear. `width` is its grid track, used unless it comes first. */
export const WATCHLIST_COLUMNS: ReadonlyArray<{ key: SortKey; label: string; width: string }> = [
  { key: 'last', label: 'Last', width: '66px' },
  { key: 'chg', label: 'Chg', width: '62px' },
  { key: 'pct', label: 'Chg%', width: '52px' },
  { key: 'ask', label: 'Ask', width: '66px' },
  { key: 'spread', label: 'Spread', width: '46px' },
];
export const DEFAULT_COLUMNS: SortKey[] = ['last', 'chg', 'pct'];

/** The saved choice of columns in display order; the default one when nothing usable was saved. */
export function parseColumns(raw: string | null): SortKey[] {
  try {
    const saved: unknown = JSON.parse(raw || 'null');
    const keys = Array.isArray(saved) ? WATCHLIST_COLUMNS.map((c) => c.key).filter((k) => saved.includes(k)) : [];
    return keys.length > 0 ? keys : DEFAULT_COLUMNS;
  } catch {
    return DEFAULT_COLUMNS;
  }
}

const SYMBOL_WIDTH = 82;

/** The grid of a watchlist row: the symbol, then the chosen columns. The first of them takes the room that is left. */
export const columnsTemplate = (keys: SortKey[]): string =>
  [
    `${SYMBOL_WIDTH}px`,
    ...WATCHLIST_COLUMNS.filter((c) => keys.includes(c.key)).map((c, i) => (i === 0 ? 'minmax(0, 1fr)' : c.width)),
  ].join(' ');

/**
 * The least width a row needs: the symbol, the chosen columns, the gaps between them (0.25rem each) and the
 * row's padding (1rem) and left border (2px). A narrower panel scrolls sideways instead of letting columns overlap.
 */
export const columnsMinWidth = (keys: SortKey[]): string => {
  const cols = WATCHLIST_COLUMNS.filter((c) => keys.includes(c.key));
  const px = cols.reduce((sum, c) => sum + parseInt(c.width, 10), SYMBOL_WIDTH + 2);
  return `calc(${px}px + ${1 + cols.length * 0.25}rem)`;
};

/** `run` ordered by one column (dir -1 high to low, 1 low to high); symbols without a quote go last. */
export function sortRun<T extends { entry: string }>(
  run: T[],
  quotes: Record<string, Quote | undefined>,
  key: SortKey | null,
  dir: 1 | -1
): T[] {
  if (!key) return run;
  return [...run].sort((a, b) => {
    const qa = quotes[a.entry];
    const qb = quotes[b.entry];
    if (!qa || !qb) return qa ? -1 : qb ? 1 : 0;
    return (valueOf(qa, key) - valueOf(qb, key)) * dir;
  });
}

export const FLAG_COLORS = {
  red: '#f23645',
  orange: '#ff9800',
  green: '#089981',
  blue: '#2962ff',
  purple: '#9c27b0',
} as const;
export type Flag = keyof typeof FLAG_COLORS;
const FLAG_ORDER = Object.keys(FLAG_COLORS) as Flag[];

/** The next flag in the cycle none, red, orange, green, blue, purple, none. */
export const nextFlag = (current?: string): Flag | undefined =>
  FLAG_ORDER[FLAG_ORDER.indexOf(current as Flag) + 1];

/** `sym` at the end of the section `sectionEntry` names, or at the very end without one. */
export function addToSection(items: string[], sym: string, sectionEntry: string | null): string[] {
  const at = sectionEntry ? items.indexOf(sectionEntry) : -1;
  if (at < 0) return [...items, sym];
  let end = at + 1;
  while (end < items.length && !items[end].startsWith(SECTION_PREFIX)) end++;
  return [...items.slice(0, end), sym, ...items.slice(end)];
}

/** The symbols on screen, top to bottom. A section folded away hides its symbols. */
export function visibleSymbols(rows: Array<{ entry: string }>, collapsed: Record<string, boolean>): string[] {
  const out: string[] = [];
  let hidden = false;
  for (const { entry } of rows) {
    if (entry.startsWith(SECTION_PREFIX)) hidden = !!collapsed[entry];
    else if (!hidden) out.push(entry);
  }
  return out;
}

/** The symbol one step up or down the list, or null at an end. From a symbol not on the list, down gives the first. */
export function stepSymbol(visible: string[], current: string, step: 1 | -1): string | null {
  if (visible.length === 0) return null;
  const at = visible.indexOf(current);
  if (at < 0) return step > 0 ? visible[0] : visible[visible.length - 1];
  return visible[at + step] ?? null;
}

/**
 * What is selected after a click. Plain: just that symbol. Toggle (Ctrl or Cmd): adds it or takes it off.
 * Range (Shift): everything from the anchor to the clicked symbol, in the order on screen.
 */
export function nextSelection(
  selected: string[],
  visible: string[],
  clicked: string,
  anchor: string | null,
  mode: 'plain' | 'toggle' | 'range'
): string[] {
  if (mode === 'toggle') {
    return selected.includes(clicked) ? selected.filter((s) => s !== clicked) : [...selected, clicked];
  }
  if (mode === 'range' && anchor) {
    const a = visible.indexOf(anchor);
    const b = visible.indexOf(clicked);
    if (a >= 0 && b >= 0) return visible.slice(Math.min(a, b), Math.max(a, b) + 1);
  }
  return [clicked];
}

/** `symbols` taken out and put at the end of a section, or at the end of the list for null. */
export function moveToSection(items: string[], symbols: string[], sectionEntry: string | null): string[] {
  let next = items.filter((s) => !symbols.includes(s));
  for (const sym of symbols) next = addToSection(next, sym, sectionEntry);
  return next;
}

/** Which way a price moved, for the green or red flash. */
export function flashDirection(prev: number | undefined, next: number | undefined): 'up' | 'down' | null {
  if (prev === undefined || next === undefined || prev === next) return null;
  return next > prev ? 'up' : 'down';
}
