import React from 'react';

const PAIR = /^[A-Z]{6}/;

/** A small mark for a symbol: the two currencies of a pair, bars for a metal, else its letters. */
export const SymbolBadge: React.FC<{ symbol: string; category: string }> = ({ symbol, category }) => {
  const name = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const kind = category.toUpperCase();

  if (kind === 'METALS') {
    return (
      <span aria-hidden className="w-9 h-9 shrink-0 rounded-full bg-warn text-panel flex items-center justify-center">
        <svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor">
          <path d="M8 5h6l2 5H6zM3 12h6l2 5H1zM13 12h6l2 5H11z" />
        </svg>
      </span>
    );
  }
  if ((kind === 'FOREX' || kind === 'CRYPTO') && PAIR.test(name)) {
    const coin = 'absolute w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold ring-2 ring-panel';
    return (
      <span aria-hidden className="relative w-9 h-9 shrink-0">
        <span className={`${coin} right-0 bottom-0 bg-line-strong text-fg`}>{name.slice(3, 5)}</span>
        <span className={`${coin} left-0 top-0 bg-accent text-canvas`}>{name.slice(0, 2)}</span>
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className="w-9 h-9 shrink-0 rounded-full bg-accent/20 text-accent text-[12px] font-bold flex items-center justify-center"
    >
      {name.slice(0, 2)}
    </span>
  );
};
