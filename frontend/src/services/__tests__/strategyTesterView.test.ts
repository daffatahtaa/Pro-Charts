import { describe, expect, it } from 'vitest';
import { sampleStrategyReport } from '../pine/__tests__/strategySample';
import type { EquityPoint, StrategyReport } from '../pine/strategyTypes';
import {
  buildEquityChart,
  buildKpis,
  buildSummary,
  buildTradeRows,
  clampTesterHeight,
  DASH,
  dateParts,
  fmtBars,
  fmtCount,
  fmtMoney,
  fmtPct,
  fmtQty,
  fmtRatio,
  formatDateTime,
  niceTicks,
  TESTER_DEFAULT,
  TESTER_MAX,
  TESTER_MIN,
  toneOf,
  type SummaryRow,
} from '../strategyTesterView';

const rowOf = (report: StrategyReport, label: string): SummaryRow => {
  const row = buildSummary(report).flatMap((s) => s.rows).find((r) => r.label === label);
  if (!row) throw new Error(`no row ${label}`);
  return row;
};

describe('the sample report', () => {
  const r = sampleStrategyReport();

  it('is deterministic and follows the contract', () => {
    expect(JSON.stringify(sampleStrategyReport())).toBe(JSON.stringify(r));
    expect(r.trades).toHaveLength(40);
    expect(r.trades.map((t) => t.id)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(r.trades.filter((t) => t.direction === 'long').length).toBeGreaterThan(3);
    expect(r.trades.filter((t) => t.direction === 'short').length).toBeGreaterThan(3);
    const open = r.trades.filter((t) => t.open);
    expect(open).toHaveLength(2);
    expect(open.every((t) => t.exitTime === null && t.exitPrice === null && t.exitBar === null)).toBe(true);
    expect(r.trades.every((t) => t.runup >= 0 && t.drawdown <= 0)).toBe(true);
  });

  it('has an equity curve with drawdowns that ends at the end equity', () => {
    expect(r.equity[0].equity).toBe(r.initialCapital);
    expect(r.equity[r.equity.length - 1].equity).toBe(r.endEquity);
    expect(r.equity.every((p) => p.drawdown <= 0)).toBe(true);
    expect(r.equity.some((p) => p.drawdown < 0)).toBe(true);
    expect(r.maxDrawdown).toBeCloseTo(-Math.min(...r.equity.map((p) => p.drawdown)), 2);
  });

  it('adds up: the sides make the whole, and the last cumulative profit is the net profit', () => {
    const { all, long, short } = r.stats;
    expect(long.totalClosed + short.totalClosed).toBe(all.totalClosed);
    expect(long.netProfit + short.netProfit).toBeCloseTo(all.netProfit, 2);
    const lastClosed = [...r.trades].reverse().find((t) => !t.open)!;
    expect(lastClosed.cumProfit).toBeCloseTo(all.netProfit, 2);
  });

  it('leaves the ratios without a meaning null', () => {
    const { short } = r.stats;
    expect(short.losers).toBe(0);
    for (const v of [short.profitFactor, short.avgLoss, short.ratioAvgWinLoss, short.largestLoss, short.avgBarsInLosers]) {
      expect(v).toBeNull();
    }
    expect(r.sortino).toBeNull();
  });
});

describe('number formatting', () => {
  it('formats money with the currency and thousands separators', () => {
    expect(fmtMoney(1234.5, 'USD')).toBe('$1,234.50');
    expect(fmtMoney(1234.5, 'USD', true)).toBe('+$1,234.50');
    expect(fmtMoney(-1234.5, 'USD', true)).toBe('-$1,234.50');
    expect(fmtMoney(-1234.5, 'USD')).toBe('-$1,234.50');
    expect(fmtMoney(1500, 'EUR')).toBe('€1,500.00');
    expect(fmtMoney(1500, 'CHF')).toBe('1,500.00 CHF');
    expect(fmtMoney(1500, 'JPY')).toBe('¥1,500');
    expect(fmtMoney(1500, 'usd')).toBe('$1,500.00');
  });

  it('shows a plain number when there is no currency', () => {
    expect(fmtMoney(1234.5, '')).toBe('1,234.50');
    expect(fmtMoney(-1234.5, '', true)).toBe('-1,234.50');
    expect(fmtMoney(3, '  ', true)).toBe('+3.00');
  });

  it('gives no sign to what rounds to zero', () => {
    expect(fmtMoney(0.001, 'USD', true)).toBe('$0.00');
    expect(fmtMoney(-0.001, 'USD', true)).toBe('$0.00');
    expect(fmtMoney(0, 'USD', true)).toBe('$0.00');
    expect(fmtMoney(-0.4, 'JPY', true)).toBe('¥0');
    expect(fmtPct(-0.001, true)).toBe('0.00%');
    expect(fmtRatio(-0.001)).toBe('0.00');
  });

  it('shows a dash for null, undefined and non-finite values', () => {
    for (const v of [null, undefined, Number.NaN, Infinity]) {
      expect(fmtMoney(v, 'USD')).toBe(DASH);
      expect(fmtPct(v)).toBe(DASH);
      expect(fmtRatio(v)).toBe(DASH);
      expect(fmtCount(v)).toBe(DASH);
      expect(fmtQty(v)).toBe(DASH);
      expect(fmtBars(v)).toBe(DASH);
    }
  });

  it('formats percentages with two decimals and an optional plus', () => {
    expect(fmtPct(12.346)).toBe('12.35%');
    expect(fmtPct(12.346, true)).toBe('+12.35%');
    expect(fmtPct(-3.2, true)).toBe('-3.20%');
    expect(fmtPct(100)).toBe('100.00%');
  });

  it('formats quantities with up to four decimals, ratios with two, bars with one', () => {
    expect(fmtQty(2)).toBe('2');
    expect(fmtQty(0.25)).toBe('0.25');
    expect(fmtQty(1.5)).toBe('1.5');
    expect(fmtQty(1234.56789)).toBe('1,234.5679');
    expect(fmtQty(1000)).toBe('1,000');
    expect(fmtRatio(1.8456)).toBe('1.85');
    expect(fmtRatio(-1.2)).toBe('-1.20');
    expect(fmtCount(12345)).toBe('12,345');
    expect(fmtBars(12.34)).toBe('12.3');
    expect(fmtBars(12)).toBe('12');
  });

  it('picks a tone from the sign', () => {
    expect(toneOf(5)).toBe('up');
    expect(toneOf(-5)).toBe('down');
    expect(toneOf(0)).toBe('neutral');
    expect(toneOf(0.001)).toBe('neutral');
    expect(toneOf(null)).toBe('neutral');
  });
});

describe('date and time', () => {
  const t = Date.UTC(2024, 11, 26, 14, 30) / 1000;

  it('uses the time zone it is given', () => {
    expect(formatDateTime(t, 'UTC')).toBe('26 Dec 2024 14:30');
    expect(formatDateTime(t, 'Etc/UTC')).toBe('26 Dec 2024 14:30');
    expect(formatDateTime(t, 'Asia/Jakarta')).toBe('26 Dec 2024 21:30');
    expect(formatDateTime(t, 'America/New_York')).toBe('26 Dec 2024 09:30');
    expect(formatDateTime(Date.UTC(2024, 11, 26, 20, 0) / 1000, 'Asia/Jakarta')).toBe('27 Dec 2024 03:00');
  });

  it('writes midnight as 00, not 24', () => {
    expect(formatDateTime(Date.UTC(2024, 0, 1, 0, 5) / 1000, 'UTC')).toBe('01 Jan 2024 00:05');
  });

  it('falls back to UTC for a zone it does not know, and shows nothing for no time', () => {
    expect(formatDateTime(t, 'Nowhere/Land')).toBe('26 Dec 2024 14:30');
    expect(formatDateTime(null, 'UTC')).toBe('');
    expect(dateParts(t, 'UTC')).toEqual({ date: '26 Dec 2024', time: '14:30', day: '26 Dec' });
  });
});

describe('buildKpis', () => {
  const r = sampleStrategyReport();

  it('lists the six figures of the overview', () => {
    const kpis = buildKpis(r);
    expect(kpis.map((k) => k.label)).toEqual([
      'Net profit',
      'Closed trades',
      'Percent profitable',
      'Profit factor',
      'Max drawdown',
      'Avg trade',
    ]);
    expect(kpis[0].text).toBe(fmtMoney(r.stats.all.netProfit, 'USD', true));
    expect(kpis[0].sub).toBe(fmtPct(r.stats.all.netProfitPct, true));
    expect(kpis[0].tone).toBe('up');
    expect(kpis[1].text).toBe('38');
    expect(kpis[1].sub).toContain('2 open');
    expect(kpis[2].text).toBe(fmtPct(r.stats.all.percentProfitable));
  });

  it('shows the drawdown negative whichever sign the engine uses', () => {
    const asMagnitude = buildKpis(r)[4];
    const asNegative = buildKpis({ ...r, maxDrawdown: -r.maxDrawdown, maxDrawdownPct: -(r.maxDrawdownPct as number) })[4];
    expect(asMagnitude.text.startsWith('-$')).toBe(true);
    expect(asMagnitude.sub!.startsWith('-')).toBe(true);
    expect(asMagnitude.tone).toBe('down');
    expect(asNegative).toEqual(asMagnitude);
  });

  it('shows a dash and no colour for a ratio that has no meaning', () => {
    const noLosses = { ...r, stats: { ...r.stats, all: { ...r.stats.all, profitFactor: null, percentProfitable: null } } };
    const kpis = buildKpis(noLosses);
    expect(kpis[3].text).toBe(DASH);
    expect(kpis[3].tone).toBe('neutral');
    expect(kpis[2].text).toBe(DASH);
  });
});

describe('buildSummary', () => {
  const r = sampleStrategyReport();

  it('groups the figures and splits them by side, except the whole-strategy ones', () => {
    const sections = buildSummary(r);
    expect(sections.map((s) => s.title)).toEqual(['Returns', 'Trades', 'Averages', 'Whole strategy']);
    for (const s of sections.slice(0, 3)) for (const row of s.rows) expect(row.long && row.short).toBeTruthy();
    for (const row of sections[3].rows) expect(row.long === undefined && row.short === undefined).toBe(true);
    const labels = sections.flatMap((s) => s.rows.map((row) => row.label));
    for (const wanted of [
      'Net profit', 'Gross profit', 'Gross loss', 'Profit factor', 'Commission paid', 'Max contracts held',
      'Total closed trades', 'Total open trades', 'Winning trades', 'Losing trades', 'Percent profitable',
      'Avg trade', 'Avg winning trade', 'Avg losing trade', 'Ratio avg win / avg loss',
      'Largest winning trade', 'Largest losing trade', 'Avg bars in trades', 'Avg bars in winning trades',
      'Avg bars in losing trades', 'Max drawdown', 'Max run-up', 'Buy & hold return', 'Sharpe ratio', 'Sortino ratio',
    ]) expect(labels).toContain(wanted);
  });

  it('fills the columns from the stats of each side', () => {
    const net = rowOf(r, 'Net profit');
    expect(net.all.text).toBe(fmtMoney(r.stats.all.netProfit, 'USD', true));
    expect(net.long!.text).toBe(fmtMoney(r.stats.long.netProfit, 'USD', true));
    expect(net.short!.text).toBe(fmtMoney(r.stats.short.netProfit, 'USD', true));
    expect(net.all.sub).toBe(fmtPct(r.stats.all.netProfitPct, true));
    expect(rowOf(r, 'Total open trades').long!.text).toBe('2');
    expect(rowOf(r, 'Total open trades').short!.text).toBe('0');
    expect(rowOf(r, 'Max contracts held').all.text).toBe(fmtQty(r.stats.all.maxContracts));
  });

  it('shows a dash where a figure is null', () => {
    expect(rowOf(r, 'Profit factor').short!.text).toBe(DASH);
    expect(rowOf(r, 'Avg losing trade').short!.text).toBe(DASH);
    expect(rowOf(r, 'Ratio avg win / avg loss').short!.text).toBe(DASH);
    expect(rowOf(r, 'Largest losing trade').short!.text).toBe(DASH);
    expect(rowOf(r, 'Avg bars in losing trades').short!.text).toBe(DASH);
    expect(rowOf(r, 'Sortino ratio').all.text).toBe(DASH);
    expect(rowOf(r, 'Profit factor').all.text).not.toBe(DASH);
    expect(rowOf(r, 'Profit factor').short!.tone).toBe('neutral');
  });

  it('shows losses and the drawdown negative whichever sign the engine uses', () => {
    const flipped: StrategyReport = {
      ...r,
      maxDrawdown: -r.maxDrawdown,
      stats: {
        ...r.stats,
        all: { ...r.stats.all, grossLoss: Math.abs(r.stats.all.grossLoss), avgLoss: Math.abs(r.stats.all.avgLoss!), largestLoss: Math.abs(r.stats.all.largestLoss!) },
      },
    };
    for (const label of ['Gross loss', 'Avg losing trade', 'Largest losing trade', 'Max drawdown']) {
      const row = rowOf(r, label);
      expect(row.all.text.startsWith('-$')).toBe(true);
      expect(row.all.tone).toBe('down');
      expect(rowOf(flipped, label).all).toEqual(row.all);
    }
    expect(rowOf(r, 'Gross loss').short!.text).toBe('$0.00');
  });

  it('puts the second line (a percentage) under the amounts that have one', () => {
    expect(rowOf(r, 'Max drawdown').all.sub!.startsWith('-')).toBe(true);
    expect(rowOf(r, 'Buy & hold return').all.sub).toBe(fmtPct(r.buyHoldReturnPct, true));
    expect(rowOf(r, 'Avg trade').all.sub).toBe(fmtPct(r.stats.all.avgTradePct, true));
    expect(rowOf(r, 'Gross profit').all.sub).toBeUndefined();
  });

  it('uses the currency of the report', () => {
    expect(rowOf({ ...r, currency: 'EUR' }, 'Gross profit').all.text.startsWith('€')).toBe(true);
    expect(rowOf({ ...r, currency: 'CHF' }, 'Gross profit').all.text.endsWith(' CHF')).toBe(true);
  });
});

describe('buildTradeRows', () => {
  const r = sampleStrategyReport();
  const base = { currency: 'USD', timeZone: 'UTC', digits: 2, newestFirst: true, limit: 500 };

  it('lists the newest trade first, or the oldest', () => {
    const newest = buildTradeRows(r.trades, base).rows;
    expect(newest.map((x) => x.key)).toEqual(Array.from({ length: 40 }, (_, i) => 40 - i));
    const oldest = buildTradeRows(r.trades, { ...base, newestFirst: false }).rows;
    expect(oldest.map((x) => x.key)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });

  it('builds equal rows for equal trades, which lets the list skip the rows a new report did not change', () => {
    const copy = r.trades.map((t) => ({ ...t }));
    expect(buildTradeRows(copy, base)).toEqual(buildTradeRows(r.trades, base));
  });

  it('does not touch the trades it is given', () => {
    const before = r.trades.map((t) => t.id);
    buildTradeRows(r.trades, base);
    expect(r.trades.map((t) => t.id)).toEqual(before);
  });

  it('builds no more rows than the limit and says how many it left out', () => {
    const newest = buildTradeRows(r.trades, { ...base, limit: 10 });
    expect(newest.rows.map((x) => x.key)).toEqual([40, 39, 38, 37, 36, 35, 34, 33, 32, 31]);
    expect(newest.hidden).toBe(30);
    const oldest = buildTradeRows(r.trades, { ...base, newestFirst: false, limit: 10 });
    expect(oldest.rows.map((x) => x.key)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(oldest.hidden).toBe(30);
    expect(buildTradeRows(r.trades, { ...base, limit: 0 })).toEqual({ rows: [], hidden: 40 });
    expect(buildTradeRows(r.trades, { ...base, limit: 5000 }).hidden).toBe(0);
    expect(buildTradeRows([], base)).toEqual({ rows: [], hidden: 0 });
  });

  it('shows an open trade as Open, with no exit time or signal', () => {
    const open = buildTradeRows(r.trades, base).rows[0];
    expect(open.open).toBe(true);
    expect(open.exitPrice).toBe('Open');
    expect(open.exitTime).toBe('');
    expect(open.exitSignal).toBe('');
  });

  it('formats a closed trade', () => {
    const t = r.trades[0];
    const row = buildTradeRows(r.trades, { ...base, newestFirst: false }).rows[0];
    expect(row.open).toBe(false);
    expect(row.long).toBe(true);
    expect(row.typeLabel).toBe('Long');
    expect(row.entrySignal).toBe(t.entryId);
    expect(row.entryComment).toBe(t.entryComment);
    expect(row.entryPrice).toBe(t.entryPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    expect(row.entryTime).toBe(formatDateTime(t.entryTime, 'UTC'));
    expect(row.exitTime).toBe(formatDateTime(t.exitTime, 'UTC'));
    expect(row.exitSignal).toBe(t.exitId);
    expect(row.qty).toBe(fmtQty(t.qty));
    expect(row.profit).toBe(fmtMoney(t.profit, 'USD', true));
    expect(row.profitPct).toBe(fmtPct(t.profitPct, true));
    expect(row.cumProfit).toBe(fmtMoney(t.cumProfit, 'USD', true));
  });

  it('colours profit, cumulative profit, run-up and drawdown by sign', () => {
    const rows = buildTradeRows(r.trades, base).rows;
    const winner = rows.find((x) => !x.open && x.profit.startsWith('+'))!;
    const loser = rows.find((x) => !x.open && x.profit.startsWith('-'))!;
    expect(winner.profitTone).toBe('up');
    expect(loser.profitTone).toBe('down');
    for (const row of rows) {
      expect(row.runup.startsWith('-')).toBe(false);
      expect(row.drawdown === '$0.00' || row.drawdown.startsWith('-$')).toBe(true);
      expect(row.drawdownTone).toBe(row.drawdown === '$0.00' ? 'neutral' : 'down');
      expect(row.runupTone).toBe(row.runup === '$0.00' ? 'neutral' : 'up');
    }
  });

  it('shows a short as Short, in the zone it is given', () => {
    const short = buildTradeRows(r.trades, { ...base, timeZone: 'Asia/Jakarta' }).rows.find((x) => !x.long)!;
    expect(short.typeLabel).toBe('Short');
    const t = r.trades.find((x) => x.id === short.key)!;
    expect(short.entryTime).toBe(formatDateTime(t.entryTime, 'Asia/Jakarta'));
    expect(short.entryTime).not.toBe(formatDateTime(t.entryTime, 'UTC'));
  });

  it('uses the digits for prices', () => {
    const t = { ...r.trades[0], entryPrice: 1.08523, exitPrice: 1.0861 };
    const row = buildTradeRows([t], { ...base, digits: 5 }).rows[0];
    expect(row.entryPrice).toBe('1.08523');
    expect(row.exitPrice).toBe('1.08610');
  });
});

describe('niceTicks', () => {
  it('gives round values inside the range', () => {
    expect(niceTicks(0, 100, 4)).toEqual([0, 50, 100]);
    expect(niceTicks(9950, 10550, 4)).toEqual([10000, 10200, 10400]);
    expect(niceTicks(0, 1, 4)).toEqual([0, 0.5, 1]);
    expect(niceTicks(0.1, 0.7, 4)).toEqual([0.2, 0.4, 0.6]);
  });

  it('gives the one value of an empty range', () => {
    expect(niceTicks(5, 5)).toEqual([5]);
  });
});

describe('buildEquityChart', () => {
  const r = sampleStrategyReport();
  const o = { width: 900, height: 260, baseline: r.initialCapital, currency: 'USD', timeZone: 'UTC' };
  const coords = (points: string) => points.split(' ').map((p) => p.split(',').map(Number) as [number, number]);

  it('needs two points and some room', () => {
    expect(buildEquityChart([], o)).toBeNull();
    expect(buildEquityChart(r.equity.slice(0, 1), o)).toBeNull();
    expect(buildEquityChart(r.equity, { ...o, width: 0, height: 0 })).toBeNull();
    expect(buildEquityChart(r.equity, { ...o, width: 100 })).toBeNull();
  });

  it('draws every bar of a short curve, inside the plot', () => {
    const chart = buildEquityChart(r.equity, o)!;
    const line = coords(chart.line);
    expect(line).toHaveLength(r.equity.length);
    const { left, right, top, bottom } = chart.plot;
    for (const [x, y] of line) {
      expect(x).toBeGreaterThanOrEqual(left - 0.1);
      expect(x).toBeLessThanOrEqual(right + 0.1);
      expect(y).toBeGreaterThanOrEqual(top);
      expect(y).toBeLessThanOrEqual(bottom);
    }
    expect(line[0][0]).toBeCloseTo(left, 0);
    expect(line[line.length - 1][0]).toBeCloseTo(right, 0);
    expect(chart.baselineY).toBeGreaterThan(top);
    expect(chart.baselineY).toBeLessThan(bottom);
    expect(chart.baselineLabel).toBe('Initial capital 10,000');
  });

  it('draws a higher equity higher up', () => {
    const rising = [
      { time: 0, equity: 100, drawdown: 0 },
      { time: 60, equity: 200, drawdown: 0 },
    ];
    const [a, b] = coords(buildEquityChart(rising, { ...o, baseline: 100 })!.line);
    expect(b[1]).toBeLessThan(a[1]);
  });

  it('shades the drawdown between the running peak and the equity', () => {
    const chart = buildEquityChart(r.equity, o)!;
    expect(chart.area).not.toBe('');
    // the polygon goes out along the peak and back along the equity: twice as many corners as the curve
    expect(coords(chart.area)).toHaveLength(2 * r.equity.length);
    const flat: EquityPoint[] = [
      { time: 0, equity: 100, drawdown: 0 },
      { time: 3600, equity: 110, drawdown: 0 },
      { time: 7200, equity: 120, drawdown: 0 },
    ];
    expect(buildEquityChart(flat, { ...o, baseline: 100 })!.area).toBe('');
  });

  it('keeps the lowest and highest equity when it has to drop points', () => {
    const n = 50_000;
    const points: EquityPoint[] = [];
    let peak = 1000;
    for (let i = 0; i < n; i++) {
      const equity = 1000 + (i % 97) + (i === 12_345 ? -400 : 0) + (i === 40_001 ? 500 : 0);
      peak = Math.max(peak, equity);
      points.push({ time: i * 60, equity, drawdown: equity - peak });
    }
    const small = buildEquityChart(points, { ...o, width: 600, baseline: 1000 })!;
    const full = buildEquityChart(points, { ...o, width: 200_000, baseline: 1000 })!;
    const ys = (c: typeof small) => coords(c.line).map(([, y]) => y);
    expect(coords(small.line).length).toBeLessThan(2000);
    expect(coords(full.line)).toHaveLength(n);
    expect(Math.min(...ys(small))).toBeCloseTo(Math.min(...ys(full)), 5);
    expect(Math.max(...ys(small))).toBeCloseTo(Math.max(...ys(full)), 5);
  });

  it('labels the money axis with round values and the time axis with dates', () => {
    const chart = buildEquityChart(r.equity, o)!;
    const { top, bottom, left, right } = chart.plot;
    expect(chart.yTicks.length).toBeGreaterThanOrEqual(2);
    for (const t of chart.yTicks) {
      expect(t.pos).toBeGreaterThanOrEqual(top);
      expect(t.pos).toBeLessThanOrEqual(bottom);
      expect(t.label).toMatch(/^[\d,]+$/);
    }
    expect(chart.xTicks.length).toBeGreaterThanOrEqual(2);
    expect(chart.xTicks.length).toBeLessThanOrEqual(8);
    expect(chart.xTicks[0].anchor).toBe('start');
    expect(chart.xTicks[chart.xTicks.length - 1].anchor).toBe('end');
    for (const t of chart.xTicks) {
      expect(t.pos).toBeGreaterThanOrEqual(left - 0.1);
      expect(t.pos).toBeLessThanOrEqual(right + 0.1);
    }
    // the sample covers 20 days: dates
    expect(chart.xTicks[0].label).toBe('01 Jan 2024');
  });

  it('labels a curve of a few hours with the time of day', () => {
    const hours: EquityPoint[] = Array.from({ length: 7 }, (_, i) => ({ time: Date.UTC(2024, 0, 1, 8 + i) / 1000, equity: 100 + i, drawdown: 0 }));
    const chart = buildEquityChart(hours, { ...o, baseline: 100 })!;
    expect(chart.xTicks[0].label).toBe('01 Jan 08:00');
  });

  it('uses decimals on the money axis when the range is small', () => {
    const tiny: EquityPoint[] = [
      { time: 0, equity: 1.0, drawdown: 0 },
      { time: 60, equity: 1.4, drawdown: 0 },
    ];
    const chart = buildEquityChart(tiny, { ...o, baseline: 1 })!;
    expect(chart.yTicks.every((t) => /\.\d/.test(t.label))).toBe(true);
  });
});

describe('clampTesterHeight', () => {
  it('keeps the height between the limits', () => {
    expect(clampTesterHeight(320, 1000)).toBe(320);
    expect(clampTesterHeight(50, 1000)).toBe(TESTER_MIN);
    expect(clampTesterHeight(5000, 3000)).toBe(TESTER_MAX);
  });

  it('never takes more than 60% of a short window', () => {
    expect(clampTesterHeight(900, 1000)).toBe(600);
    expect(clampTesterHeight(900, 300)).toBe(TESTER_MIN);
  });

  it('falls back to the default for garbage', () => {
    expect(clampTesterHeight(Number.NaN, 1000)).toBe(TESTER_DEFAULT);
  });
});
