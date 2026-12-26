import React, { useMemo } from 'react';
import { buildSummary, TONE_CLASS, type SummaryCell } from '../../services/strategyTesterView';
import type { StrategyReport } from '../../services/pine/strategyTypes';

const Value: React.FC<{ cell?: SummaryCell }> = ({ cell }) => (
  <td className="py-1 px-3 text-right align-top">
    {cell && (
      <>
        <div className={TONE_CLASS[cell.tone]}>{cell.text}</div>
        {cell.sub && <div className="text-[10.5px] text-muted">{cell.sub}</div>}
      </>
    )}
  </td>
);

/** Every figure of the report in columns for all trades, long trades and short trades. */
export const SummaryTab: React.FC<{ report: StrategyReport }> = ({ report }) => {
  const sections = useMemo(() => buildSummary(report), [report]);
  return (
    <div
      tabIndex={0}
      aria-label="Performance summary"
      className="h-full overflow-auto outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent"
    >
      <table className="w-full max-w-[920px] mx-auto text-left border-collapse text-[11.5px]">
        <caption className="sr-only">Performance summary for all, long and short trades</caption>
        <thead className="sticky top-0 z-10 bg-surface text-muted border-b border-line">
          <tr>
            <th scope="col" className="py-1.5 px-3 font-medium">Metric</th>
            <th scope="col" className="py-1.5 px-3 font-medium text-right w-[22%]">All</th>
            <th scope="col" className="py-1.5 px-3 font-medium text-right w-[22%]">Long</th>
            <th scope="col" className="py-1.5 px-3 font-medium text-right w-[22%]">Short</th>
          </tr>
        </thead>
        {sections.map((section) => (
          <tbody key={section.title} className="font-mono-num">
            <tr>
              <th
                colSpan={4}
                scope="colgroup"
                className="py-1 px-3 text-left font-sans text-[10px] uppercase tracking-wider text-muted bg-surface/50 border-b border-line/40"
              >
                {section.title}
              </th>
            </tr>
            {section.rows.map((row) => (
              <tr key={row.label} className="border-b border-line/40 hover:bg-surface/60">
                <th scope="row" className="py-1 px-3 font-sans font-normal text-fg align-top">
                  {row.label}
                </th>
                <Value cell={row.all} />
                <Value cell={row.long} />
                <Value cell={row.short} />
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
};
