/** What a key pressed on the chart starts: the symbol search (a letter) or the interval box (a digit). */
export type TypedStart = { kind: 'symbol' | 'interval'; text: string };

export function typedStart(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): TypedStart | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return null;
  if (/^[a-zA-Z]$/.test(e.key)) return { kind: 'symbol', text: e.key.toUpperCase() };
  if (/^[0-9]$/.test(e.key)) return { kind: 'interval', text: e.key };
  return null;
}

/** Digits with an optional unit (m, h, d, w, M) stay in the interval box; other letters belong to a symbol search. */
export const intervalBoxTarget = (text: string): 'interval' | 'symbol' =>
  /[a-zA-Z]/.test(text) && !/^\d+[mhdwM]?$/i.test(text) ? 'symbol' : 'interval';
