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
}

/** The move since the previous close in price units, from the percentage the server sends. */
export const changeOf = (q: Quote): number => q.bid - q.bid / (1 + q.change_pct / 100);

export type SortKey = 'last' | 'chg' | 'pct';
const valueOf = (q: Quote, key: SortKey) =>
  key === 'last' ? q.bid : key === 'chg' ? changeOf(q) : q.change_pct;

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
