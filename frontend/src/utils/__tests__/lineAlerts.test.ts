import { describe, expect, it } from 'vitest';
import type { PriceAlertItem } from '../../types/chart';
import {
  alertsOnDrawings,
  canAlertOn,
  channelAt,
  describeDeleteWithAlerts,
  followDrawing,
  isChannelDrawing,
  lineFromDrawing,
  linePriceAt,
  sameLine,
} from '../lineAlerts';

const drawing = (name: string, points: Array<{ timestamp?: number; value?: number; dataIndex?: number }>) => ({
  id: 'd1',
  name,
  points,
});

describe('lineFromDrawing', () => {
  it('reads a horizontal line from one point', () => {
    const line = lineFromDrawing(drawing('horizontalStraightLine', [{ timestamp: 1000, value: 1.25 }]));
    expect(line).toMatchObject({ drawingId: 'd1', kind: 'horizontal', label: 'Horizontal line', p1: { value: 1.25 } });
  });
  it('reads a trend line, a ray and an extended line from two points', () => {
    for (const name of ['segment', 'rayLine', 'straightLine']) {
      const line = lineFromDrawing(drawing(name, [{ timestamp: 0, value: 1 }, { timestamp: 10, value: 2 }]));
      expect(line?.kind, name).toBe('slanted');
      expect(line?.p2).toEqual({ timestamp: 10, value: 2 });
    }
  });
  it('is null for a drawing that is not a line, or one still missing points', () => {
    expect(lineFromDrawing(drawing('rect', [{ timestamp: 0, value: 1 }, { timestamp: 1, value: 2 }]))).toBeNull();
    expect(lineFromDrawing(drawing('segment', [{ timestamp: 0, value: 1 }]))).toBeNull();
    expect(lineFromDrawing(drawing('segment', [{ dataIndex: 3 }, { dataIndex: 9 }]))).toBeNull();
  });
  it('knows which drawings can carry an alert', () => {
    expect(canAlertOn('segment')).toBe(true);
    expect(canAlertOn('fibonacciLine')).toBe(false);
  });
});

describe('linePriceAt', () => {
  it('stays on one price for a horizontal line, at any time', () => {
    const line = lineFromDrawing(drawing('horizontalRayLine', [{ timestamp: 1000, value: 50 }]))!;
    expect(linePriceAt(line, 0)).toBe(50);
    expect(linePriceAt(line, 9e12)).toBe(50);
  });
  it('follows the slope, also past the second point', () => {
    const line = lineFromDrawing(drawing('segment', [{ timestamp: 0, value: 100 }, { timestamp: 10, value: 110 }]))!;
    expect(linePriceAt(line, 0)).toBe(100);
    expect(linePriceAt(line, 5)).toBe(105);
    expect(linePriceAt(line, 30)).toBe(130);
  });
  it('is null for a line that stands straight up', () => {
    const line = lineFromDrawing(drawing('rayLine', [{ timestamp: 7, value: 1 }, { timestamp: 7, value: 2 }]))!;
    expect(linePriceAt(line, 100)).toBeNull();
  });
});

describe('sameLine', () => {
  it('tells a moved line from the same one', () => {
    const a = lineFromDrawing(drawing('segment', [{ timestamp: 0, value: 1 }, { timestamp: 10, value: 2 }]))!;
    const b = lineFromDrawing(drawing('segment', [{ timestamp: 0, value: 1 }, { timestamp: 10, value: 2 }]))!;
    const moved = lineFromDrawing(drawing('segment', [{ timestamp: 0, value: 1 }, { timestamp: 10, value: 3 }]))!;
    expect(sameLine(a, b)).toBe(true);
    expect(sameLine(a, moved)).toBe(false);
  });
});

describe('followDrawing', () => {
  const line = lineFromDrawing(drawing('segment', [{ timestamp: 0, value: 1 }, { timestamp: 10, value: 2 }]))!;
  const other = { ...line, drawingId: 'other' };

  it('moves every alert on the drawing to its new line and leaves the others', () => {
    const moved = followDrawing(
      { a1: line, a2: line, a3: other },
      { id: 'd1', name: 'segment', points: [{ timestamp: 0, value: 5 }, { timestamp: 10, value: 9 }] }
    )!;
    expect(moved.a1.p2).toEqual({ timestamp: 10, value: 9 });
    expect(moved.a2.p1.value).toBe(5);
    expect(moved.a3).toBe(other);
  });
  it('says nothing changed when the drawing is where it was, or is not a line now', () => {
    const same = { id: 'd1', name: 'segment', points: [{ timestamp: 0, value: 1 }, { timestamp: 10, value: 2 }] };
    expect(followDrawing({ a1: line }, same)).toBeNull();
    expect(followDrawing({ a1: line }, { id: 'd1', name: 'segment', points: [{ timestamp: 0, value: 1 }] })).toBeNull();
    expect(followDrawing({ a1: other }, same)).toBeNull();
  });
});

