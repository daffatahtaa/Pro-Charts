import { describe, expect, it } from 'vitest';
import { Broker, defaultConfig, pathOf, priceAt, touch } from '../strategyBroker';
import type { BrokerConfig } from '../strategyBroker';
import type { Bar } from '../values';

const T0 = Date.UTC(2024, 0, 1);
const bar = (o: number, h: number, l: number, c: number, i = 0): Bar => ({ time: T0 + i * 3600000, open: o, high: h, low: l, close: c, volume: 1 });

const config = (over: Partial<BrokerConfig> = {}): BrokerConfig => ({ ...defaultConfig(), initialCapital: 10000, mintick: 0.01, ...over });

/** run the bars through a broker; `act(i, broker)` is the script, called after the bar's fills like a script would be */
function play(bars: Bar[], act: (i: number, b: Broker) => void, over: Partial<BrokerConfig> = {}): Broker {
  const broker = new Broker(config(over));
  bars.forEach((b, i) => {
    broker.beginBar(i, b);
    act(i, broker);
    broker.endBar(i, b);
  });
  return broker;
}

describe('the price path of a bar', () => {
  it('goes to the nearer extreme first', () => {
    expect(pathOf(bar(100, 103, 90, 95))).toEqual([100, 103, 90, 95]);
    expect(pathOf(bar(100, 110, 97, 95))).toEqual([100, 97, 110, 95]);
    expect(pathOf(bar(100, 106, 94, 100))).toEqual([100, 106, 94, 100]);
  });
  it('finds a price and where the path first touches a level', () => {
    const path = pathOf(bar(100, 110, 97, 105)); // 100, 97, 110, 105
    expect(priceAt(path, 0)).toBe(100);
    expect(priceAt(path, 0.5)).toBeCloseTo(98.5, 12);
    expect(priceAt(path, 2.5)).toBeCloseTo(107.5, 12);
    expect(touch(path, 98, 0)).toBeCloseTo(2 / 3, 12);
    expect(touch(path, 105, 0)).toBeCloseTo(1 + 8 / 13, 12);
    expect(touch(path, 105, 1.9)).toBe(3); // the first touch is behind it; the path comes back to 105 at the close
    expect(touch(path, 120, 0)).toBeNull();
    expect(touch(path, 98, 1.5)).toBeNull(); // the path passed 98 before 1.5 and does not come back
  });
});

describe('market orders', () => {
  it('fill at the next open', () => {
    const b = play([bar(100, 101, 99, 100, 0), bar(102, 103, 101, 104, 1)], (i, br) => { if (i === 0) br.entry('L', 1); });
    expect(b.positionSize).toBe(1);
    expect(b.positionAvgPrice).toBe(102);
    expect(b.positionEntryName).toBe('L');
    expect(b.s.markers).toEqual([{ bar: 1, time: T0 + 3600000, price: 102, kind: 'entry', dir: 'long', id: 'L', qty: 1 }]);
    expect(b.openProfit()).toBeCloseTo(2, 12);
    expect(b.s.curve.map((p) => p.equity)).toEqual([10000, 10002]);
  });

  it('fill at the close of the same bar with process_orders_on_close', () => {
    const b = play([bar(100, 101, 99, 100.5, 0), bar(102, 103, 101, 104, 1)], (i, br) => { if (i === 0) br.entry('L', 1); }, { processOnClose: true });
    expect(b.s.trades[0].entryBar).toBe(0);
    expect(b.positionAvgPrice).toBe(100.5);
  });

  it('close an entry by its id at the next open, and close_all closes everything', () => {
    const bars = [bar(100, 101, 99, 100, 0), bar(100, 101, 99, 100, 1), bar(102, 103, 101, 102, 2), bar(104, 105, 103, 104, 3)];
    const b = play(bars, (i, br) => {
      if (i === 0) br.entry('L', 1);
      if (i === 1) br.close('L');
    });
    expect(b.positionSize).toBe(0);
    expect(b.s.closed).toHaveLength(1);
    expect(b.s.closed[0]).toMatchObject({ exitPrice: 102, exitId: 'Close entry(s) order L', profit: 2, exitBar: 2 });
    const all = play(bars, (i, br) => {
      if (i === 0) { br.entry('A', 1); br.entry('B', -1); }
      if (i === 1) br.closeAll({ comment: 'flat' });
    }, { pyramiding: 2 });
    expect(all.positionSize).toBe(0);
    expect(all.s.closed[all.s.closed.length - 1].exitComment).toBe('flat');
  });

  it('can close part of a trade', () => {
    const b = play([bar(100, 100, 100, 100, 0), bar(100, 100, 100, 100, 1), bar(110, 110, 110, 110, 2)], (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 4 });
      if (i === 1) br.close('L', { qtyPct: 25 });
    });
    expect(b.positionSize).toBe(3);
    expect(b.s.closed[0]).toMatchObject({ qty: 1, profit: 10 });
  });
});

