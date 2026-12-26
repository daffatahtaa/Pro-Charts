// A deterministic strategy report for tests and manual checks of the Strategy Tester panel. Nothing in the
// app imports this file. To look at the panel without an engine, seed it from the browser console or a script:
//   const reports = await import('/src/services/pine/strategyReports.ts');
//   const sample = await import('/src/services/pine/__tests__/strategySample.ts');
//   reports.setStrategyReport('Demo', sample.sampleStrategyReport());
//
// The report is built the way the engine builds one: a price series, trades opened and closed on it, an equity
// curve from the open and closed profit, and the figures derived from those. Every short is a winner, so the
// short side has no ratio that needs a loser (profit factor, average loss, ... are null), and the last two
// trades are still open.
import type { EquityPoint, StrategyReport, StrategyStats, StrategyTrade, TradeDirection } from '../strategyTypes';

const T0 = Date.UTC(2024, 0, 1) / 1000;
const BAR_SECONDS = 3600;
const CAPITAL = 10_000;
const TRADES = 40;
const OPEN_TRADES = 2;
/** money per price unit per unit of quantity */
const MULTIPLIER = 30;

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : null);

function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

interface Slot {
  entryBar: number;
  exitBar: number | null;
}

export function sampleStrategyReport(): StrategyReport {
  const rnd = lcg(11);

  // when each trade starts and ends; the last ones never end
  const slots: Slot[] = [];
  let cursor = 5;
  for (let k = 0; k < TRADES - OPEN_TRADES; k++) {
    const exitBar = cursor + 3 + Math.floor(rnd() * 12);
    slots.push({ entryBar: cursor, exitBar });
    cursor = exitBar + 2 + Math.floor(rnd() * 6);
  }
  for (let k = 0; k < OPEN_TRADES; k++) {
    slots.push({ entryBar: cursor, exitBar: null });
    cursor += 9;
  }
  const bars = cursor + 16;

  // a rising price with a sell-off in the middle, so the long trades there lose and the equity curve has a drawdown
  const closes: number[] = [];
  let price = 2650;
  for (let b = 0; b < bars; b++) {
    const drift = b >= 210 && b < 290 ? -1.6 : 0.25;
    price = Math.max(100, price + (rnd() - 0.5) * 6 + drift);
    closes.push(round(price));
  }
  const last = bars - 1;

  const quantities = [0.5, 1, 1.5, 2, 0.25, 1.25];
  const trades: StrategyTrade[] = [];
  let closedTotal = 0;
  slots.forEach((slot, k) => {
    const open = slot.exitBar === null;
    const exitBar = slot.exitBar ?? last;
    const move = closes[exitBar] - closes[slot.entryBar];
    // a short only where the price fell, so it wins; every other trade is a long and may lose
    const direction: TradeDirection = !open && k % 2 === 1 && move < 0 ? 'short' : 'long';
    const sign = direction === 'long' ? 1 : -1;
    const qty = quantities[k % quantities.length];
    const entryPrice = closes[slot.entryBar];
    const exitPrice = open ? null : closes[exitBar];
    const paths: number[] = [];
    for (let b = slot.entryBar; b <= exitBar; b++) paths.push(sign * (closes[b] - entryPrice) * qty * MULTIPLIER);
    const gross = paths[paths.length - 1];
    const commission = round((entryPrice + (exitPrice ?? 0)) * qty * MULTIPLIER * 0.0001); // an open trade has paid the entry side only
    const profit = round(gross - commission);
    if (!open) closedTotal = round(closedTotal + profit);
    trades.push({
      id: k + 1,
      direction,
      entryId: direction === 'long' ? 'Long' : 'Short',
      entryBar: slot.entryBar,
      entryTime: T0 + slot.entryBar * BAR_SECONDS,
      entryPrice,
      entryComment: k % 4 === 0 ? 'breakout' : k % 7 === 3 ? 'pullback' : '',
      exitId: open ? '' : profit > 0 ? 'TP' : profit < 0 ? 'SL' : 'Close',
      exitBar: open ? null : exitBar,
      exitTime: open ? null : T0 + exitBar * BAR_SECONDS,
      exitPrice,
      exitComment: !open && k % 5 === 0 ? 'trail stop' : '',
      qty,
      profit,
      profitPct: round((profit / (entryPrice * qty * MULTIPLIER)) * 100),
      commission,
      runup: round(Math.max(0, ...paths)),
      drawdown: round(Math.min(0, ...paths)),
      cumProfit: closedTotal,
      open,
    });
  });

  // equity = capital + closed profit + the open profit of the trades that are on at that bar's close
  const equity: EquityPoint[] = [];
  let peak = CAPITAL;
  for (let b = 0; b < bars; b++) {
    let value = CAPITAL;
    for (const t of trades) {
      const closedHere = t.exitBar !== null && t.exitBar <= b;
      if (closedHere) value += t.profit;
      else if (t.entryBar <= b) value += (t.direction === 'long' ? 1 : -1) * (closes[b] - t.entryPrice) * t.qty * MULTIPLIER;
    }
    value = round(value);
    peak = Math.max(peak, value);
    equity.push({ time: T0 + b * BAR_SECONDS, equity: value, drawdown: round(value - peak) });
  }

  let maxDrawdown = 0;
  let maxDrawdownPct = 0;
  let maxRunup = 0;
  let trough = Infinity;
  for (const p of equity) {
    const top = p.equity - p.drawdown;
    maxDrawdown = Math.max(maxDrawdown, -p.drawdown);
    maxDrawdownPct = Math.max(maxDrawdownPct, (-p.drawdown / top) * 100);
    trough = Math.min(trough, p.equity);
    maxRunup = Math.max(maxRunup, p.equity - trough);
  }

  const returns = equity.slice(1).map((p, i) => (p.equity - equity[i].equity) / equity[i].equity);
  const avg = mean(returns) ?? 0;
  const deviation = Math.sqrt(sum(returns.map((r) => (r - avg) ** 2)) / returns.length);
  const sharpe = deviation > 0 ? round((avg / deviation) * Math.sqrt(252), 2) : null;

  return {
    title: 'Sample strategy',
    currency: 'USD',
    initialCapital: CAPITAL,
    endEquity: equity[equity.length - 1].equity,
    stats: {
      all: statsOf(trades),
      long: statsOf(trades.filter((t) => t.direction === 'long')),
      short: statsOf(trades.filter((t) => t.direction === 'short')),
    },
    maxDrawdown: round(maxDrawdown),
    maxDrawdownPct: round(maxDrawdownPct),
    maxRunup: round(maxRunup),
    buyHoldReturn: round(((closes[last] - closes[0]) / closes[0]) * CAPITAL),
    buyHoldReturnPct: round(((closes[last] - closes[0]) / closes[0]) * 100),
    sharpe,
    sortino: null, // no downside deviation to divide by is the case a report has to show as a dash
    equity,
    trades,
    notices: [
      'Order "Long" was skipped on 3 bars: not enough equity for the quantity.',
      'strategy.exit with trail_points fills at the bar close in this version.',
    ],
  };
}

