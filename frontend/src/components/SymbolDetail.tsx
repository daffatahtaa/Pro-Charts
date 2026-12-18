import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useChartStore } from '../store/useChartStore';
import type { Candle, EconomicEventItem } from '../types/chart';
import { formatTradePrice } from '../utils/formatPrice';
import { PERF_PERIODS, eventTime, nearest, performance, placeIn, rangeSince } from '../utils/symbolDetail';
import { changeOf } from '../utils/watchlist';
import { getMarketOpenStatus } from './ChartLegend';

const YEAR_MS = 365 * 86_400_000;
const signed = (v: number, digits: number) => `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;

const RangeBar: React.FC<{ label: string; low: number; high: number; price: number; digits: number }> = ({
  label,
  low,
  high,
  price,
  digits,
}) => (
  <div>
    <div className="flex justify-between text-[11px] text-soft">
      <span>{label}</span>
      <span className="font-mono-num">
        {formatTradePrice(low, digits)} – {formatTradePrice(high, digits)}
      </span>
    </div>
    <div className="relative h-1 rounded-sm bg-line mt-[5px] mb-[3px]">
      <i
        className="absolute -top-[3px] w-0.5 h-2.5 rounded-sm bg-strong"
        style={{ left: `${placeIn(price, low, high)}%` }}
      />
    </div>
  </div>
);

/** What the watchlist's selected symbol is doing: price, session, ranges, performance, news. */
export const SymbolDetail: React.FC = () => {
  const symbol = useChartStore((s) => s.symbol);
  const info = useChartStore((s) => s.symbolInfo);
  const tick = useChartStore((s) => s.watchlistTicks[symbol]);
  const liveTick = useChartStore((s) => s.liveTick);
  const wsConnected = useChartStore((s) => s.wsConnected);
  const [daily, setDaily] = useState<Candle[]>([]);
  const [news, setNews] = useState<EconomicEventItem[]>([]);

  useEffect(() => {
    let current = true;
    setDaily([]);
    setNews([]);
    api
      .getCandles(symbol, '1D', 400)
      .then((r) => current && setDaily(r.candles))
      .catch(() => {});
    api
      .getChartNews({ symbol })
      .then((r) => current && setNews(r.events))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [symbol]);

  const own = info.symbol === symbol ? info : undefined;
  const digits = tick?.digits ?? own?.digits ?? 2;
  const live = liveTick?.symbol === symbol ? liveTick.bid : undefined;
  const price = tick?.bid ?? live ?? daily[daily.length - 1]?.close ?? 0;
  const prevClose = daily.length >= 2 ? daily[daily.length - 2].close : 0;
  const pct = tick ? tick.change_pct : prevClose > 0 ? (price / prevClose - 1) * 100 : null;
  const chg = tick ? changeOf(tick) : prevClose > 0 ? price - prevClose : null;
  const tone = (pct ?? 0) >= 0 ? 'text-up' : 'text-down';
  const market = getMarketOpenStatus(symbol, wsConnected, liveTick, false);
  const ready = price > 0 && daily.length > 0;
  const day = ready ? rangeSince(daily.slice(-1), 0, price) : null;
  const year = ready ? rangeSince(daily, Date.now() - YEAR_MS, price) : null;
  const perf = performance(daily, price);
  const now = Date.now();

  return (
    <section
      aria-label={`${symbol} details`}
      className="shrink-0 max-h-[45%] overflow-y-auto border-t border-line px-3 py-2.5 flex flex-col gap-2"
    >
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-accent/20 text-accent text-[10px] font-bold flex items-center justify-center shrink-0">
          {symbol.slice(0, 2)}
        </span>
        <div className="min-w-0">
          <div className="text-[14px] font-bold text-strong leading-tight">{symbol}</div>
          <div className="text-[11px] text-muted truncate">
            {[own?.description, own?.category].filter(Boolean).join(' · ')}
          </div>
        </div>
      </div>

      <div className="flex items-baseline gap-2.5">
        <span className="font-mono-num text-2xl font-semibold text-strong">{formatTradePrice(price, digits)}</span>
        <span className={`font-mono-num text-[12px] ${tone}`}>
          {chg !== null && pct !== null ? `${signed(chg, digits)}  ${signed(pct, 2)}%` : '—'}
        </span>
      </div>

      <div className="flex items-center gap-1.5 text-[11px] text-muted">
        <i className={`w-1.5 h-1.5 rounded-full ${market.isOpen ? 'bg-up' : 'bg-muted'}`} />
        <span className={market.isOpen ? 'text-up' : ''}>{`Market ${market.label.toLowerCase()}`}</span>
      </div>

      {day && <RangeBar label="Day's range" low={day.low} high={day.high} price={price} digits={digits} />}
      {year && <RangeBar label="52-week range" low={year.low} high={year.high} price={price} digits={digits} />}

      <div className="grid grid-cols-6 gap-1">
        {PERF_PERIODS.map((p) => {
          const v = perf[p];
          return (
            <div key={p} className="rounded bg-surface py-1 text-center text-[11px] font-semibold">
              <span className={v === null ? 'text-muted' : v >= 0 ? 'text-up' : 'text-down'}>
                {v === null ? '—' : `${signed(v, 1)}%`}
              </span>
              <small className="block text-[9.5px] font-normal text-muted">{p}</small>
            </div>
          );
        })}
      </div>

      {news.length > 0 && (
        <ul aria-label="News" className="flex flex-col gap-[5px] text-[11.5px] text-soft">
          {nearest(news, now, 3).map((e) => (
            <li key={e.id} className="flex gap-2">
              <time className="font-mono-num text-muted shrink-0 w-[42px]">{eventTime(e.event_time_ms, now)}</time>
              {/^https?:\/\//.test(e.url) ? (
                <a href={e.url} target="_blank" rel="noopener noreferrer" className="truncate hover:text-fg" title={e.title}>
                  {e.title}
                </a>
              ) : (
                <span className="truncate" title={e.title}>
                  {e.title}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
