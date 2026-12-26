// What the Strategy Tester panel shows, worked out as plain data: number and time formatting, the overview
// cards, the performance summary, the trade rows and the equity-curve geometry. No React and no DOM here,
// so it runs (and is tested) in a plain node environment; the components only draw what these return.
//
// Units, as strategyTypes.ts defines them: money in the strategy's currency, percentages on a 0-100 scale,
// times in seconds since the epoch. The engine may give losses and the drawdown as negative numbers or as
// magnitudes; the panel shows them negative either way.
import type { EquityPoint, StrategyReport, StrategyStats, StrategyTrade } from './pine/strategyTypes';

export const DASH = '—';

type Num = number | null | undefined;
const finite = (v: Num): v is number => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------- numbers

// One formatter per precision: Number.toLocaleString builds a new one on every call, which is too slow for
// the thousands of figures in a list of trades.
const numberFormats = new Map<string, Intl.NumberFormat>();

function group(v: number, min: number, max: number): string {
  const key = `${min}:${max}`;
  let f = numberFormats.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });
    numberFormats.set(key, f);
  }
  return f.format(v);
}

/** A number as text; a value that rounds to zero gets no sign, so "-0.00" never shows. */
function num(v: Num, min: number, max: number, plus = false): string {
  if (!finite(v)) return DASH;
  const text = group(Math.abs(v), min, max);
  const zero = !/[1-9]/.test(text);
  return `${zero ? '' : v < 0 ? '-' : plus ? '+' : ''}${text}`;
}

const CURRENCY_SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' };

/** Money with the currency's symbol and two decimals (none for JPY); "1,500.00 CHF" for a currency without one. */
export function fmtMoney(v: Num, currency: string, plus = false): string {
  if (!finite(v)) return DASH;
  const cur = (currency || '').trim().toUpperCase();
  const decimals = cur === 'JPY' ? 0 : 2;
  const text = group(Math.abs(v), decimals, decimals);
  const sign = !/[1-9]/.test(text) ? '' : v < 0 ? '-' : plus ? '+' : '';
  const symbol = CURRENCY_SYMBOLS[cur];
  return symbol ? `${sign}${symbol}${text}` : cur ? `${sign}${text} ${cur}` : `${sign}${text}`;
}

/** A price with the decimals of the symbol; a dash for one that is not positive (no price). */
const fmtPrice = (v: Num, digits: number): string => {
  const d = Math.max(0, Math.min(8, Math.round(digits)));
  return finite(v) && v > 0 ? group(v, d, d) : DASH;
};

export const fmtPct = (v: Num, plus = false): string => (finite(v) ? `${num(v, 2, 2, plus)}%` : DASH);
export const fmtRatio = (v: Num): string => num(v, 2, 2);
export const fmtCount = (v: Num): string => num(v, 0, 0);
export const fmtQty = (v: Num): string => num(v, 0, 4);
export const fmtBars = (v: Num): string => num(v, 0, 1);

export type Tone = 'up' | 'down' | 'neutral';
export const toneOf = (v: Num): Tone => (!finite(v) || Math.abs(v) < 0.005 ? 'neutral' : v > 0 ? 'up' : 'down');
/** Theme token classes for the tones (components use these, never a colour value). */
export const TONE_CLASS: Record<Tone, string> = { up: 'text-up', down: 'text-down', neutral: 'text-fg' };

// ---------------------------------------------------------------- time

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    const make = (tz: string) =>
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
    try {
      f = make(timeZone);
    } catch {
      f = make('UTC'); // an unknown zone name must not break the panel
    }
    formatters.set(timeZone, f);
  }
  return f;
}

/** "26 Dec 2026" and "14:30" for a time in seconds, in the given IANA time zone. */
export function dateParts(seconds: number, timeZone: string): { date: string; time: string; day: string } {
  const p: Record<string, string> = {};
  for (const part of formatterFor(timeZone).formatToParts(seconds * 1000)) p[part.type] = part.value;
  return { date: `${p.day} ${p.month} ${p.year}`, time: `${p.hour}:${p.minute}`, day: `${p.day} ${p.month}` };
}

const stamps = new Map<string, string>();

/** "26 Dec 2024 14:30"; remembered per time and zone, as the same trades are drawn again after every run. */
export function formatDateTime(seconds: number | null, timeZone: string): string {
  if (!finite(seconds)) return '';
  const key = `${timeZone}|${seconds}`;
  let text = stamps.get(key);
  if (text === undefined) {
    const { date, time } = dateParts(seconds, timeZone);
    text = `${date} ${time}`;
    if (stamps.size >= 20_000) stamps.clear();
    stamps.set(key, text);
  }
  return text;
}

// ---------------------------------------------------------------- overview and summary

