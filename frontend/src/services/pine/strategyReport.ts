// Turns what the broker kept into the report the Strategy Tester shows. Losses are negative in the report (gross
// loss, average loss, largest loss, drawdown of a trade) and percentages are on a 0-100 scale; times are seconds.

import type { Broker, Trade } from './strategyBroker';
import type { EquityPoint, StrategyReport, StrategyStats, StrategyTrade } from './strategyTypes';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]): number | null => (xs.length ? sum(xs) / xs.length : null);
const finite = (v: number): number | null => (Number.isFinite(v) ? v : null);

/** why an order was left out, for the notices; being turned away by the pyramiding limit happens all the time and says nothing */
function rejectionNotices(rejected: Record<string, number>): string[] {
  return Object.entries(rejected)
    .filter(([reason]) => !reason.startsWith('pyramiding:'))
    .map(([reason, n]) => `${n} order${n === 1 ? ' was' : 's were'} left out (${reason}).`);
}

function monthlyReturns(curve: Array<{ time: number; equity: number }>, capital: number): number[] {
  const out: number[] = [];
  let prev = capital;
  let key = -1;
  let last = capital;
  for (const p of curve) {
    const d = new Date(p.time);
    const k = d.getUTCFullYear() * 12 + d.getUTCMonth();
    if (key !== -1 && k !== key) {
      out.push(prev > 0 ? last / prev - 1 : 0);
      prev = last;
    }
    key = k;
    last = p.equity;
  }
  if (key !== -1) out.push(prev > 0 ? last / prev - 1 : 0);
  return out;
}

/** Sharpe and Sortino ratios from the equity of each calendar month against the risk-free rate of a month */
function ratios(returns: number[], riskFreeRate: number): { sharpe: number | null; sortino: number | null } {
  if (returns.length < 2) return { sharpe: null, sortino: null };
  const rf = riskFreeRate / 100 / 12;
  const avg = sum(returns) / returns.length;
  const excess = avg - rf;
  const dev = Math.sqrt(sum(returns.map((r) => (r - avg) ** 2)) / (returns.length - 1));
  const down = Math.sqrt(sum(returns.map((r) => Math.min(0, r - rf) ** 2)) / returns.length);
  return { sharpe: dev > 0 ? finite(excess / dev) : null, sortino: down > 0 ? finite(excess / down) : null };
}

function statsOf(trades: StrategyTrade[], capital: number, maxContracts: number): StrategyStats {
  const closed = trades.filter((t) => !t.open);
  const winners = closed.filter((t) => t.profit > 0);
  const losers = closed.filter((t) => t.profit < 0);
  const grossProfit = sum(winners.map((t) => t.profit));
  const grossLoss = sum(losers.map((t) => t.profit));
  const netProfit = grossProfit + grossLoss;
  const held = (list: StrategyTrade[]) => mean(list.map((t) => (t.exitBar as number) - t.entryBar));
  const avgWin = winners.length ? grossProfit / winners.length : null;
  const avgLoss = losers.length ? grossLoss / losers.length : null;
  return {
    netProfit,
    netProfitPct: trades.length ? (netProfit / capital) * 100 : null,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss < 0 ? grossProfit / -grossLoss : null,
    totalClosed: closed.length,
    totalOpen: trades.length - closed.length,
    winners: winners.length,
    losers: losers.length,
    breakeven: closed.length - winners.length - losers.length,
    percentProfitable: closed.length ? (winners.length / closed.length) * 100 : null,
    avgTrade: closed.length ? netProfit / closed.length : null,
    avgTradePct: mean(closed.map((t) => t.profitPct)),
    avgWin,
    avgLoss,
    ratioAvgWinLoss: avgWin !== null && avgLoss !== null && avgLoss !== 0 ? avgWin / -avgLoss : null,
    largestWin: winners.length ? Math.max(...winners.map((t) => t.profit)) : null,
    largestLoss: losers.length ? Math.min(...losers.map((t) => t.profit)) : null,
    avgBarsInTrade: held(closed),
    avgBarsInWinners: held(winners),
    avgBarsInLosers: held(losers),
    commissionPaid: sum(trades.map((t) => t.commission)),
    maxContracts,
  };
}