describe('limit and stop orders', () => {
  it('a buy limit waits for the price to come down, and fills at its level', () => {
    const b = play([bar(100, 101, 99, 100, 0), bar(100, 100.5, 98.5, 99, 1)], (i, br) => { if (i === 0) br.entry('L', 1, { limit: 99 }); });
    expect(b.positionAvgPrice).toBe(99);
  });

  it('a limit order that is already better at the open fills at the open', () => {
    const b = play([bar(100, 101, 99, 100, 0), bar(98, 99, 97, 98, 1)], (i, br) => { if (i === 0) br.entry('L', 1, { limit: 99 }); });
    expect(b.positionAvgPrice).toBe(98);
  });

  it('a buy stop fills when the price rises to it, at the open when it gaps over it', () => {
    const bars = [bar(100, 101, 99, 100, 0), bar(100, 103, 99.5, 102, 1)];
    expect(play(bars, (i, br) => { if (i === 0) br.entry('L', 1, { stop: 102 }); }).positionAvgPrice).toBe(102);
    const gap = [bar(100, 101, 99, 100, 0), bar(104, 105, 103, 104, 1)];
    expect(play(gap, (i, br) => { if (i === 0) br.entry('L', 1, { stop: 102 }); }).positionAvgPrice).toBe(104);
  });

  it('waits when the level is not reached, and the order keeps waiting', () => {
    const b = play([bar(100, 101, 99, 100, 0), bar(100, 101, 99.5, 100, 1), bar(100, 101, 97, 98, 2)], (i, br) => { if (i === 0) br.entry('L', 1, { limit: 98 }); });
    expect(b.s.trades[0]).toMatchObject({ entryBar: 2, entryPrice: 98 });
  });

  it('a stop-limit order becomes a limit order once its stop is reached', () => {
    // buy stop 102, limit 102.5: the price runs through the stop up to 104, so the limit order is marketable at once
    const b = play([bar(100, 101, 99, 100, 0), bar(101, 104, 100.5, 103, 1)], (i, br) => { if (i === 0) br.entry('L', 1, { stop: 102, limit: 102.5 }); });
    expect(b.positionAvgPrice).toBe(102);
    // a limit below the stop only fills when the price comes back down to it
    const c = play([bar(100, 101, 99, 100, 0), bar(101, 104, 100.5, 103, 1)], (i, br) => { if (i === 0) br.entry('L', 1, { stop: 102, limit: 101.5 }); });
    expect(c.s.trades).toHaveLength(0); // up to 104, then down to 100.5 touches 101.5: path is open-low-high-close here
  });

  it('a replaced order loses its place, a cancelled one is gone', () => {
    const bars = [bar(100, 101, 99, 100, 0), bar(100, 101, 99, 100, 1), bar(100, 101, 97, 98, 2)];
    const b = play(bars, (i, br) => {
      if (i === 0) br.entry('L', 1, { limit: 90 });
      if (i === 1) br.entry('L', 1, { limit: 98 });
    });
    expect(b.s.trades[0].entryPrice).toBe(98);
    const c = play(bars, (i, br) => {
      if (i === 0) br.entry('L', 1, { limit: 98 });
      if (i === 1) br.cancel('L');
    });
    expect(c.s.trades).toHaveLength(0);
  });
});