export interface SummaryCell {
  text: string;
  /** a second line, e.g. the percentage under an amount */
  sub?: string;
  tone: Tone;
}

export interface Kpi extends SummaryCell {
  label: string;
}

/** a row of the summary; `long` and `short` are missing for figures that exist for the whole strategy only */
export interface SummaryRow {
  label: string;
  all: SummaryCell;
  long?: SummaryCell;
  short?: SummaryCell;
}

export interface SummarySection {
  title: string;
  rows: SummaryRow[];
}

const cell = (text: string, tone: Tone = 'neutral', sub?: string): SummaryCell => ({ text, tone, ...(sub === undefined ? {} : { sub }) });
const magnitude = (v: Num): number | null => (finite(v) ? Math.abs(v) : null);

/** An amount with its sign; `pct` becomes the second line. */
function money(v: Num, currency: string, pct?: Num): SummaryCell {
  return cell(fmtMoney(v, currency, true), toneOf(v), pct === undefined ? undefined : fmtPct(pct, true));
}
/** An amount that is always shown as is (no plus sign), tinted by its sign. */
function amount(v: Num, currency: string): SummaryCell {
  return cell(fmtMoney(v, currency), toneOf(v));
}
/** A loss, shown negative whichever sign the engine used. */
function loss(v: Num, currency: string, pct?: Num): SummaryCell {
  const m = magnitude(v);
  return cell(fmtMoney(m === null ? null : -m, currency), m === null ? 'neutral' : toneOf(-m), pct === undefined ? undefined : fmtPct(finite(pct) ? -Math.abs(pct) : null, true));
}
const factor = (v: Num): SummaryCell => cell(fmtRatio(v), finite(v) ? (v >= 1 ? 'up' : 'down') : 'neutral');
const plain = (text: string): SummaryCell => cell(text);

export function buildKpis(report: StrategyReport): Kpi[] {
  const s = report.stats.all;
  const c = report.currency;
  const open = s.totalOpen > 0 ? ` · ${fmtCount(s.totalOpen)} open` : '';
  return [
    { label: 'Net profit', ...money(s.netProfit, c, s.netProfitPct) },
    { label: 'Closed trades', ...cell(fmtCount(s.totalClosed), 'neutral', `${fmtCount(s.winners)}W / ${fmtCount(s.losers)}L${open}`) },
    { label: 'Percent profitable', ...cell(fmtPct(s.percentProfitable), 'neutral', `${fmtCount(s.winners)} of ${fmtCount(s.totalClosed)}`) },
    { label: 'Profit factor', ...factor(s.profitFactor), sub: 'gross profit / gross loss' },
    { label: 'Max drawdown', ...loss(report.maxDrawdown, c, report.maxDrawdownPct) },
    { label: 'Avg trade', ...money(s.avgTrade, c, s.avgTradePct) },
  ];
}

export function buildSummary(report: StrategyReport): SummarySection[] {
  const c = report.currency;
  const { all, long, short } = report.stats;
  const sides = (label: string, pick: (s: StrategyStats) => SummaryCell): SummaryRow => ({
    label,
    all: pick(all),
    long: pick(long),
    short: pick(short),
  });
  return [
    {
      title: 'Returns',
      rows: [
        sides('Net profit', (s) => money(s.netProfit, c, s.netProfitPct)),
        sides('Gross profit', (s) => amount(s.grossProfit, c)),
        sides('Gross loss', (s) => loss(s.grossLoss, c)),
        sides('Profit factor', (s) => factor(s.profitFactor)),
        sides('Commission paid', (s) => plain(fmtMoney(s.commissionPaid, c))),
      ],
    },
    {
      title: 'Trades',
      rows: [
        sides('Total closed trades', (s) => plain(fmtCount(s.totalClosed))),
        sides('Total open trades', (s) => plain(fmtCount(s.totalOpen))),
        sides('Winning trades', (s) => plain(fmtCount(s.winners))),
        sides('Losing trades', (s) => plain(fmtCount(s.losers))),
        sides('Break-even trades', (s) => plain(fmtCount(s.breakeven))),
        sides('Percent profitable', (s) => plain(fmtPct(s.percentProfitable))),
        sides('Max contracts held', (s) => plain(fmtQty(s.maxContracts))),
      ],
    },
    {
      title: 'Averages',
      rows: [
        sides('Avg trade', (s) => money(s.avgTrade, c, s.avgTradePct)),
        sides('Avg winning trade', (s) => amount(s.avgWin, c)),
        sides('Avg losing trade', (s) => loss(s.avgLoss, c)),
        sides('Ratio avg win / avg loss', (s) => plain(fmtRatio(s.ratioAvgWinLoss))),
        sides('Largest winning trade', (s) => amount(s.largestWin, c)),
        sides('Largest losing trade', (s) => loss(s.largestLoss, c)),
        sides('Avg bars in trades', (s) => plain(fmtBars(s.avgBarsInTrade))),
        sides('Avg bars in winning trades', (s) => plain(fmtBars(s.avgBarsInWinners))),
        sides('Avg bars in losing trades', (s) => plain(fmtBars(s.avgBarsInLosers))),
      ],
    },
    {
      title: 'Whole strategy',
      rows: [
        { label: 'Max drawdown', all: loss(report.maxDrawdown, c, report.maxDrawdownPct) },
        { label: 'Max run-up', all: cell(fmtMoney(magnitude(report.maxRunup), c), toneOf(magnitude(report.maxRunup))) },
        { label: 'Buy & hold return', all: money(report.buyHoldReturn, c, report.buyHoldReturnPct) },
        { label: 'Sharpe ratio', all: plain(fmtRatio(report.sharpe)) },
        { label: 'Sortino ratio', all: plain(fmtRatio(report.sortino)) },
      ],
    },
  ];
}

