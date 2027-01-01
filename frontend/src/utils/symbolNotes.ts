// One free-text note per symbol. The `tv_` key is also kept by the backend (see userState.ts).
const KEY = 'tv_symbol_notes';
export const NOTE_MAX = 2000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function readAll(store: Store): Record<string, string> {
  try {
    const all = JSON.parse(store.getItem(KEY) || '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

export function loadNote(symbol: string, store: Store = localStorage): string {
  const note = readAll(store)[symbol];
  return typeof note === 'string' ? note : '';
}

/** Keep the note; an empty one is removed. */
export function saveNote(symbol: string, note: string, store: Store = localStorage): void {
  const all = readAll(store);
  if (note.trim()) all[symbol] = note.slice(0, NOTE_MAX);
  else delete all[symbol];
  try {
    store.setItem(KEY, JSON.stringify(all));
  } catch {
    // storage is full: the note stays on screen
  }
}
