import type { PriceAlertItem } from '../types/chart';

/** True when the bid went through the alert's price in a direction the alert watches. */
export function alertHit(
  alert: Pick<PriceAlertItem, 'price' | 'condition'>,
  prevBid: number,
  curBid: number
): boolean {
  const up = prevBid < alert.price && curBid >= alert.price;
  const down = prevBid > alert.price && curBid <= alert.price;
  return (
    (alert.condition === 'CROSSING' && (up || down)) ||
    (alert.condition === 'CROSSING_UP' && up) ||
    (alert.condition === 'CROSSING_DOWN' && down)
  );
}