describe('exits', () => {
  const enter = [bar(100, 100, 100, 100, 0), bar(100, 100.5, 99.5, 100, 1)];
  const play2 = (next: Bar, spec: Parameters<Broker['exit']>[2], over: Partial<BrokerConfig> = {}, from = 'L') =>
    play([...enter, next], (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 1 });
      if (i === 1) br.exit('X', from, spec);
    }, over);

  it('take profit and stop loss fill at their levels', () => {
    expect(play2(bar(100, 106, 99.5, 105, 2), { limit: 105, stop: 95 }).s.closed[0]).toMatchObject({ exitPrice: 105, profit: 5, exitId: 'X' });
    expect(play2(bar(100, 100.5, 94, 96, 2), { limit: 105, stop: 95 }).s.closed[0]).toMatchObject({ exitPrice: 95, profit: -5 });
  });

  it('take their level from ticks away from the entry price when given ticks', () => {
    const b = play2(bar(100, 103, 99.5, 102, 2), { profit: 200, loss: 100 });
    expect(b.s.closed[0].exitPrice).toBe(102);
    expect(play2(bar(100, 100.2, 98.8, 99, 2), { profit: 200, loss: 100 }).s.closed[0].exitPrice).toBe(99);
  });

  it('fill at the open when the price gaps past the level', () => {
    expect(play2(bar(93, 94, 92, 93, 2), { stop: 95 }).s.closed[0].exitPrice).toBe(93);
    expect(play2(bar(108, 109, 107, 108, 2), { limit: 105 }).s.closed[0].exitPrice).toBe(108);
  });

  it('go in the order the path reaches them', () => {
    // up first (the high is nearer the open): the profit level is hit before the stop
    expect(play2(bar(100, 106, 94, 100, 2), { limit: 105, stop: 95 }).s.closed[0].exitPrice).toBe(105);
    // down first: the stop
    expect(play2(bar(100, 108, 94, 100, 2), { limit: 105, stop: 95 }).s.closed[0].exitPrice).toBe(95);
    expect(play2(bar(100, 108, 97, 100, 2), { limit: 105, stop: 95 }).s.closed[0].exitPrice).toBe(105);
  });

  it('are mirrored for a short trade', () => {
    const b = play([...enter, bar(100, 101, 93, 94, 2)], (i, br) => {
      if (i === 0) br.entry('S', -1, { qty: 1 });
      if (i === 1) br.exit('X', 'S', { limit: 95, stop: 103 });
    });
    expect(b.s.closed[0]).toMatchObject({ dir: 'short', exitPrice: 95, profit: 5 });
  });

  it('wait for an entry that has not filled yet, and go when it fills', () => {
    const b = play([bar(100, 101, 99, 100, 0), bar(100, 101, 97, 98, 1), bar(98, 100, 96, 99, 2)], (i, br) => {
      if (i === 0) { br.entry('L', 1, { limit: 99 }); br.exit('X', 'L', { limit: 100, stop: 90 }); }
    });
    // the entry fills at 99 on bar 1 on the way down; the profit level is not reached again that bar, but is on bar 2
    expect(b.s.closed).toHaveLength(1);
    expect(b.s.closed[0]).toMatchObject({ entryBar: 1, entryPrice: 99, exitBar: 2, exitPrice: 100 });
  });

  it('close the quantity asked for and leave the rest open', () => {
    const b = play([bar(100, 100, 100, 100, 0), bar(100, 100, 100, 100, 1), bar(100, 106, 100, 105, 2)], (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 2 });
      if (i === 1) br.exit('X', 'L', { limit: 105, qtyPct: 50 });
    });
    expect(b.s.closed[0]).toMatchObject({ qty: 1, profit: 5 });
    expect(b.positionSize).toBe(1);
    // asking again with the same id does not close the remainder at the same level a second time
    const again = play([bar(100, 100, 100, 100, 0), bar(100, 100, 100, 100, 1), bar(100, 106, 100, 105, 2), bar(105, 107, 105, 106, 3)], (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 2 });
      if (i >= 1) br.exit('X', 'L', { limit: 105, qtyPct: 50 });
    });
    expect(again.s.closed).toHaveLength(1);
  });

  it('a trailing stop follows the best price once its activation is reached', () => {
    // activation at 105, 20 ticks (2.00) behind the best price
    const bars = [bar(100, 100, 100, 100, 0), bar(100, 100.5, 99.5, 100, 1), bar(100, 106, 99.5, 105, 2), bar(105, 105.5, 103, 103.5, 3)];
    const b = play(bars, (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 1 });
      if (i >= 1) br.exit('T', 'L', { trailPrice: 105, trailOffset: 200 });
    });
    // the best price was 106, so the stop is at 104 and is reached on bar 3
    expect(b.s.closed[0]).toMatchObject({ exitPrice: 104, profit: 4, exitId: 'T' });
    expect(b.s.closed[0].exitBar).toBe(3);
  });

  it('a trailing stop does not act before the activation level is reached', () => {
    const bars = [bar(100, 100, 100, 100, 0), bar(100, 100.5, 99.5, 100, 1), bar(100, 103, 99, 100, 2), bar(100, 101, 90, 92, 3)];
    const b = play(bars, (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 1 });
      if (i >= 1) br.exit('T', 'L', { trailPoints: 600, trailOffset: 100 });
    });
    expect(b.s.closed).toHaveLength(0);
  });

  it('use the comment of the kind of exit that happened', () => {
    const spec = { limit: 105, stop: 95, comment: 'c', commentProfit: 'tp', commentLoss: 'sl' };
    expect(play2(bar(100, 106, 99.5, 105, 2), spec).s.closed[0].exitComment).toBe('tp');
    expect(play2(bar(100, 100.5, 94, 96, 2), spec).s.closed[0].exitComment).toBe('sl');
  });
});

