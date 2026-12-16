/**
 * UI state (watchlist, Pine scripts, layout, settings: every `tv_*` key) is also kept by the
 * backend, so it is not lost when the app is opened from another address. The app keeps reading
 * localStorage; this module fills it from the backend before the app starts, then sends changes.
 */
const PREFIX = 'tv_';
const ENDPOINT = '/api/state';
const RECORD = 'pc_state_synced'; // fingerprints of what this address last shared with the backend
const FRESH = 'pc_state_fresh'; // this address started empty while the backend was unreachable

type Items = Record<string, string>;

/** The backend's values, as far as this page knows. */
let known: Items = {};

function localItems(): Items {
  const items: Items = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(PREFIX)) items[key] = localStorage.getItem(key) ?? '';
  }
  return items;
}

function fingerprint(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) hash = (hash * 33 + value.charCodeAt(i)) | 0;
  return `${value.length}:${hash}`;
}

function readRecord(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(RECORD) || '{}');
  } catch {
    return {};
  }
}

function remember(items: Items) {
  const record = readRecord();
  for (const [key, value] of Object.entries(items)) record[key] = fingerprint(value);
  localStorage.setItem(RECORD, JSON.stringify(record));
}

async function fetchServerItems(attempts: number): Promise<Items | null> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(ENDPOINT, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return (await res.json()).items as Items;
    } catch {
      // the backend may still be starting
    }
    if (i < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return null;
}

/** Bring localStorage and the backend together. False when the backend can't be reached. */
export async function loadUserState(attempts = 3): Promise<boolean> {
  const local = localItems();
  const server = await fetchServerItems(attempts);
  if (!server) {
    // Whatever the app writes now are defaults: the backend's values must win next time.
    if (Object.keys(local).length === 0) localStorage.setItem(FRESH, '1');
    return false;
  }
  const record = readRecord();
  const fresh = localStorage.getItem(FRESH) !== null;
  const agreed: Items = {};
  for (const [key, value] of Object.entries(server)) {
    const mine = local[key];
    // This address keeps its value if it changed since the last sync, or was never synced.
    if (fresh || mine === undefined || mine === value || record[key] === fingerprint(mine)) {
      localStorage.setItem(key, value);
      agreed[key] = value;
    }
  }
  localStorage.removeItem(FRESH);
  remember(agreed);
  known = server;
  await saveUserState();
  return true;
}

/** Send the keys that differ from what the backend has. */
export async function saveUserState(keepalive = false): Promise<void> {
  const changed: Items = {};
  for (const [key, value] of Object.entries(localItems())) {
    if (known[key] !== value) changed[key] = value;
  }
  if (Object.keys(changed).length === 0) return;
  try {
    const res = await fetch(ENDPOINT, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: changed }),
      keepalive,
    });
    if (!res.ok) return; // tried again on the next round
    known = { ...known, ...changed };
    remember(changed);
  } catch {
    // tried again on the next round
  }
}

export function startUserStateSync(intervalMs = 2000): void {
  window.setInterval(() => void saveUserState(), intervalMs);
  // ponytail: keepalive bodies are capped at 64 KB; a bigger change made in the last two
  // seconds before closing is sent on the next start instead.
  window.addEventListener('pagehide', () => void saveUserState(true));
}
