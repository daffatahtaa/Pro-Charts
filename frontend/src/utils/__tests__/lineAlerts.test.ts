import { describe, expect, it } from 'vitest';
import { canAlertOn, followDrawing, lineFromDrawing, linePriceAt, sameLine } from '../lineAlerts';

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