describe('the defaults of strategy() in each version of the language', () => {
  it('follow the reference of that version', () => {
    expect(defaultConfig(3)).toMatchObject({ initialCapital: 1_000_000, qtyType: 'fixed', qtyValue: 1 });
    expect(defaultConfig(4)).toMatchObject({ initialCapital: 100_000, qtyType: 'fixed', qtyValue: 1 });
    expect(defaultConfig(5)).toMatchObject({ initialCapital: 1_000_000, qtyType: 'fixed', qtyValue: 1 });
    expect(defaultConfig(6)).toMatchObject({ initialCapital: 100_000, qtyType: 'percent_of_equity', qtyValue: 100 });
  });

  it('size an entry of version 6 at all the equity', () => {
    const flat = (i: number) => bar(50, 50, 50, 50, i);
    const b = play([flat(0), flat(1)], (i, br) => { if (i === 0) br.entry('L', 1); }, { ...defaultConfig(6), initialCapital: 10000, mintick: 0.01 });
    expect(b.s.trades[0].qty).toBe(200);
  });
});

describe('an entry that needs more funds than the strategy has', () => {
  const flat = (i: number) => bar(50, 50, 50, 50, i);
  const FUNDS = /beyond the funds/;
  /** entries of one direction on consecutive bars; `qty` undefined sizes them by the default of the config */
  const stack = (over: Partial<BrokerConfig>, qtys: Array<number | undefined>, side: 1 | -1 = 1): Broker =>
    play([flat(0), flat(1), flat(2), flat(3)], (i, br) => { if (i < qtys.length) br.entry(`E${i}`, side, { qty: qtys[i] }); },
      { ...defaultConfig(6), initialCapital: 10000, mintick: 0.01, pyramiding: 3, ...over });

  it('is opened all the same, and the notice says the reference would not open it', () => {
    const b = stack({}, [undefined, undefined]); // 100 % of the equity twice
    expect(b.s.notices.join(' ')).toMatch(FUNDS);
    expect(b.s.trades).toHaveLength(2);
  });

  it('gets no notice when the entries fit the funds', () => {
    expect(stack({ qtyValue: 40 }, [undefined, undefined]).s.notices).toEqual([]);
    expect(stack({}, [undefined]).s.notices).toEqual([]);
  });

  it('gets no notice for an entry that turns the position around, with or without commission', () => {
    for (const commissionValue of [0, 0.1]) {
      const b = play([flat(0), flat(1), flat(2), flat(3)], (i, br) => {
        if (i === 0) br.entry('L', 1);
        if (i === 1) br.entry('S', -1);
      }, { ...defaultConfig(6), initialCapital: 10000, mintick: 0.01, commissionValue });
      expect(b.s.trades.map((t) => t.dir)).toEqual(['short']);
      expect(b.s.notices).toEqual([]);
    }
  });

  it('is judged by the margin of its side, and not at all where the margin is 0', () => {
    expect(stack({ marginLong: 0 }, [undefined, undefined]).s.notices).toEqual([]);
    expect(stack({ marginShort: 0 }, [undefined, undefined], -1).s.notices).toEqual([]);
    expect(stack({}, [undefined, undefined], -1).s.notices.join(' ')).toMatch(FUNDS);
    expect(stack({ marginShort: 0 }, [undefined, undefined]).s.notices.join(' ')).toMatch(FUNDS);
  });

  it('is not judged by default before version 6, where the margin is 0, and is where the script sets one', () => {
    const old = { ...defaultConfig(5), pyramiding: 3, qtyType: 'percent_of_equity' as const, qtyValue: 100 };
    expect(stack(old, [undefined, undefined]).s.notices).toEqual([]);
    expect(stack({ ...old, marginLong: 100 }, [undefined, undefined]).s.notices.join(' ')).toMatch(FUNDS);
    // at a margin of 50 % two entries of all the equity use exactly the funds there are, and a third needs more
    expect(stack({ ...old, marginLong: 50 }, [undefined, undefined]).s.notices).toEqual([]);
    expect(stack({ ...old, marginLong: 50 }, [undefined, undefined, undefined]).s.notices.join(' ')).toMatch(FUNDS);
  });

  it('is found for an order() that is bigger than the funds too', () => {
    const b = play([flat(0), flat(1)], (i, br) => { if (i === 0) br.order('O', 1, { qty: 1000 }); }, { ...defaultConfig(6), initialCapital: 10000, mintick: 0.01 });
    expect(b.s.notices.join(' ')).toMatch(FUNDS);
  });

  it('has defaults of 100 % in version 6 and 0 before', () => {
    expect(defaultConfig(6)).toMatchObject({ marginLong: 100, marginShort: 100 });
    for (const v of [3, 4, 5] as const) expect(defaultConfig(v)).toMatchObject({ marginLong: 0, marginShort: 0 });
  });
});

