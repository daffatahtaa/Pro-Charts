import type { DrawingItem, PriceAlertItem } from '../types/chart';
import type { ConfirmRequest } from './orderSummary';

type Spot = { timestamp: number; value: number };

/** A drawing a price alert follows: a price level, a slanted line through two points, or a channel of two lines. */
export interface AlertLine {
  drawingId: string;
  kind: 'horizontal' | 'slanted' | 'channel';
  /** What the drawing is called in the alert list: "Trend line", "Horizontal line"… */
  label: string;
  p1: Spot;
  p2?: Spot;
  /** A channel's second border, as a line of its own; p1 and p2 are the first */
  other?: { p1: Spot; p2: Spot };
}

const LINES: Record<string, Pick<AlertLine, 'kind' | 'label'>> = {
  horizontalStraightLine: { kind: 'horizontal', label: 'Horizontal line' },
  horizontalRayLine: { kind: 'horizontal', label: 'Horizontal ray' },
  segment: { kind: 'slanted', label: 'Trend line' },
  rayLine: { kind: 'slanted', label: 'Ray' },
  straightLine: { kind: 'slanted', label: 'Extended line' },
  parallelStraightLine: { kind: 'channel', label: 'Parallel channel' },
  flatTopBottom: { kind: 'channel', label: 'Flat top/bottom channel' },
};

export const canAlertOn = (drawingName: string): boolean => drawingName in LINES;
export const isChannelDrawing = (drawingName: string): boolean => LINES[drawingName]?.kind === 'channel';

/** A line through two points, at a time; null for one that stands straight up. */
function along(p1: Spot, p2: Spot, timestamp: number): number | null {
  const dt = p2.timestamp - p1.timestamp;
  if (dt === 0) return null;
  return p1.value + ((p2.value - p1.value) * (timestamp - p1.timestamp)) / dt;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** The line a drawing draws, or null when it is not a line an alert can follow (or has no points yet). */
export function lineFromDrawing(d: Pick<DrawingItem, 'id' | 'name' | 'points'>): AlertLine | null {
  const spec = LINES[d.name];
  if (!spec) return null;
  const pts = (d.points ?? []).filter((p) => finite(p.value) && finite(p.timestamp));
  if (pts.length < { horizontal: 1, slanted: 2, channel: 3 }[spec.kind]) return null;
  const point = (p: (typeof pts)[number]) => ({ timestamp: p.timestamp as number, value: p.value as number });
  const line: AlertLine = { drawingId: d.id, ...spec, p1: point(pts[0]) };
  if (spec.kind === 'horizontal') return line;
  line.p2 = point(pts[1]);
  if (spec.kind === 'slanted') return line;
  // A channel: its second border runs level through the third point (flat top/bottom) or alongside the first
  const third = point(pts[2]);
  const at = along(line.p1, line.p2, third.timestamp);
  if (at === null) return null;
  const shift = third.value - at;
  const level = d.name === 'flatTopBottom';
  line.other = {
    p1: { ...line.p1, value: level ? third.value : line.p1.value + shift },
    p2: { ...line.p2, value: level ? third.value : line.p2.value + shift },
  };
  return line;
}

/**
 * The line's price at a time. A slanted line goes on past its second point, because an alert on a
 * trend line is there to catch the price meeting it later. Null for a line that stands straight up.
 * For a channel it is the upper border; see `channelAt` for both.
 */
export function linePriceAt(line: AlertLine, timestamp: number): number | null {
  if (line.kind === 'horizontal' || !line.p2) return line.p1.value;
  if (line.kind === 'channel') return channelAt(line, timestamp)?.upper ?? null;
  return along(line.p1, line.p2, timestamp);
}

/** Where a channel's two borders are at a time (they go on past the drawn ends); null when it is not a channel or stands straight up. */
export function channelAt(line: AlertLine, timestamp: number): { upper: number; lower: number } | null {
  if (line.kind !== 'channel' || !line.p2 || !line.other) return null;
  const a = along(line.p1, line.p2, timestamp);
  const b = along(line.other.p1, line.other.p2, timestamp);
  if (a === null || b === null) return null;
  return { upper: Math.max(a, b), lower: Math.min(a, b) };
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

const sameSpot = (a?: Spot, b?: Spot) => a?.timestamp === b?.timestamp && a?.value === b?.value;

export function sameLine(a: AlertLine, b: AlertLine): boolean {
  return (
    a.drawingId === b.drawingId &&
    a.kind === b.kind &&
    sameSpot(a.p1, b.p1) &&
    sameSpot(a.p2, b.p2) &&
    sameSpot(a.other?.p1, b.other?.p1) &&
    sameSpot(a.other?.p2, b.other?.p2)
  );
}

/** The alerts that follow any of these drawings. */
export function alertsOnDrawings(
  alerts: PriceAlertItem[],
  lines: Record<string, AlertLine>,
  drawingIds: string[]
): PriceAlertItem[] {
  return alerts.filter((a) => lines[a.id] && drawingIds.includes(lines[a.id].drawingId));
}

/**
 * What to ask before drawings that carry alerts are deleted. The alerts going along is the main answer;
 * "Keep alert" is offered when a line alert can stay as a plain price alert (a channel's cannot).
 */
export function describeDeleteWithAlerts(
  alerts: PriceAlertItem[],
  lines: Record<string, AlertLine>
): ConfirmRequest {
  const channels = alerts.filter((a) => lines[a.id]?.kind === 'channel').length;
  const plain = alerts.length - channels;
  const many = alerts.length > 1;
  const message = [
    `${many ? `${alerts.length} alerts follow` : 'An alert follows'} what you are deleting.`,
    plain > 0
      ? `"Keep alert" turns ${plain > 1 ? 'them' : 'it'} into ${plain > 1 ? 'plain price alerts' : 'a plain price alert'} at the line's price now${channels > 0 ? '; channel alerts always go with their channel' : ''}.`
      : 'A channel alert cannot stay without its channel.',
  ].join('\n');
  return {
    title: many ? 'Delete with their alerts?' : 'Delete with its alert?',
    message,
    confirmLabel: 'Delete both',
    tone: 'sell',
    ...(plain > 0 ? { alt: many ? 'Keep alerts' : 'Keep alert' } : {}),
  };
}
