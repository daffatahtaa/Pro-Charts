import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from '../icons';
import { buildEquityChart, buildKpis, TONE_CLASS } from '../../services/strategyTesterView';
import type { StrategyReport } from '../../services/pine/strategyTypes';

/** `rgb(var(--c-down) / 0.2)`: a theme token with an opacity, for SVG paint that Tailwind has no class for */
const token = (name: string, alpha = 1) => `rgb(var(--c-${name}) / ${alpha})`;

/** Size of an element in its own layout pixels, kept up to date. */
function useElementSize(ref: React.RefObject<HTMLElement>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

const EquityCurve: React.FC<{ report: StrategyReport; timeZone: string }> = ({ report, timeZone }) => {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(box);
  const chart = useMemo(
    () =>
      buildEquityChart(report.equity, {
        width,
        height,
        baseline: report.initialCapital,
        currency: report.currency,
        timeZone,
      }),
    [report, width, height, timeZone],
  );

  return (
    <div className="flex-1 min-w-0 min-h-[170px] flex flex-col rounded bg-surface border border-line">
      <div className="px-3 pt-2 pb-1 flex items-center gap-3 text-[10.5px] text-muted shrink-0">
        <span className="uppercase tracking-wider">Equity curve</span>
        <span className="ml-auto flex items-center gap-3">
          <span className="flex items-center gap-1">
            <i className="inline-block w-3 h-[2px] bg-accent" aria-hidden="true" />
            Equity
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block w-3 h-2 bg-down/25" aria-hidden="true" />
            Drawdown
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block w-3 border-t border-dashed border-muted" aria-hidden="true" />
            Initial capital
          </span>
        </span>
      </div>
      <div ref={box} className="flex-1 min-h-0 relative">
        {chart ? (
          <svg
            width={chart.width}
            height={chart.height}
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            role="img"
            aria-label={`Equity curve from ${report.initialCapital.toLocaleString('en-US')} to ${report.endEquity.toLocaleString('en-US')}`}
            className="absolute inset-0 block"
          >
            {chart.yTicks.map((t) => (
              <g key={t.label}>
                <line x1={chart.plot.left} x2={chart.plot.right} y1={t.pos} y2={t.pos} style={{ stroke: token('line', 0.7) }} strokeWidth="1" />
                <text x={chart.plot.right + 6} y={t.pos + 3.5} className="fill-muted font-mono-num" fontSize="10">
                  {t.label}
                </text>
              </g>
            ))}
            {chart.xTicks.map((t, i) => (
              <text key={i} x={t.pos} y={chart.plot.bottom + 14} textAnchor={t.anchor} className="fill-muted font-mono-num" fontSize="10">
                {t.label}
              </text>
            ))}
            {chart.area && <polygon points={chart.area} style={{ fill: token('down', 0.25) }} />}
            <line
              x1={chart.plot.left}
              x2={chart.plot.right}
              y1={chart.baselineY}
              y2={chart.baselineY}
              style={{ stroke: token('muted') }}
              strokeWidth="1"
              strokeDasharray="4 3"
            />
            {/* the halo keeps the label readable where the curve runs through it */}
            <text
              x={chart.plot.left + 2}
              y={chart.baselineY - 4}
              className="fill-muted"
              fontSize="10"
              style={{ stroke: token('surface'), strokeWidth: 3, paintOrder: 'stroke' }}
            >
              {chart.baselineLabel}
            </text>
            <polyline points={chart.line} fill="none" style={{ stroke: token('accent') }} strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        ) : (
          width > 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-[11.5px] text-muted">
              Not enough bars to plot the equity curve.
            </div>
          )
        )}
      </div>
    </div>
  );
};

/**
 * The figures that matter most, the notices of the engine and the equity curve. On a wide window the figures
 * and notices sit left of the curve (the panel is wide and short); on a narrower one everything stacks and scrolls.
 */
export const OverviewTab: React.FC<{ report: StrategyReport; timeZone: string }> = ({ report, timeZone }) => {
  const kpis = useMemo(() => buildKpis(report), [report]);
  return (
    <div
      tabIndex={0}
      aria-label="Overview"
      className="h-full overflow-y-auto xl:overflow-hidden p-2 flex flex-col xl:flex-row gap-2 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent"
    >
      <div className="flex flex-col gap-1.5 shrink-0 xl:min-h-0 xl:w-[368px]">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-2 gap-1.5 shrink-0">
          {kpis.map((k) => (
            <div key={k.label} className="px-2 py-1.5 rounded bg-surface border border-line min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-muted truncate">{k.label}</div>
              <div className={`font-mono-num text-[14px] font-bold truncate ${TONE_CLASS[k.tone]}`}>{k.text}</div>
              <div className="text-[10.5px] font-mono-num text-muted truncate min-h-[14px]">{k.sub}</div>
            </div>
          ))}
        </div>

        {report.notices.length > 0 && (
          <ul aria-label="Notices" className="min-h-0 max-h-[88px] xl:max-h-none xl:flex-1 overflow-y-auto space-y-1">
            {report.notices.map((notice, i) => (
              <li key={i} className="flex items-start gap-1.5 px-2 py-1 rounded bg-warn/10 border border-warn/40 text-[11px] leading-[14px]">
                <AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0 text-warn" />
                <span className="text-fg">{notice}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <EquityCurve report={report} timeZone={timeZone} />
    </div>
  );
};
