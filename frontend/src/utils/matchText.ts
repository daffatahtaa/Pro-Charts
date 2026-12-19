/** The words of a search box, lower case. */
export const words = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

const escapeRe = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** [start, end) ranges of `text` hit by the words of `query`, sorted and merged; null when a word is missing. */
export function matchRanges(text: string, query: string): Array<[number, number]> | null {
  const lower = text.toLowerCase();
  const ranges: Array<[number, number]> = [];
  for (const w of words(query)) {
    const i = lower.indexOf(w);
    if (i < 0) return null;
    ranges.push([i, i + w.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of ranges) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

/** Splits `text` into runs that the query hits and runs it does not. */
export function highlightParts(text: string, query: string): Array<{ text: string; hit: boolean }> {
  const ranges = matchRanges(text, query);
  if (!ranges || ranges.length === 0) return [{ text, hit: false }];
  const parts: Array<{ text: string; hit: boolean }> = [];
  let pos = 0;
  for (const [s, e] of ranges) {
    if (s > pos) parts.push({ text: text.slice(pos, s), hit: false });
    parts.push({ text: text.slice(s, e), hit: true });
    pos = e;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos), hit: false });
  return parts;
}

/**
 * How well `text` fits `query`, lower is better: 0 the same, 1 starts with it, 2 every word starts
 * a word of the text, 3 only contains it. Null when a word of the query is not in the text.
 */
export function matchRank(text: string, query: string): number | null {
  const ws = words(query);
  const lower = text.toLowerCase();
  if (ws.some((w) => !lower.includes(w))) return null;
  if (ws.length === 0) return 3;
  if (lower === ws.join(' ')) return 0;
  if (lower.startsWith(ws[0])) return 1;
  if (ws.every((w) => new RegExp('(^|[^a-z0-9])' + escapeRe(w)).test(lower))) return 2;
  return 3;
}

/** The items that fit the query, best fit first (the order stays stable among equal fits). */
export function rankBy<T>(items: readonly T[], query: string, text: (item: T) => string, limit = Infinity): T[] {
  const scored: Array<[number, number, T]> = [];
  items.forEach((item, i) => {
    const rank = matchRank(text(item), query);
    if (rank !== null) scored.push([rank, i, item]);
  });
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return scored.slice(0, limit).map((s) => s[2]);
}
