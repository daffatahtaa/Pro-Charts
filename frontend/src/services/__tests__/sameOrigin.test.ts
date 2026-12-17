import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { streamUrl } from '../ws';

afterEach(() => vi.unstubAllGlobals());

describe('the app talks to the origin that served it', () => {
  it('calls the API with a relative URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    await api.getStatus();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/mt5/status');
  });

  it('opens the stream socket on the same host', () => {
    expect(streamUrl({ protocol: 'http:', host: '127.0.0.1:5273' })).toBe('ws://127.0.0.1:5273/ws/stream');
    expect(streamUrl({ protocol: 'https:', host: 'localhost' })).toBe('wss://localhost/ws/stream');
  });
});
