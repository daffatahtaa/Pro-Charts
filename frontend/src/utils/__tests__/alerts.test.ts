import { describe, expect, it } from 'vitest';
import { ALERT_HISTORY_LIMIT, alertHit, parseHistory, pushHistory } from '../alerts';

describe('alertHit', () => {
  it('fires when the price crosses up and the alert watches upward moves', () => {
    expect(alertHit({ price: 10, condition: 'CROSSING_UP' }, 9.9, 10)).toBe(true);
    expect(alertHit({ price: 10, condition: 'CROSSING_UP' }, 10.5, 11)).toBe(false);
  });

  it('fires when the price crosses down and the alert watches downward moves', () => {
    expect(alertHit({ price: 10, condition: 'CROSSING_DOWN' }, 10.1, 10)).toBe(true);
    expect(alertHit({ price: 10, condition: 'CROSSING_DOWN' }, 9, 9.5)).toBe(false);
  });

  it('fires either way for a plain crossing, and not without a cross', () => {
    expect(alertHit({ price: 10, condition: 'CROSSING' }, 9, 11)).toBe(true);
    expect(alertHit({ price: 10, condition: 'CROSSING' }, 11, 9)).toBe(true);
    expect(alertHit({ price: 10, condition: 'CROSSING' }, 8, 9)).toBe(false);
  });
});

const entry = (n: number) => ({
  id: `h${n}`,
  alertId: 'a1',
  symbol: 'EURUSD',
  condition: 'CROSSING' as const,
  price: 1.1,
  at: n,
  note: '',
});

describe('alert history', () => {
  it('puts the newest alert on top and drops the oldest past the limit', () => {
    let history = [] as ReturnType<typeof parseHistory>;
    for (let i = 0; i < ALERT_HISTORY_LIMIT + 5; i++) history = pushHistory(history, entry(i));
    expect(history).toHaveLength(ALERT_HISTORY_LIMIT);
    expect(history[0].at).toBe(ALERT_HISTORY_LIMIT + 4);
    expect(history[ALERT_HISTORY_LIMIT - 1].at).toBe(5);
  });
  it('is read back as a list, whatever was saved', () => {
    expect(parseHistory(JSON.stringify([entry(1), entry(2)]))).toHaveLength(2);
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory('not json')).toEqual([]);
    expect(parseHistory('{"0":{"id":"x"}}')).toEqual([]);
  });
});
