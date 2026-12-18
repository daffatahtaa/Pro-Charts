/**
 * UI state (watchlist, Pine scripts, layout, settings: every `tv_*` key) is also kept by the
 * backend, so it is not lost when the app is opened from another address. The app keeps reading
 * localStorage; this module fills it from the backend before the app starts, then sends changes.
 */
const PREFIX = 'tv_';
const ENDPOINT = '/api/state';
const RECORD = 'pc_state_synced'; // fingerprints of what this address last shared with the backend
const BACKUP = 'pc_state_backup'; // the values that lost when this address first synced
const QUESTION =
  'This browser has other settings (watchlist, scripts, layout) than the ones saved on this computer.\n\n' +
  'OK: use the ones saved on this computer.\n' +
  "Cancel: keep this browser's.\n\n" +
  'The other copy stays in this browser as a backup.';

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

/**
 * Bring localStorage and the backend together. False when they could not be: no backend, or no
 * room to back up what would be replaced. Nothing is synced then.
 */
export async function loadUserState(attempts = 3): Promise<boolean> {
  const local = localItems();
  const server = await fetchServerItems(attempts);
  if (!server) return false;

  // An address that never synced may hold an old or default setup, or the only good one:
  // only the user knows which side to keep.
  const synced = localStorage.getItem(RECORD) !== null;
  const differing = synced
    ? []
    : Object.keys(server).filter((key) => local[key] !== undefined && local[key] !== server[key]);
  let useSaved = false;
  if (differing.length > 0) {
    useSaved = window.confirm(QUESTION);
    const losing = useSaved ? local : server;
    try {
      localStorage.setItem(BACKUP, JSON.stringify(Object.fromEntries(differing.map((key) => [key, losing[key]]))));
    } catch {
      return false;
    }
  }

  const record = readRecord();
  const agreed: Items = {};
  for (const [key, value] of Object.entries(server)) {
    const mine = local[key];
    // After a sync, a value changed here since then stays; before the first, the answer decides.
    const takeSaved = synced ? record[key] === fingerprint(mine ?? '') : useSaved;
    if (mine === undefined || mine === value || takeSaved) {
      localStorage.setItem(key, value);
      agreed[key] = value;
    }
  }
  remember(agreed);
  known = server;
  await saveUserState();
  return true;
}

/**
 * For a page that opened before the backend was ready: wait for it, then bring the two together.
 * `applied` says that the backend's values replaced ones the page had already started with, so the
 * page should reload to show them.
 */
export async function syncWhenBackendIsUp(intervalMs = 5000): Promise<{ ok: boolean; applied: boolean }> {
  while ((await fetchServerItems(1)) === null) await new Promise((resolve) => setTimeout(resolve, intervalMs));
  const before = JSON.stringify(localItems());
  const ok = await loadUserState(1);
  return { ok, applied: ok && JSON.stringify(localItems()) !== before };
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