/** the trades as the panel lists them: opened first first, an open one marked to the last close */
export function tradeList(broker: Broker): StrategyTrade[] {
  const { s, cfg } = broker;
  const pv = cfg.pointValue;
  const rows: Array<{ t: Trade; open: boolean }> = [
    ...s.closed.map((t) => ({ t, open: false })),
    ...s.trades.map((t) => ({ t, open: true })),
  ];
  rows.sort((a, b) => a.t.entryBar - b.t.entryBar || a.t.seq - b.t.seq || (a.open ? 1 : 0) - (b.open ? 1 : 0) || (a.t.exitBar ?? Infinity) - (b.t.exitBar ?? Infinity));
  // the running total of closed profit follows the order trades were closed in
  const byExit = rows.filter((r) => !r.open).sort((a, b) => (a.t.exitBar as number) - (b.t.exitBar as number) || a.t.seq - b.t.seq);
  const cum = new Map<Trade, number>();
  let running = 0;
  for (const r of byExit) { running += r.t.profit; cum.set(r.t, running); }
  return rows.map(({ t, open }, k): StrategyTrade => {
    const sign = t.dir === 'long' ? 1 : -1;
    const profit = open ? sign * (s.close - t.entryPrice) * t.qty * pv - t.entryCommission : t.profit;
    const value = t.entryPrice * t.qty * pv;
    return {
      id: k + 1,
      direction: t.dir,
      entryId: t.entryId,
      entryBar: t.entryBar,
      entryTime: t.entryTime / 1000,
      entryPrice: t.entryPrice,
      entryComment: t.entryComment,
      exitId: open ? '' : t.exitId,
      exitBar: open ? null : t.exitBar,
      exitTime: open || t.exitTime === null ? null : t.exitTime / 1000,
      exitPrice: open ? null : t.exitPrice,
      exitComment: open ? '' : t.exitComment,
      qty: t.qty,
      profit,
      profitPct: value > 0 ? (profit / value) * 100 : 0,
      commission: open ? t.entryCommission : t.commission,
      runup: t.fav * t.qty * pv,
      drawdown: -t.adv * t.qty * pv,
      cumProfit: open ? s.closedProfit : (cum.get(t) as number),
      open,
    };
  });
}

/** `firstOpen` and `lastClose` are the open of the first bar and the close of the last one, for the buy and hold return */
export function buildReport(broker: Broker, firstOpen: number, lastClose: number): StrategyReport {
  const { s, cfg } = broker;
  const capital = cfg.initialCapital;
  const trades = tradeList(broker);

  const equity: EquityPoint[] = [];
  let peak = capital;
  for (const p of s.curve) {
    peak = Math.max(peak, p.equity);
    equity.push({ time: p.time / 1000, equity: p.equity, drawdown: p.equity - peak });
  }
  const { sharpe, sortino } = ratios(monthlyReturns(s.curve, capital), cfg.riskFreeRate);
  const hold = firstOpen > 0 && Number.isFinite(lastClose) ? lastClose / firstOpen - 1 : NaN;

  return {
    title: cfg.title,
    currency: cfg.currency,
    initialCapital: capital,
    endEquity: equity.length ? equity[equity.length - 1].equity : capital,
    stats: {
      all: statsOf(trades, capital, s.maxAll),
      long: statsOf(trades.filter((t) => t.direction === 'long'), capital, s.maxLong),
      short: statsOf(trades.filter((t) => t.direction === 'short'), capital, s.maxShort),
    },
    maxDrawdown: s.maxDrawdown,
    maxDrawdownPct: s.curve.length ? s.maxDrawdownPct : null,
    maxRunup: s.maxRunup,
    buyHoldReturn: finite(capital * hold) ?? 0,
    buyHoldReturnPct: finite(hold * 100),
    sharpe,
    sortino,
    equity,
    trades,
    notices: [...s.notices, ...rejectionNotices(s.rejected)],
  };
}