describe('channels', () => {
  // a rising line 100 -> 110 over 10 time units, the third point 6 above it
  const parallel = (third = { timestamp: 4, value: 110 }) =>
    lineFromDrawing(drawing('parallelStraightLine', [{ timestamp: 0, value: 100 }, { timestamp: 10, value: 110 }, third]))!;

  it('are channel drawings that can carry an alert', () => {
    expect(canAlertOn('parallelStraightLine')).toBe(true);
    expect(canAlertOn('flatTopBottom')).toBe(true);
    expect(isChannelDrawing('flatTopBottom')).toBe(true);
    expect(isChannelDrawing('segment')).toBe(false);
  });

  it('keep a parallel channel\'s second border alongside the first, through the third point', () => {
    const line = parallel();
    expect(line.kind).toBe('channel');
    // at time 4 the first border is at 104, the third point at 110: 6 above, and it stays 6 above
    expect(channelAt(line, 4)).toEqual({ upper: 110, lower: 104 });
    expect(channelAt(line, 0)).toEqual({ upper: 106, lower: 100 });
    expect(channelAt(line, 30)).toEqual({ upper: 136, lower: 130 });
  });

  it('say which border is the upper one whichever side the third point is on', () => {
    expect(channelAt(parallel({ timestamp: 4, value: 98 }), 4)).toEqual({ upper: 104, lower: 98 });
  });

  it('keep a flat top/bottom channel\'s second border level at the third point', () => {
    const line = lineFromDrawing(
      drawing('flatTopBottom', [{ timestamp: 0, value: 100 }, { timestamp: 10, value: 110 }, { timestamp: 3, value: 120 }])
    )!;
    expect(channelAt(line, 0)).toEqual({ upper: 120, lower: 100 });
    expect(channelAt(line, 10)).toEqual({ upper: 120, lower: 110 });
    // the sloped border climbs through the level one: the channel is the band between the two either way
    expect(channelAt(line, 30)).toEqual({ upper: 130, lower: 120 });
  });

  it('need three points and a first border that does not stand straight up', () => {
    expect(lineFromDrawing(drawing('parallelStraightLine', [{ timestamp: 0, value: 1 }, { timestamp: 5, value: 2 }]))).toBeNull();
    const up = [{ timestamp: 7, value: 1 }, { timestamp: 7, value: 2 }, { timestamp: 9, value: 5 }];
    expect(lineFromDrawing(drawing('parallelStraightLine', up))).toBeNull();
    expect(lineFromDrawing(drawing('flatTopBottom', up))).toBeNull();
  });

  it('give a single price (the upper border) to code that only knows lines, and no band for a line', () => {
    expect(linePriceAt(parallel(), 4)).toBe(110);
    expect(channelAt(lineFromDrawing(drawing('segment', [{ timestamp: 0, value: 1 }, { timestamp: 1, value: 2 }]))!, 0)).toBeNull();
  });

  it('move along: the third point alone changes the channel, and the alerts on it follow', () => {
    const line = parallel();
    expect(sameLine(line, parallel())).toBe(true);
    expect(sameLine(line, parallel({ timestamp: 4, value: 111 }))).toBe(false);
    const moved = followDrawing(
      { a1: line },
      { id: 'd1', name: 'parallelStraightLine', points: [{ timestamp: 0, value: 100 }, { timestamp: 10, value: 110 }, { timestamp: 4, value: 120 }] }
    )!;
    expect(channelAt(moved.a1, 4)).toEqual({ upper: 120, lower: 104 });
  });
});

describe('alertsOnDrawings and describeDeleteWithAlerts', () => {
  const alert = (id: string): PriceAlertItem => ({
    id,
    symbol: 'EURUSD',
    price: 1,
    condition: 'CROSSING',
    note: '',
    active: true,
    triggered: false,
  });
  const trend = lineFromDrawing(drawing('segment', [{ timestamp: 0, value: 1 }, { timestamp: 10, value: 2 }]))!;
  const channel = { ...parallelLine(), drawingId: 'd2' };
  function parallelLine() {
    return lineFromDrawing(drawing('parallelStraightLine', [{ timestamp: 0, value: 1 }, { timestamp: 9, value: 2 }, { timestamp: 4, value: 5 }]))!;
  }
  const lines = { a1: trend, a2: channel };
  const alerts = [alert('a1'), alert('a2'), alert('plain')];

  it('finds the alerts that follow the drawings, and none for plain price alerts', () => {
    expect(alertsOnDrawings(alerts, lines, ['d1']).map((a) => a.id)).toEqual(['a1']);
    expect(alertsOnDrawings(alerts, lines, ['d1', 'd2']).map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(alertsOnDrawings(alerts, lines, ['nothing'])).toEqual([]);
  });

  it('asks with the alert going too as the main answer, and offers keeping a line alert', () => {
    const ask = describeDeleteWithAlerts([alert('a1')], lines);
    expect(ask).toMatchObject({ confirmLabel: 'Delete both', alt: 'Keep alert', tone: 'sell' });
    expect(describeDeleteWithAlerts([alert('a1'), alert('a2')], lines).alt).toBe('Keep alerts');
  });

  it('offers no keeping for a channel alert, which cannot stand without its channel', () => {
    const ask = describeDeleteWithAlerts([alert('a2')], lines);
    expect(ask.alt).toBeUndefined();
    expect(ask.message).toContain('cannot stay');
  });
});
