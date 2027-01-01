import React from 'react';
import { PERF_PERIODS, tileAlpha, type PerfPeriod } from '../../utils/symbolDetail';
import { signed } from './PriceBlock';

export const Performance: React.FC<{ values: Record<PerfPeriod, number | null> }> = ({ values }) => (
  <div>
    <h3 className="text-[13px] font-semibold text-strong mb-1.5">Performance</h3>
    <div className="grid grid-cols-3 gap-1.5">
      {PERF_PERIODS.map((p) => {
        const v = values[p];
        const token = v !== null && v < 0 ? 'down' : 'up';
        return (
          <div
            key={p}
            className="rounded-md bg-surface py-1.5 text-center"
            style={v === null ? undefined : { backgroundColor: `rgb(var(--c-${token}) / ${tileAlpha(v)})` }}
          >
            <span
              className={`font-mono-num text-[12.5px] font-semibold ${
                v === null ? 'text-muted' : v >= 0 ? 'text-up' : 'text-down'
              }`}
            >
              {v === null ? '—' : `${signed(v, 2)}%`}
            </span>
            <small className="block text-[10.5px] text-soft">{p}</small>
          </div>
        );
      })}
    </div>
  </div>
);
