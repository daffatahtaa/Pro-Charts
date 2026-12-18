import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadUserState, saveUserState, syncWhenBackendIsUp } from '../userState';

/** One browser origin's localStorage. */
class FakeStorage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return Array.from(this.data.keys())[i] ?? null;
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

let server: Record<string, string>;
let online: boolean;
const puts: Array<Record<string, string>> = [];
let answer: boolean; // the user's reply when asked whose values to use: OK = the backend's
const confirm = vi.fn(() => answer);
const BACKUP = 'pc_state_backup';

function use(storage: FakeStorage) {
  vi.stubGlobal('localStorage', storage);
  return storage;
}

beforeEach(() => {
  server = {};
  online = true;
  puts.length = 0;
  answer = true;
  confirm.mockClear();
  vi.stubGlobal('window', { confirm });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (!online) throw new Error('connection refused');
      if (init?.method === 'PUT') {
        const { items } = JSON.parse(String(init.body));
        puts.push(items);
        Object.assign(server, items);
      }
      return { ok: true, json: async () => ({ items: { ...server } }) };
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('user state', () => {
  it('moves the state of the address in use to the backend, and on to a new address', async () => {
    const old = use(new FakeStorage());
    old.setItem('tv_watchlist_items', '["GOLD"]');
    old.setItem('unrelated', '1');
    expect(await loadUserState(1)).toBe(true);
    expect(server).toEqual({ tv_watchlist_items: '["GOLD"]' });

    const next = use(new FakeStorage());
    await loadUserState(1);
    expect(next.getItem('tv_watchlist_items')).toBe('["GOLD"]');
    expect(confirm).not.toHaveBeenCalled(); // nothing differed
  });

  it('keeps what changed here, and takes the backend value for what did not', async () => {
    const storage = use(new FakeStorage());
    storage.setItem('tv_fav_tools', 'a');
    storage.setItem('tv_timezone', 'UTC');
    await loadUserState(1);

    storage.setItem('tv_fav_tools', 'changed here');
    server.tv_timezone = 'changed elsewhere';
    await loadUserState(1);

    expect(server.tv_fav_tools).toBe('changed here');
    expect(storage.getItem('tv_timezone')).toBe('changed elsewhere');
    expect(confirm).not.toHaveBeenCalled();
  });

  /** A browser that has never synced and holds other values than the backend. */
  function otherBrowser() {
    server.tv_watchlist_items = 'saved on the computer';
    const storage = use(new FakeStorage());
    storage.setItem('tv_watchlist_items', 'in this browser');
    storage.setItem('tv_fav_tools', 'only here');
    return storage;
  }

  it.each([
    ['saved on the computer', 'OK', 'in this browser'],
    ['in this browser', 'Cancel', 'saved on the computer'],
  ])('keeps "%s" when a new address answers %s, and backs up the other', async (kept, button, lost) => {
    answer = button === 'OK';
    const storage = otherBrowser();
    expect(await loadUserState(1)).toBe(true);
    expect(storage.getItem('tv_watchlist_items')).toBe(kept);
    expect(server).toEqual({ tv_watchlist_items: kept, tv_fav_tools: 'only here' });
    expect(JSON.parse(storage.getItem(BACKUP)!)).toEqual({ tv_watchlist_items: lost });

    await loadUserState(1);
    expect(confirm).toHaveBeenCalledTimes(1); // asked once
  });

  it('overwrites nothing when the losing values cannot be backed up', async () => {
    const storage = otherBrowser();
    const set = storage.setItem.bind(storage);
    storage.setItem = (key, value) => {
      if (key === BACKUP) throw new Error('quota exceeded');
      set(key, value);
    };
    expect(await loadUserState(1)).toBe(false);
    expect(storage.getItem('tv_watchlist_items')).toBe('in this browser');
    expect(server).toEqual({ tv_watchlist_items: 'saved on the computer' });

    await loadUserState(1);
    expect(confirm).toHaveBeenCalledTimes(2); // nothing was settled, so it asks again
  });

  it('changes nothing without a backend, and asks before what was written meanwhile is replaced', async () => {
    const storage = use(new FakeStorage());
    online = false;
    expect(await loadUserState(1)).toBe(false);
    storage.setItem('tv_watchlist_items', 'written while offline');

    online = true;
    server.tv_watchlist_items = 'the real one';
    await loadUserState(1);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(storage.getItem('tv_watchlist_items')).toBe('the real one');
    expect(storage.getItem(BACKUP)).toContain('written while offline');
    expect(puts).toEqual([]);
  });

  it('sends only the keys that changed', async () => {
    const storage = use(new FakeStorage());
    storage.setItem('tv_fav_pos', '1');
    storage.setItem('tv_pinned_tfs', '2');
    await loadUserState(1);
    puts.length = 0;

    await saveUserState();
    storage.setItem('tv_fav_pos', '3');
    await saveUserState();
    await saveUserState();
    expect(puts).toEqual([{ tv_fav_pos: '3' }]);
  });
});

describe('a page that opened before the backend was ready', () => {
  it('waits for the backend, then asks for a reload when its values replaced the page\'s', async () => {
    const storage = use(new FakeStorage());
    storage.setItem('tv_watchlist_items', '["OLD"]');
    await loadUserState(1); // synced once, nothing changed here since
    server.tv_watchlist_items = '["NEW"]'; // saved from another address meanwhile
    online = false;
    const done = syncWhenBackendIsUp(5);
    await new Promise((resolve) => setTimeout(resolve, 30)); // still waiting
    expect(storage.getItem('tv_watchlist_items')).toBe('["OLD"]');
    online = true;
    expect(await done).toEqual({ ok: true, applied: true });
    expect(storage.getItem('tv_watchlist_items')).toBe('["NEW"]');
  });

  it('does not ask for a reload when nothing in the page changed', async () => {
    const storage = use(new FakeStorage());
    storage.setItem('tv_watchlist_items', '["SAME"]');
    await loadUserState(1);
    expect(await syncWhenBackendIsUp(5)).toEqual({ ok: true, applied: false });
  });
});
