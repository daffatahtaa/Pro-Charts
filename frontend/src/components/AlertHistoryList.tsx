import React from 'react';
import { useChartStore } from '../store/useChartStore';
import { CONDITION_LABEL } from '../utils/alerts';

const when = (ms: number) =>
  new Date(ms).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The alerts that fired: when, on what, at which price, with a button that opens that chart. */
export const AlertHistoryList: React.FC = () => {
  const history = useChartStore((s) => s.alertHistory);
  const ticks = useChartStore((s) => s.watchlistTicks);
  const clearAlertHistory = useChartStore((s) => s.clearAlertHistory);
  const setSymbol = useChartStore((s) => s.setSymbol);

  if (history.length === 0) {
    return <div className="p-6 text-center text-[11.5px] text-muted">No alert has fired yet.</div>;
  }
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <ul className="flex-1 overflow-y-auto divide-y divide-line/40" aria-label="Alert history">
        {history.map((h) => (
          <li key={h.id} className="px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[12px] font-semibold text-fg">{h.symbol}</span>
                <span className="font-mono-num text-[11.5px] text-warn">
                  @ {Number(h.price.toFixed(ticks[h.symbol]?.digits ?? 5))}
                </span>
              </div>
              <div className="text-[10.5px] text-muted truncate">
                {when(h.at)} · {CONDITION_LABEL[h.condition]}
                {h.line ? ` · ${h.line}` : h.note ? ` · ${h.note}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSymbol(h.symbol)}
              title={`Open the ${h.symbol} chart`}
              className="shrink-0 px-1.5 py-0.5 rounded bg-accent/15 hover:bg-accent/30 text-accent text-[10px] font-semibold cursor-pointer"
            >
              Open chart
            </button>
          </li>
        ))}
      </ul>
      <div className="p-2 border-t border-line">
        <button type="button" onClick={clearAlertHistory} className="text-[11px] text-muted hover:text-down cursor-pointer">
          Clear history
        </button>
      </div>
    </div>
  );
};
