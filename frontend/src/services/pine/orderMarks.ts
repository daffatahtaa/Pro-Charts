// The fills of a strategy on the chart: a triangle at the fill price, pointing up for what is bought and down for
// what is sold, with the id of the order beside it.

import type { PaintView } from './drawPaint';
import { paintGlyph } from './glyphs';
import type { Marker } from './strategyBroker';

const BUY = '#26A69A';
const SELL = '#EF5350';
const R = 5;

/** a marker is a buy when it opens a long trade or closes a short one */
const isBuy = (m: Marker): boolean => (m.kind === 'entry') === (m.dir === 'long');

const short = (text: string, max = 16): string => (text.length > max ? `${text.slice(0, max - 1)}\u2026` : text);

export function paintOrders(v: PaintView & { from: number; to: number }, markers: ReadonlyArray<Marker>): void {
  if (markers.length === 0) return;
  const { ctx } = v;
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const stacked = new Map<string, number>();
  for (const m of markers) {
    if (m.bar < v.from || m.bar > v.to || !Number.isFinite(m.price)) continue;
    const buy = isBuy(m);
    const x = v.x(m.bar);
    const y = v.y(m.price);
    const key = `${m.bar}:${buy}`;
    const used = stacked.get(key) ?? 0;
    stacked.set(key, used + 2 * R + 12);
    // the point of the triangle is at the price; the text goes beyond its base
    const cy = buy ? y + R + 1 + used : y - R - 1 - used;
    const color = buy ? BUY : SELL;
    paintGlyph(ctx, buy ? 'triangleup' : 'triangledown', x, cy, R, color);
    ctx.fillStyle = color;
    ctx.fillText(short(m.id), x, buy ? cy + R + 7 : cy - R - 7);
  }
}
