import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadUserState, saveUserState } from '../userState';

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

function use(storage: FakeStorage) {
  vi.stubGlobal('localStorage', storage);
  return storage;
}

beforeEach(() => {
  server = {};
  online = true;
  puts.length = 0;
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
  });

  it('never overwrites the state of an address that has not synced before', async () => {
    server.tv_watchlist_items = 'defaults from another address';
    const old = use(new FakeStorage());
    old.setItem('tv_watchlist_items', 'mine');
    await loadUserState(1);
    expect(old.getItem('tv_watchlist_items')).toBe('mine');
    expect(server.tv_watchlist_items).toBe('mine');
  });

  it('changes nothing without a backend, and does not push defaults over it later', async () => {
    const storage = use(new FakeStorage());
    online = false;
    expect(await loadUserState(1)).toBe(false);
    storage.setItem('tv_watchlist_items', 'defaults the app wrote');

    online = true;
    server.tv_watchlist_items = 'the real one';
    await loadUserState(1);
    expect(storage.getItem('tv_watchlist_items')).toBe('the real one');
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
