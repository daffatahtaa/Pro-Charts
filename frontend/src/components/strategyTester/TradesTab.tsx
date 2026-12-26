import React, { useMemo, useState } from 'react';
import { ArrowUpDown } from '../icons';
import { buildTradeRows, TONE_CLASS, type TradeRow } from '../../services/strategyTesterView';
import type { StrategyReport } from '../../services/pine/strategyTypes';

/** rows drawn at first, and added by each "Show more" */
const PAGE = 500;

const Signal: React.FC<{ id: string; comment: string }> = ({ id, comment }) => (
  <div className="font-sans max-w-[170px]">
    <div className="text-fg truncate" title={id}>{id || '—'}</div>
    {comment && (
      <div className="text-[10.5px] text-muted truncate" title={comment}>
        {comment}
      </div>
    )}
  </div>
);

/** Memoised on the row's text: the strategy publishes a new report after every run, and most rows do not change. */
const TradeRowView = React.memo(
  ({ row }: { row: TradeRow }) => (
    <tr className="hover:bg-surface/80">
      <td className="py-1 px-3 align-top text-muted">{row.key}</td>
      <td className="py-1 px-2 align-top">
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold ${
            row.long ? 'bg-up/20 text-up' : 'bg-down/20 text-down'
          }`}
        >
          {row.typeLabel}
        </span>
      </td>
      <td className="py-1 px-2 align-top">
        <Signal id={row.entrySignal} comment={row.entryComment} />
      </td>
      <td className="py-1 px-2 align-top text-right whitespace-nowrap">
        <div className="text-fg">{row.entryPrice}</div>
        <div className="text-[10.5px] text-muted">{row.entryTime}</div>
      </td>
      <td className="py-1 px-2 align-top">{row.open ? null : <Signal id={row.exitSignal} comment={row.exitComment} />}</td>
      <td className="py-1 px-2 align-top text-right whitespace-nowrap">
        {row.open ? (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold bg-accent/15 text-accent">Open</span>
        ) : (
          <>
            <div className="text-fg">{row.exitPrice}</div>
            <div className="text-[10.5px] text-muted">{row.exitTime}</div>
          </>
        )}
      </td>
      <td className="py-1 px-2 align-top text-right text-fg">{row.qty}</td>
      <td className={`py-1 px-2 align-top text-right whitespace-nowrap font-semibold ${TONE_CLASS[row.profitTone]}`}>
        <div>{row.profit}</div>
        <div className="text-[10.5px] font-normal">{row.profitPct}</div>
      </td>
      <td className={`py-1 px-2 align-top text-right whitespace-nowrap ${TONE_CLASS[row.cumTone]}`}>{row.cumProfit}</td>
      <td className={`py-1 px-2 align-top text-right whitespace-nowrap ${TONE_CLASS[row.runupTone]}`}>{row.runup}</td>
      <td className={`py-1 px-3 align-top text-right whitespace-nowrap ${TONE_CLASS[row.drawdownTone]}`}>{row.drawdown}</td>
    </tr>
  ),
  (a, b) => (Object.keys(a.row) as (keyof TradeRow)[]).every((k) => a.row[k] === b.row[k]),
);
TradeRowView.displayName = 'TradeRowView';

/** One row per trade, newest or oldest first, with the first 500 drawn and a button for the rest. */
export const TradesTab: React.FC<{ report: StrategyReport; timeZone: string; digits: number }> = ({ report, timeZone, digits }) => {
  const [newestFirst, setNewestFirst] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const { rows, hidden } = useMemo(
    () => buildTradeRows(report.trades, { currency: report.currency, timeZone, digits, newestFirst, limit }),
    [report, timeZone, digits, newestFirst, limit],
  );
  const total = report.trades.length;
  const open = report.trades.filter((t) => t.open).length;

  if (total === 0) {
    return <div className="h-full flex items-center justify-center text-[12px] text-muted">The strategy has not traded yet.</div>;
  }

  return (
    <div className="h-full flex flex-col">
      <div className="shrink-0 flex items-center gap-3 px-3 py-1 border-b border-line/60 text-[11px] text-muted">
        <span>
          {total.toLocaleString('en-US')} {total === 1 ? 'trade' : 'trades'}
          {open > 0 && ` (${open} open)`}
        </span>
        <button
          type="button"
          onClick={() => setNewestFirst((v) => !v)}
          title={newestFirst ? 'Show the oldest trade first' : 'Show the newest trade first'}
          className="ml-auto flex items-center gap-1 px-2 py-0.5 rounded border border-line text-fg hover:bg-line/40 outline-none focus-visible:ring-1 focus-visible:ring-accent"
        >
          <ArrowUpDown className="w-3 h-3 text-muted" />
          {newestFirst ? 'Newest first' : 'Oldest first'}
        </button>
      </div>

      <div
        tabIndex={0}
        aria-label="List of trades"
        className="flex-1 min-h-0 overflow-auto outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <table className="w-full text-left border-collapse text-[11.5px]">
          <caption className="sr-only">Trades of the strategy, {newestFirst ? 'newest' : 'oldest'} first</caption>
          <thead className="sticky top-0 z-10 bg-surface text-muted border-b border-line">
            <tr>
              <th scope="col" className="py-1.5 px-3 font-medium">#</th>
              <th scope="col" className="py-1.5 px-2 font-medium">Type</th>
              <th scope="col" className="py-1.5 px-2 font-medium">Entry signal</th>
              <th scope="col" className="py-1.5 px-2 font-medium text-right">Entry</th>
              <th scope="col" className="py-1.5 px-2 font-medium">Exit signal</th>
              <th scope="col" className="py-1.5 px-2 font-medium text-right">Exit</th>
              <th scope="col" className="py-1.5 px-2 font-medium text-right">Qty</th>
              <th scope="col" className="py-1.5 px-2 font-medium text-right">Profit</th>
              <th scope="col" className="py-1.5 px-2 font-medium text-right">Cum. profit</th>
              <th scope="col" className="py-1.5 px-2 font-medium text-right">Run-up</th>
              <th scope="col" className="py-1.5 px-3 font-medium text-right">Drawdown</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/40 font-mono-num">
            {rows.map((row) => (
              <TradeRowView key={row.key} row={row} />
            ))}
          </tbody>
        </table>
        {hidden > 0 && (
          <div className="p-2 flex items-center justify-center gap-3 text-[11px] text-muted">
            <span>
              Showing {rows.length.toLocaleString('en-US')} of {total.toLocaleString('en-US')}
            </span>
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE)}
              className="px-2.5 py-1 rounded bg-accent/15 hover:bg-accent/25 text-accent font-semibold outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              Show more ({Math.min(hidden, PAGE).toLocaleString('en-US')})
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
