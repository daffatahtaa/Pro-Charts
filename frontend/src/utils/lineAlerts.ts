import type { DrawingItem } from '../types/chart';

/** A drawing a price alert follows: a price level, or a slanted line through two points. */
export interface AlertLine {
  drawingId: string;
  kind: 'horizontal' | 'slanted';
  /** What the drawing is called in the alert list: "Trend line", "Horizontal line"… */
  label: string;
  p1: { timestamp: number; value: number };
  p2?: { timestamp: number; value: number };
}

const LINES: Record<string, Pick<AlertLine, 'kind' | 'label'>> = {
  horizontalStraightLine: { kind: 'horizontal', label: 'Horizontal line' },
  horizontalRayLine: { kind: 'horizontal', label: 'Horizontal ray' },
  segment: { kind: 'slanted', label: 'Trend line' },
  rayLine: { kind: 'slanted', label: 'Ray' },
  straightLine: { kind: 'slanted', label: 'Extended line' },
};

export const canAlertOn = (drawingName: string): boolean => drawingName in LINES;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** The line a drawing draws, or null when it is not a line an alert can follow (or has no points yet). */
export function lineFromDrawing(d: Pick<DrawingItem, 'id' | 'name' | 'points'>): AlertLine | null {
  const spec = LINES[d.name];
  if (!spec) return null;
  const pts = (d.points ?? []).filter((p) => finite(p.value) && finite(p.timestamp));
  if (pts.length < (spec.kind === 'horizontal' ? 1 : 2)) return null;
  const point = (p: (typeof pts)[number]) => ({ timestamp: p.timestamp as number, value: p.value as number });
  return {
    drawingId: d.id,
    ...spec,
    p1: point(pts[0]),
    ...(spec.kind === 'slanted' ? { p2: point(pts[1]) } : {}),
  };
}

/**
 * The line's price at a time. A slanted line goes on past its second point, because an alert on a
 * trend line is there to catch the price meeting it later. Null for a line that stands straight up.
 */
export function linePriceAt(line: AlertLine, timestamp: number): number | null {
  if (line.kind === 'horizontal' || !line.p2) return line.p1.value;
  const dt = line.p2.timestamp - line.p1.timestamp;
  if (dt === 0) return null;
  return line.p1.value + ((line.p2.value - line.p1.value) * (timestamp - line.p1.timestamp)) / dt;
}

/**
 * The alert lines after a drawing was moved: every alert on that drawing takes the drawing's new line.
 * Null when nothing changed (or the drawing is not a line any more).
 */
export function followDrawing(
  lines: Record<string, AlertLine>,
  drawing: Pick<DrawingItem, 'id' | 'name' | 'points'>
): Record<string, AlertLine> | null {
  const next = lineFromDrawing(drawing);
  if (!next) return null;
  const moved = Object.entries(lines).filter(([, l]) => l.drawingId === drawing.id && !sameLine(l, next));
  if (moved.length === 0) return null;
  const result = { ...lines };
  for (const [id] of moved) result[id] = next;
  return result;
}

export function sameLine(a: AlertLine, b: AlertLine): boolean {
  return (
    a.drawingId === b.drawingId &&
    a.kind === b.kind &&
    a.p1.timestamp === b.p1.timestamp &&
    a.p1.value === b.p1.value &&
    a.p2?.timestamp === b.p2?.timestamp &&
    a.p2?.value === b.p2?.value
  );
}