describe('an exit that gives a price and a distance in ticks for the same level', () => {
  const enter = [bar(100, 100, 100, 100, 0), bar(100, 100.5, 99.5, 100, 1)];
  const exit = (next: Bar, spec: Parameters<Broker['exit']>[2], nearest: boolean, side: 1 | -1 = 1) =>
    play([...enter, next], (i, br) => {
      if (i === 0) br.entry('P', side, { qty: 1 });
      if (i === 1) br.exit('X', 'P', spec);
    }, { nearestExitLevel: nearest });

  it('takes the price before version 6', () => {
    // limit 110 is far; profit 500 ticks is 105, which the bar reaches
    expect(exit(bar(100, 106, 99.5, 105, 2), { limit: 110, profit: 500 }, false).s.closed).toHaveLength(0);
    expect(exit(bar(100.5, 100.5, 94, 96, 2), { stop: 90, loss: 600 }, false).s.closed).toHaveLength(0);
  });

  it('takes the level the price reaches first in version 6', () => {
    expect(exit(bar(100, 106, 99.5, 105, 2), { limit: 110, profit: 500 }, true).s.closed[0].exitPrice).toBe(105);
    expect(exit(bar(100, 106, 99.5, 105, 2), { limit: 103, profit: 500 }, true).s.closed[0].exitPrice).toBe(103);
    expect(exit(bar(100.5, 100.5, 94, 96, 2), { stop: 90, loss: 600 }, true).s.closed[0].exitPrice).toBe(94);
    expect(exit(bar(100.5, 100.5, 94, 96, 2), { stop: 97, loss: 600 }, true).s.closed[0].exitPrice).toBe(97);
  });

  it('does the same the other way round for a short trade', () => {
    expect(exit(bar(100, 100.5, 94, 95, 2), { limit: 90, profit: 500 }, true, -1).s.closed[0].exitPrice).toBe(95);
    expect(exit(bar(100, 106, 99.5, 105, 2), { stop: 110, loss: 400 }, true, -1).s.closed[0].exitPrice).toBe(104);
    expect(exit(bar(100, 106, 99.5, 105, 2), { stop: 110, loss: 400 }, false, -1).s.closed).toHaveLength(0);
  });

  it('chooses the activation level of a trailing stop the same way', () => {
    // activation at 105 (price) or 102 (points); the bar goes down to 99.8, up to 104 and back to 102.5
    const next = bar(100, 104, 99.8, 102.5, 2);
    const spec = { trailPrice: 105, trailPoints: 200, trailOffset: 100 };
    expect(exit(next, spec, false).s.closed).toHaveLength(0);
    expect(exit(next, spec, true).s.closed[0].exitPrice).toBe(103);
  });
});

