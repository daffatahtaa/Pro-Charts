// What a Pine strategy reports after a run. The engine fills it (strategy.ts), the Strategy Tester panel shows it.
// All money values are in the strategy's account currency; times are seconds since the epoch; bar numbers are
// indexes into the loaded candles.

export type TradeDirection = 'long' | 'short';

export interface StrategyTrade {
  /** 1-based, in order of entry */
  id: number;
  direction: TradeDirection;
  /** the id given to strategy.entry */
  entryId: string;
  entryBar: number;
  entryTime: number;
  entryPrice: number;
  entryComment: string;
  /** the id given to strategy.exit / strategy.close, '' while the trade is open */
  exitId: string;
  exitBar: number | null;
  exitTime: number | null;
  /** null while the trade is open (its profit is marked to the last close) */
  exitPrice: number | null;
  exitComment: string;
  qty: number;
  /** after commission; for an open trade, marked to the last close */
  profit: number;
  /** profit as a percentage of the entry value */
  profitPct: number;
  commission: number;
  /** best and worst open profit the trade had (runup >= 0, drawdown <= 0) */
  runup: number;
  drawdown: number;
  /** closed profit of all trades up to and including this one */
  cumProfit: number;
  open: boolean;
}

/** figures for one side of the book; a ratio that has no meaning (no losing trade, no trade at all) is null */
export interface StrategyStats {
  netProfit: number;
  netProfitPct: number | null;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number | null;
  totalClosed: number;
  totalOpen: number;
  winners: number;
  losers: number;
  breakeven: number;
  percentProfitable: number | null;
  avgTrade: number | null;
  avgTradePct: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  ratioAvgWinLoss: number | null;
  largestWin: number | null;
  largestLoss: number | null;
  avgBarsInTrade: number | null;
  avgBarsInWinners: number | null;
  avgBarsInLosers: number | null;
  commissionPaid: number;
  maxContracts: number;
}

export interface EquityPoint {
  time: number;
  /** initial capital + closed profit + open profit at this bar's close */
  equity: number;
  /** equity minus its running peak (<= 0) */
  drawdown: number;
}

export interface StrategyReport {
  title: string;
  currency: string;
  initialCapital: number;
  endEquity: number;
  stats: { all: StrategyStats; long: StrategyStats; short: StrategyStats };
  /** from the equity curve, in money and as a percentage of the peak */
  maxDrawdown: number;
  maxDrawdownPct: number | null;
  maxRunup: number;
  buyHoldReturn: number;
  buyHoldReturnPct: number | null;
  sharpe: number | null;
  sortino: number | null;
  equity: EquityPoint[];
  trades: StrategyTrade[];
  /** things the user should know: orders that could not be filled, unsupported options, ... */
  notices: string[];
}
