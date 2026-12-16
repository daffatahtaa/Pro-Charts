import { describe, expect, it } from 'vitest';
import { feedLabel } from '../feedStatus';

describe('feedLabel', () => {
  it('only says LIVE when the terminal is connected', () => {
    expect(feedLabel({ connected: true, mode: 'mt5' })).toBe('MT5 LIVE');
    expect(feedLabel({ connected: false, mode: 'sim' })).toBe('SIMULATED');
    expect(feedLabel({ connected: false, mode: 'offline' })).toBe('MT5 OFFLINE');
    expect(feedLabel(null)).toBe('MT5 OFFLINE');
  });
});