// ---------------------------------------------------------------- list of trades

export interface TradeRow {
  /** the trade's number, also its key */
  key: number;
  long: boolean;
  typeLabel: 'Long' | 'Short';
  entrySignal: string;
  entryComment: string;
  entryPrice: string;
  entryTime: string;
  exitSignal: string;
  exitComment: string;
  /** "Open" while the trade is open */
  exitPrice: string;
  exitTime: string;
  open: boolean;
  qty: string;
  profit: string;
  profitPct: string;
  profitTone: Tone;
  cumProfit: string;
  cumTone: Tone;
  runup: string;
  runupTone: Tone;
  drawdown: string;
  drawdownTone: Tone;
}

export interface TradeRowsOptions {
  currency: string;
  timeZone: string;
  /** decimals of a price */
  digits: number;
  newestFirst: boolean;
  /** the most rows to build */
  limit: number;
}

export function buildTradeRows(trades: StrategyTrade[], o: TradeRowsOptions): { rows: TradeRow[]; hidden: number } {
  const take = Math.max(0, Math.min(trades.length, Math.floor(o.limit)));
  const shown = o.newestFirst ? trades.slice(trades.length - take).reverse() : trades.slice(0, take);
  const rows = shown.map((t): TradeRow => {
    const dd = magnitude(t.drawdown);
    const drawdown = dd === null ? null : -dd;
    return {
      key: t.id,
      long: t.direction === 'long',
      typeLabel: t.direction === 'long' ? 'Long' : 'Short',
      entrySignal: t.entryId,
      entryComment: t.entryComment,
      entryPrice: fmtPrice(t.entryPrice, o.digits),
      entryTime: formatDateTime(t.entryTime, o.timeZone),
      exitSignal: t.open ? '' : t.exitId,
      exitComment: t.open ? '' : t.exitComment,
      exitPrice: t.open ? 'Open' : fmtPrice(t.exitPrice, o.digits),
      exitTime: t.open ? '' : formatDateTime(t.exitTime, o.timeZone),
      open: t.open,
      qty: fmtQty(t.qty),
      profit: fmtMoney(t.profit, o.currency, true),
      profitPct: fmtPct(t.profitPct, true),
      profitTone: toneOf(t.profit),
      cumProfit: fmtMoney(t.cumProfit, o.currency, true),
      cumTone: toneOf(t.cumProfit),
      runup: fmtMoney(t.runup, o.currency, true),
      runupTone: toneOf(t.runup),
      drawdown: fmtMoney(drawdown, o.currency),
      drawdownTone: toneOf(drawdown),
    };
  });
  return { rows, hidden: trades.length - rows.length };
}

// ---------------------------------------------------------------- equity curve

export interface ChartTick {
  /** x for the time axis, y for the money axis */
  pos: number;
  label: string;
  anchor?: 'start' | 'middle' | 'end';
}

export interface EquityChart {
  width: number;
  height: number;
  plot: { left: number; top: number; right: number; bottom: number };
  /** `x,y x,y ...` of the equity curve */
  line: string;
  /** the polygon between the running peak and the equity (the drawdown); empty when there was none */
  area: string;
  baselineY: number;
  baselineLabel: string;
  yTicks: ChartTick[];
  xTicks: ChartTick[];
}

export interface EquityChartOptions {
  width: number;
  height: number;
  /** the initial capital */
  baseline: number;
  currency: string;
  timeZone: string;
}

const Y_AXIS_WIDTH = 64;
const X_AXIS_HEIGHT = 20;
const PAD = 8;

