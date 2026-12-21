import { describe, expect, it } from 'vitest';
import { ALERT_HISTORY_LIMIT, alertHit, channelHit, levelHit, parseHistory, pushHistory } from '../alerts';
import { lineFromDrawing } from '../lineAlerts';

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

describe('channelHit', () => {
  const band = { upper: 110, lower: 100 };

  it('enters the channel from above or below, at the border it came through', () => {
    expect(channelHit('ENTERING_CHANNEL', band, 112, 108)).toBe(110);
    expect(channelHit('ENTERING_CHANNEL', band, 98, 102)).toBe(100);
    expect(channelHit('ENTERING_CHANNEL', band, 112, 110)).toBe(110); // touching the border is inside
    expect(channelHit('ENTERING_CHANNEL', band, 105, 108)).toBeNull();
    expect(channelHit('ENTERING_CHANNEL', band, 112, 115)).toBeNull();
  });

  it('exits the channel above or below, at the border it left through', () => {
    expect(channelHit('EXITING_CHANNEL', band, 108, 111)).toBe(110);
    expect(channelHit('EXITING_CHANNEL', band, 102, 99)).toBe(100);
    expect(channelHit('EXITING_CHANNEL', band, 108, 110)).toBeNull(); // on the border is still inside
    expect(channelHit('EXITING_CHANNEL', band, 98, 112)).toBeNull(); // through and out the far side: it was never in
  });

  it('crosses the upper or the lower border either way, and ignores the other one', () => {
    expect(channelHit('CROSSING_UPPER', band, 108, 111)).toBe(110);
    expect(channelHit('CROSSING_UPPER', band, 112, 109)).toBe(110);
    expect(channelHit('CROSSING_UPPER', band, 101, 108)).toBeNull();
    expect(channelHit('CROSSING_LOWER', band, 102, 99)).toBe(100);
    expect(channelHit('CROSSING_LOWER', band, 98, 101)).toBe(100);
    expect(channelHit('CROSSING_LOWER', band, 108, 111)).toBeNull();
  });

  it('does nothing for a price condition', () => {
    expect(channelHit('CROSSING', band, 98, 112)).toBeNull();
  });
});

describe('levelHit', () => {
  const channel = lineFromDrawing({
    id: 'd',
    name: 'parallelStraightLine',
    points: [{ timestamp: 0, value: 100 }, { timestamp: 10, value: 100 }, { timestamp: 5, value: 110 }],
  })!;
  const trend = lineFromDrawing({ id: 'd', name: 'segment', points: [{ timestamp: 0, value: 100 }, { timestamp: 10, value: 110 }] })!;

  it('is the alert\'s own price for a plain alert', () => {
    expect(levelHit({ price: 10, condition: 'CROSSING_UP' }, undefined, 0, 9, 11)).toBe(10);
    expect(levelHit({ price: 10, condition: 'CROSSING_UP' }, undefined, 0, 11, 12)).toBeNull();
  });

  it('is the line\'s price at that time for an alert on a line', () => {
    // the line is at 105 at time 5, at 110 at time 10
    expect(levelHit({ price: 100, condition: 'CROSSING_UP' }, trend, 5, 104, 106)).toBe(105);
    expect(levelHit({ price: 100, condition: 'CROSSING_UP' }, trend, 10, 104, 106)).toBeNull();
  });

  it('is the border that was crossed for an alert on a channel', () => {
    expect(levelHit({ price: 0, condition: 'EXITING_CHANNEL' }, channel, 5, 108, 111)).toBe(110);
    expect(levelHit({ price: 0, condition: 'ENTERING_CHANNEL' }, channel, 5, 98, 101)).toBe(100);
  });

  it('never fires for a line that stands straight up', () => {
    const up = lineFromDrawing({ id: 'd', name: 'rayLine', points: [{ timestamp: 7, value: 1 }, { timestamp: 7, value: 2 }] })!;
    expect(levelHit({ price: 1, condition: 'CROSSING' }, up, 0, 0, 5)).toBeNull();
  });
});
