import { describe, expect, it } from 'vitest';
import { PositionItem } from '../../types/chart';
import { bulkTargets } from '../bulkScope';

const position = (ticket: number, symbol: string, source: PositionItem['source']) =>
  ({ ticket, symbol, source }) as PositionItem;

const positions = [
  position(1, 'GOLD', 'pro-charts'),
  position(2, 'GOLD', 'ea'),
  position(3, 'BITCOIN', 'manual'),
  position(4, 'BITCOIN', 'ea'),
];
const tickets = (...args: Parameters<typeof bulkTargets>) => bulkTargets(...args).map((p) => p.ticket);

describe('bulkTargets', () => {
  it('leaves other EAs out of All and Pair', () => {
    expect(tickets(positions, 'all', '', [], false)).toEqual([1, 3]);
    expect(tickets(positions, 'pair', 'GOLD', [], false)).toEqual([1]);
  });

  it('takes them when asked to', () => {
    expect(tickets(positions, 'all', '', [], true)).toEqual([1, 2, 3, 4]);
    expect(tickets(positions, 'pair', 'BITCOIN', [], true)).toEqual([3, 4]);
  });

  it('takes exactly what the user ticked', () => {
    expect(tickets(positions, 'selected', '', [4, 1, 99], false)).toEqual([1, 4]);
  });
});