/** the figures of one side of the book, from its trades */
function statsOf(trades: StrategyTrade[]): StrategyStats {
  const closed = trades.filter((t) => !t.open);
  const winners = closed.filter((t) => t.profit > 0);
  const losers = closed.filter((t) => t.profit < 0);
  const grossProfit = round(sum(winners.map((t) => t.profit)));
  const grossLoss = round(sum(losers.map((t) => t.profit)));
  const netProfit = round(grossProfit + grossLoss);
  const held = (list: StrategyTrade[]) => mean(list.map((t) => (t.exitBar as number) - t.entryBar));
  const rounded = (v: number | null) => (v === null ? null : round(v));
  const avgWin = winners.length ? grossProfit / winners.length : null;
  const avgLoss = losers.length ? grossLoss / losers.length : null;
  return {
    netProfit,
    netProfitPct: trades.length ? round((netProfit / CAPITAL) * 100) : null,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss < 0 ? round(grossProfit / -grossLoss) : null,
    totalClosed: closed.length,
    totalOpen: trades.length - closed.length,
    winners: winners.length,
    losers: losers.length,
    breakeven: closed.length - winners.length - losers.length,
    percentProfitable: closed.length ? round((winners.length / closed.length) * 100) : null,
    avgTrade: closed.length ? round(netProfit / closed.length) : null,
    avgTradePct: rounded(mean(closed.map((t) => t.profitPct))),
    avgWin: rounded(avgWin),
    avgLoss: rounded(avgLoss),
    ratioAvgWinLoss: avgWin !== null && avgLoss !== null && avgLoss !== 0 ? round(avgWin / -avgLoss) : null,
    largestWin: winners.length ? Math.max(...winners.map((t) => t.profit)) : null,
    largestLoss: losers.length ? Math.min(...losers.map((t) => t.profit)) : null,
    avgBarsInTrade: rounded(held(closed)),
    avgBarsInWinners: rounded(held(winners)),
    avgBarsInLosers: rounded(held(losers)),
    commissionPaid: round(sum(trades.map((t) => t.commission))),
    maxContracts: trades.length ? Math.max(...trades.map((t) => t.qty)) : 0,
  };
}