describe('closing by entry id when several entries are open', () => {
  const flat = (i: number) => bar(100, 100, 100, 100, i);
  const twoEntries = (closeRule: 'FIFO' | 'ANY', close: (br: Broker) => void) =>
    play([flat(0), flat(1), flat(2), flat(3)], (i, br) => {
      if (i === 0) br.entry('A', 1, { qty: 5 });
      if (i === 1) br.entry('B', 1, { qty: 10 });
      if (i === 2) close(br);
    }, { pyramiding: 2, closeRule });
  const left = (b: Broker) => b.s.trades.map((t) => [t.entryId, t.qty]);

  it('closes the oldest trades first by default, taking the size from the entry that is named', () => {
    const b = twoEntries('FIFO', (br) => br.close('B'));
    expect(left(b)).toEqual([['B', 5]]);
    expect(b.s.closed.map((t) => [t.entryId, t.qty])).toEqual([['A', 5], ['B', 5]]);
  });

  it('closes the entry that is named when the rule is ANY', () => {
    const b = twoEntries('ANY', (br) => br.close('B'));
    expect(left(b)).toEqual([['A', 5]]);
  });

  it('closes a part of it the same way, and nothing for an id that has no trade', () => {
    expect(left(twoEntries('FIFO', (br) => br.close('B', { qty: 7 })))).toEqual([['B', 8]]);
    expect(left(twoEntries('FIFO', (br) => br.close('B', { qtyPct: 50 })))).toEqual([['B', 10]]);
    expect(left(twoEntries('FIFO', (br) => br.close('C', { qty: 7 })))).toEqual([['A', 5], ['B', 10]]);
    expect(left(twoEntries('FIFO', (br) => br.close('A', { qty: 50 })))).toEqual([['B', 10]]);
  });

  it('leaves the exit of one entry on that entry but says that the reference closes the oldest trade', () => {
    const b = play([flat(0), flat(1), flat(2), bar(100, 106, 99, 104, 3)], (i, br) => {
      if (i === 0) br.entry('A', 1, { qty: 5 });
      if (i === 1) br.entry('B', 1, { qty: 10 });
      if (i === 2) br.exit('XB', 'B', { limit: 105 });
    }, { pyramiding: 2 });
    expect(b.s.closed.map((t) => [t.entryId, t.exitId])).toEqual([['B', 'XB']]);
    expect(b.s.notices.join(' ')).toMatch(/oldest/);
    // the rule ANY has no such difference to say
    const any = play([flat(0), flat(1), flat(2), bar(100, 106, 99, 104, 3)], (i, br) => {
      if (i === 0) br.entry('A', 1, { qty: 5 });
      if (i === 1) br.entry('B', 1, { qty: 10 });
      if (i === 2) br.exit('XB', 'B', { limit: 105 });
    }, { pyramiding: 2, closeRule: 'ANY' });
    expect(any.s.notices).toEqual([]);
  });
});