/** Round values for an axis: 1, 2 or 5 times a power of ten, about `target` of them between lo and hi. */
export function niceTicks(lo: number, hi: number, target = 4): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const raw = span / target;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * unit).find((s) => s >= raw) as number;
  const ticks: number[] = [];
  for (let i = Math.ceil(lo / step - 1e-9); i <= Math.floor(hi / step + 1e-9); i++) ticks.push(Number((i * step).toPrecision(12)));
  return ticks;
}

/** At most about `cap` indexes of 0..n-1: the lowest and highest equity of each stretch, plus the first and the last. */
function pickIndexes(points: EquityPoint[], cap: number): number[] {
  const n = points.length;
  if (n <= cap) return points.map((_, i) => i);
  const buckets = Math.max(1, Math.floor(cap / 2));
  const picked = new Set<number>([0, n - 1]);
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor((b * n) / buckets);
    const to = Math.max(from + 1, Math.floor(((b + 1) * n) / buckets));
    let lo = from;
    let hi = from;
    for (let i = from; i < to; i++) {
      if (points[i].equity < points[lo].equity) lo = i;
      if (points[i].equity > points[hi].equity) hi = i;
    }
    picked.add(lo);
    picked.add(hi);
  }
  return [...picked].sort((a, b) => a - b);
}

const tickDecimals = (step: number): number => (step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step))));

export function buildEquityChart(points: EquityPoint[], o: EquityChartOptions): EquityChart | null {
  const n = points.length;
  const plot = { left: PAD, top: PAD, right: o.width - Y_AXIS_WIDTH, bottom: o.height - X_AXIS_HEIGHT };
  if (n < 2 || plot.right - plot.left < 40 || plot.bottom - plot.top < 30) return null;

  const peakOf = (p: EquityPoint) => p.equity - Math.min(0, p.drawdown);
  let lo = o.baseline;
  let hi = o.baseline;
  for (const p of points) {
    lo = Math.min(lo, p.equity);
    hi = Math.max(hi, peakOf(p));
  }
  const pad = hi > lo ? (hi - lo) * 0.05 : Math.max(1, Math.abs(hi) * 0.01);
  lo -= pad;
  hi += pad;

  const x = (i: number) => plot.left + (i / (n - 1)) * (plot.right - plot.left);
  const y = (v: number) => plot.bottom - ((v - lo) / (hi - lo)) * (plot.bottom - plot.top);
  const pt = (px: number, py: number) => `${px.toFixed(1)},${py.toFixed(1)}`;

  const indexes = pickIndexes(points, Math.floor((plot.right - plot.left) * 1.5));
  const line = indexes.map((i) => pt(x(i), y(points[i].equity))).join(' ');
  const fell = indexes.some((i) => points[i].drawdown < 0);
  const area = fell
    ? [...indexes.map((i) => pt(x(i), y(peakOf(points[i])))), ...[...indexes].reverse().map((i) => pt(x(i), y(points[i].equity)))].join(' ')
    : '';

  const ticks = niceTicks(lo, hi, Math.max(2, Math.round((plot.bottom - plot.top) / 40)));
  const decimals = tickDecimals(ticks.length > 1 ? ticks[1] - ticks[0] : 1);
  const yTicks = ticks.map((v) => ({ pos: y(v), label: group(v, decimals, decimals) }));

  const count = Math.max(2, Math.min(8, Math.floor((plot.right - plot.left) / 120)));
  const longSpan = points[n - 1].time - points[0].time >= 2 * 86400;
  const xTicks: ChartTick[] = [];
  for (let k = 0; k < count; k++) {
    const i = Math.round((k * (n - 1)) / (count - 1));
    const d = dateParts(points[i].time, o.timeZone);
    xTicks.push({
      pos: x(i),
      label: longSpan ? d.date : `${d.day} ${d.time}`,
      anchor: k === 0 ? 'start' : k === count - 1 ? 'end' : 'middle',
    });
  }

  return {
    width: o.width,
    height: o.height,
    plot,
    line,
    area,
    baselineY: y(o.baseline),
    baselineLabel: `Initial capital ${group(o.baseline, 0, 2)}`,
    yTicks,
    xTicks,
  };
}

// ---------------------------------------------------------------- panel height

export const TESTER_MIN = 180;
export const TESTER_MAX = 640;
export const TESTER_DEFAULT = 340;

/** Height of the panel, kept between the limits and below 60% of a short window. */
export function clampTesterHeight(height: number, viewport: number): number {
  if (!Number.isFinite(height)) return TESTER_DEFAULT;
  const max = Math.min(TESTER_MAX, Math.max(TESTER_MIN, Math.floor(viewport * 0.6)));
  return Math.round(Math.min(max, Math.max(TESTER_MIN, height)));
}
