import type { PlaceOrderPayload } from '../types/chart';

/** How a confirmation dialog was answered: the main button, the second one (`alt`), or Cancel / Esc. */
export type ConfirmAnswer = 'ok' | 'alt' | 'cancel';

/** What a confirmation dialog shows before something risky is sent to the broker. */
export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'buy' | 'sell' | 'neutral';
  /** A second way to say yes, shown between Cancel and the main button */
  alt?: string;
}

/** Plain-words summary of an order, for the confirmation dialog. */
export function describeOrder(p: PlaceOrderPayload): ConfirmRequest {
  const side = p.side === 'BUY' ? 'Buy' : 'Sell';
  const size = p.volume ? `${p.volume} lot` : p.risk_pct ? `risking ${p.risk_pct}%` : '';
  const where = p.order_mode === 'MARKET' ? 'at market' : `pending at ${p.entry_price}`;
  const levels = [p.sl ? `SL ${p.sl}` : '', p.tp ? `TP ${p.tp}` : ''].filter(Boolean).join(' · ');
  return {
    title: `${side} ${p.symbol}`,
    message: [[side, size, p.symbol, where].filter(Boolean).join(' '), levels]
      .filter(Boolean)
      .join('\n'),
    confirmLabel: side,
    tone: p.side === 'BUY' ? 'buy' : 'sell',
  };
}

/** Plain-words summary of moving a position's or pending order's lines. */
export function describeModify(m: {
  ticket: number;
  symbol: string;
  isPending: boolean;
  entry?: number;
  sl: number;
  tp: number;
}): ConfirmRequest {
  const parts = [
    m.isPending && m.entry ? `Entry ${m.entry}` : '',
    `SL ${m.sl > 0 ? m.sl : 'none'}`,
    `TP ${m.tp > 0 ? m.tp : 'none'}`,
  ].filter(Boolean);
  return {
    title: `Modify #${m.ticket}`,
    message: `${m.symbol} #${m.ticket}: ${parts.join(' · ')}`,
    confirmLabel: 'Modify',
    tone: 'neutral',
  };
}