describe('positions', () => {
  const flat = (i: number) => bar(100, 100, 100, 100, i);

  it('are reversed by an entry in the other direction, which closes the old one first', () => {
    const b = play([flat(0), flat(1), bar(102, 102, 102, 102, 2)], (i, br) => {
      if (i === 0) br.entry('L', 1);
      if (i === 1) br.entry('S', -1);
    });
    expect(b.positionSize).toBe(-1);
    expect(b.s.closed[0]).toMatchObject({ exitId: 'S', exitPrice: 102, profit: 2 });
    expect(b.s.trades[0]).toMatchObject({ dir: 'short', entryId: 'S', entryPrice: 102 });
  });

  it('allow another entry in the same direction only up to the pyramiding limit', () => {
    const run = (pyramiding: number) => play([flat(0), flat(1), flat(2), flat(3)], (i, br) => {
      if (i === 0) br.entry('A', 1);
      if (i === 1) br.entry('B', 1);
      if (i === 2) br.entry('A', 1);
    }, { pyramiding });
    expect(run(0).s.trades).toHaveLength(1);
    expect(run(1).s.trades).toHaveLength(1);
    expect(run(2).s.trades.map((t) => t.entryId)).toEqual(['A', 'B']);
    expect(run(3).s.trades.map((t) => t.entryId)).toEqual(['A', 'B', 'A']);
  });

  it('are netted by strategy.order, which ignores pyramiding', () => {
    const b = play([flat(0), flat(1), flat(2)], (i, br) => {
      if (i === 0) { br.order('a', 1); }
      if (i === 1) { br.order('b', -1, { qty: 3 }); }
    });
    expect(b.positionSize).toBe(-2);
    expect(b.s.closed).toHaveLength(1);
    const more = play([flat(0), flat(1), flat(2)], (i, br) => {
      if (i === 0) { br.order('a', 1); br.order('b', 1); }
    });
    expect(more.positionSize).toBe(2);
  });

  it('can be limited to one direction and to a size', () => {
    const b = play([flat(0), flat(1)], (i, br) => {
      if (i === 0) { br.allowEntryIn('long'); br.entry('S', -1); br.entry('L', 1, { qty: 5 }); br.limitPosition(3); }
    });
    expect(b.positionSize).toBe(3);
    expect(b.s.trades.every((t) => t.dir === 'long')).toBe(true);
  });

  it('size the order by the account when it does not say how many', () => {
    const percent = play([flat(0), flat(1)], (i, br) => { if (i === 0) br.entry('L', 1); }, { qtyType: 'percent_of_equity', qtyValue: 50 });
    expect(percent.positionSize).toBeCloseTo(50, 6); // 50% of 10000 at a price of 100
    const cash = play([flat(0), flat(1)], (i, br) => { if (i === 0) br.entry('L', 1); }, { qtyType: 'cash', qtyValue: 2500 });
    expect(cash.positionSize).toBe(25);
    const fixed = play([flat(0), flat(1)], (i, br) => { if (i === 0) br.entry('L', 1); }, { qtyType: 'fixed', qtyValue: 7 });
    expect(fixed.positionSize).toBe(7);
  });

  it('cancel the other orders of the same group when one fills, or cut them by what filled', () => {
    const bars = [flat(0), bar(100, 101, 97, 99, 1)];
    const cancelled = play(bars, (i, br) => {
      if (i === 0) { br.entry('A', 1, { limit: 99, oca: 'g', ocaType: 'cancel' }); br.entry('B', 1, { limit: 98, oca: 'g', ocaType: 'cancel' }); }
    }, { pyramiding: 2 });
    expect(cancelled.s.trades.map((t) => t.entryId)).toEqual(['A']);
    expect(cancelled.s.orders).toHaveLength(0);
    const reduced = play(bars, (i, br) => {
      if (i === 0) { br.entry('A', 1, { qty: 3, limit: 99, oca: 'g', ocaType: 'reduce' }); br.entry('B', 1, { qty: 5, limit: 98, oca: 'g', ocaType: 'reduce' }); }
    }, { pyramiding: 2 });
    expect(reduced.s.trades.map((t) => [t.entryId, t.qty])).toEqual([['A', 3], ['B', 2]]);
  });
});

