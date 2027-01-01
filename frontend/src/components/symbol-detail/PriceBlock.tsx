import React from 'react';
import { formatTradePrice } from '../../utils/formatPrice';
import { quoteTime } from '../../utils/symbolDetail';

export const signed = (v: number, digits: number) => `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;

interface Props {
  price: number;
  digits: number;
  currency: string;
  change: number | null;
  changePct: number | null;
  bid?: number;
  ask?: number;
  quotedAt?: number;
  /** The quote's time is the trading server's wall clock, not real time. */
  serverClock: boolean;
}

export const PriceBlock: React.FC<Props> = (p) => {
  const tone = (p.changePct ?? 0) >= 0 ? 'text-up' : 'text-down';
  const pill = 'rounded-full px-2.5 py-0.5 font-mono-num text-[12px]';
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline gap-1">
        <span className="font-mono-num text-[26px] leading-tight font-semibold text-strong">
          {formatTradePrice(p.price, p.digits)}
        </span>
        {p.currency && <span className="text-[11px] font-semibold text-soft">{p.currency}</span>}
      </div>
      <div className={`font-mono-num text-[13px] font-semibold ${tone}`}>
        {p.change !== null && p.changePct !== null
          ? `${signed(p.change, p.digits)}  ${signed(p.changePct, 2)}%`
          : '—'}
      </div>
      {p.quotedAt ? (
        <div className="text-[11px] text-muted">Last update at {quoteTime(p.quotedAt, p.serverClock)}</div>
      ) : null}
      {p.bid && p.ask ? (
        <div className="flex gap-2 mt-1">
          <span className={`${pill} bg-accent/15 text-accent`} title="Bid">
            <span className="sr-only">Bid </span>
            {formatTradePrice(p.bid, p.digits)}
          </span>
          <span className={`${pill} bg-down/15 text-down`} title="Ask">
            <span className="sr-only">Ask </span>
            {formatTradePrice(p.ask, p.digits)}
          </span>
        </div>
      ) : null}
    </div>
  );
};
