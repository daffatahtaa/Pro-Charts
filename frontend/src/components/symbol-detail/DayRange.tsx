import React, { useState } from 'react';
import { formatTradePrice } from '../../utils/formatPrice';
import { placeIn } from '../../utils/symbolDetail';
import { ChevronDown, ChevronUp } from '../icons';

interface Range {
  low: number;
  high: number;
}

const RangeBar: React.FC<{ label: string; range: Range; price: number; digits: number }> = ({
  label,
  range,
  price,
  digits,
}) => {
  const at = placeIn(price, range.low, range.high);
  return (
    <div>
      <div className="flex justify-between gap-2 text-[12px]">
        <span className="font-mono-num text-fg">{formatTradePrice(range.low, digits)}</span>
        <span className="text-muted truncate">{label}</span>
        <span className="font-mono-num text-fg">{formatTradePrice(range.high, digits)}</span>
      </div>
      <div className="relative h-1.5 rounded-sm bg-line-strong mt-1.5 mb-2.5">
        <i className="absolute inset-y-0 left-0 rounded-sm bg-up" style={{ width: `${at}%` }} />
        <i
          className="absolute top-2 -translate-x-1/2 border-x-[5px] border-x-transparent border-b-[6px] border-b-strong"
          style={{ left: `${at}%` }}
        />
      </div>
    </div>
  );
};

interface Props {
  day: Range;
  year: Range;
  price: number;
  digits: number;
  open?: number;
  previousClose?: number;
  spreadPoints?: number;
}

/** Today's range; the chevron adds the 52-week range and the day's figures. */
export const DayRange: React.FC<Props> = ({ day, year, price, digits, open, previousClose, spreadPoints }) => {
  const [more, setMore] = useState(false);
  const figures: Array<[string, string]> = [
    ['Open', open ? formatTradePrice(open, digits) : '—'],
    ['Previous close', previousClose ? formatTradePrice(previousClose, digits) : '—'],
    ['Spread', spreadPoints === undefined ? '—' : `${spreadPoints} points`],
  ];

  return (
    <div className="rounded-lg border border-line px-2.5 pt-2 pb-1">
      <RangeBar label="Day's range" range={day} price={price} digits={digits} />
      {more && (
        <>
          <RangeBar label="52-week range" range={year} price={price} digits={digits} />
          <dl className="text-[12px]">
            {figures.map(([name, value]) => (
              <div key={name} className="flex justify-between py-0.5">
                <dt className="text-muted">{name}</dt>
                <dd className="font-mono-num text-fg">{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <button
        type="button"
        aria-expanded={more}
        aria-label={more ? 'Show less' : 'Show more'}
        onClick={() => setMore((v) => !v)}
        className="w-full flex justify-center rounded text-muted hover:text-fg hover:bg-line cursor-pointer"
      >
        {more ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>
    </div>
  );
};