describe('costs', () => {
  const bars = [bar(100, 100, 100, 100, 0), bar(100, 100, 100, 100, 1), bar(110, 110, 110, 110, 2)];
  const script = (i: number, br: Broker) => {
    if (i === 0) br.entry('L', 1, { qty: 10 });
    if (i === 1) br.close('L');
  };

  it('commission in percent is charged on both sides of a trade', () => {
    const b = play(bars, script, { commissionType: 'percent', commissionValue: 0.1 });
    expect(b.s.closed[0].commission).toBeCloseTo(1 + 1.1, 12);
    expect(b.s.closed[0].profit).toBeCloseTo(100 - 2.1, 12);
    expect(b.s.closedProfit).toBeCloseTo(97.9, 12);
  });

  it('commission per contract and per order', () => {
    expect(play(bars, script, { commissionType: 'cash_per_contract', commissionValue: 0.5 }).s.closed[0].commission).toBe(10);
    expect(play(bars, script, { commissionType: 'cash_per_order', commissionValue: 3 }).s.closed[0].commission).toBe(6);
  });

  it('an open trade has paid its entry commission and the account shows it', () => {
    const b = play(bars.slice(0, 2), (i, br) => { if (i === 0) br.entry('L', 1, { qty: 10 }); }, { commissionType: 'percent', commissionValue: 0.1 });
    expect(b.openProfit()).toBeCloseTo(-1, 12);
    expect(b.equity()).toBeCloseTo(9999, 12);
  });

  it('slippage moves market and stop fills against the trader, limit fills not', () => {
    const b = play([bar(100, 100, 100, 100, 0), bar(100, 100.5, 99.5, 100, 1), bar(100, 100.5, 94, 96, 2)], (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 1 });
      if (i === 1) br.exit('X', 'L', { limit: 105, stop: 95 });
    }, { slippage: 2 });
    expect(b.s.closed[0].entryPrice).toBe(100.02);
    expect(b.s.closed[0].exitPrice).toBeCloseTo(94.98, 12);
    const tp = play([bar(100, 100, 100, 100, 0), bar(100, 100.5, 99.5, 100, 1), bar(100, 106, 99.5, 105, 2)], (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 1 });
      if (i === 1) br.exit('X', 'L', { limit: 105, stop: 95 });
    }, { slippage: 2 });
    expect(tp.s.closed[0].exitPrice).toBe(105);
  });

  it('point value scales money', () => {
    const b = play(bars, script, { pointValue: 100 });
    expect(b.s.closedProfit).toBe(10000);
  });
});

describe('the account', () => {
  it('marks to the close, and keeps the deepest fall and the biggest rise of the equity', () => {
    const bars = [bar(100, 100, 100, 100, 0), bar(100, 100, 100, 100, 1), bar(100, 105, 100, 105, 2), bar(105, 105, 90, 90, 3), bar(90, 120, 90, 120, 4)];
    const b = play(bars, (i, br) => { if (i === 0) br.entry('L', 1, { qty: 1 }); });
    expect(b.s.curve.map((p) => p.equity)).toEqual([10000, 10000, 10005, 9990, 10020]);
    expect(b.s.maxDrawdown).toBe(15);
    expect(b.s.maxRunup).toBe(30);
    expect(b.s.maxDrawdownPct).toBeCloseTo((15 / 10005) * 100, 9);
  });

  it('keeps the best and worst open profit of a trade, only for the time it was open', () => {
    const bars = [bar(100, 100, 100, 100, 0), bar(100, 100, 100, 100, 1), bar(100, 108, 96, 104, 2), bar(104, 106, 90, 100, 3)];
    const b = play(bars, (i, br) => {
      if (i === 0) br.entry('L', 1, { qty: 1 });
      if (i === 2) br.close('L');
    });
    const t = b.s.closed[0];
    expect(t.exitBar).toBe(3);
    // bar 2 is open - low - high - close (the low is nearer): the trade saw 96 and 108; bar 3 gives it the open at 104 and nothing more
    expect(t.fav).toBe(8);
    expect(t.adv).toBe(4);
  });

  it('counts wins, losses and what they add up to', () => {
    const bars = [bar(100, 100, 100, 100, 0), bar(100, 100, 100, 100, 1), bar(110, 110, 110, 110, 2), bar(110, 110, 110, 110, 3), bar(105, 105, 105, 105, 4), bar(105, 105, 105, 105, 5)];
    const b = play(bars, (i, br) => {
      if (i === 0) br.entry('L', 1);
      if (i === 1) br.close('L');
      if (i === 2) br.entry('L2', 1);
      if (i === 3) br.close('L2');
    });
    expect(b.s).toMatchObject({ wins: 1, losses: 1, grossProfit: 10, grossLoss: 5, closedProfit: 5 });
  });

  it('goes back to a saved state', () => {
    const br = new Broker(config());
    br.beginBar(0, bar(100, 100, 100, 100, 0));
    br.entry('L', 1);
    br.endBar(0, bar(100, 100, 100, 100, 0));
    const saved = br.save();
    br.beginBar(1, bar(101, 101, 101, 101, 1));
    br.close('L');
    br.endBar(1, bar(101, 101, 101, 101, 1));
    expect(br.positionSize).toBe(1);
    br.load(saved);
    expect(br.positionSize).toBe(0);
    expect(br.s.orders).toHaveLength(1);
  });
});
