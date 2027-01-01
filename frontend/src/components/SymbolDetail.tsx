import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useChartStore } from '../store/useChartStore';
import type { Candle, EconomicEventItem } from '../types/chart';
import { performance, rangeSince } from '../utils/symbolDetail';
import { changeOf } from '../utils/watchlist';
import { getMarketOpenStatus } from './ChartLegend';
import { DayRange } from './symbol-detail/DayRange';
import { NewsList } from './symbol-detail/NewsList';
import { Performance } from './symbol-detail/Performance';
import { PriceBlock } from './symbol-detail/PriceBlock';
import { ResizableDetails } from './symbol-detail/ResizableDetails';
import { SymbolHeader } from './symbol-detail/SymbolHeader';

const YEAR_MS = 365 * 86_400_000;

/** What the watchlist's selected symbol is doing: price, session, ranges, performance, news. */
export const SymbolDetail: React.FC = () => {
  const symbol = useChartStore((s) => s.symbol);
  const info = useChartStore((s) => s.symbolInfo);
  const tick = useChartStore((s) => s.watchlistTicks[symbol]);
  const liveTick = useChartStore((s) => s.liveTick);
  const wsConnected = useChartStore((s) => s.wsConnected);
  const mode = useChartStore((s) => s.mt5Status?.mode);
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
  const live = liveTick?.symbol === symbol ? liveTick : undefined;
  const quote = tick ?? live;
  const today = daily[daily.length - 1];
  const price = tick?.bid ?? live?.bid ?? today?.close ?? 0;
  const prevClose = daily.length >= 2 ? daily[daily.length - 2].close : 0;
  const pct = tick ? tick.change_pct : prevClose > 0 ? (price / prevClose - 1) * 100 : null;
  const chg = tick ? changeOf(tick) : prevClose > 0 ? price - prevClose : null;
  const market = getMarketOpenStatus(symbol, wsConnected, liveTick, false);
  const ready = price > 0 && daily.length > 0;
  const day = ready ? rangeSince(daily.slice(-1), 0, price) : null;
  const year = ready ? rangeSince(daily, Date.now() - YEAR_MS, price) : null;
  const perf = performance(daily, price);

  return (
    <ResizableDetails label={`${symbol} details`}>
      <SymbolHeader
        symbol={symbol}
        description={own?.description ?? ''}
        category={own?.category ?? ''}
        market={market}
      />
      <PriceBlock
        price={price}
        digits={digits}
        currency={own?.currency_profit ?? ''}
        change={chg}
        changePct={pct}
        bid={quote?.bid}
        ask={quote?.ask}
        quotedAt={quote?.server_time_ms}
        serverClock={mode === 'mt5'}
      />
      {day && year && (
        <DayRange
          day={day}
          year={year}
          price={price}
          digits={digits}
          open={today?.open}
          previousClose={prevClose}
          spreadPoints={quote?.spread_points}
        />
      )}
      <NewsList events={news} />
      <Performance values={perf} />
    </ResizableDetails>
  );
};
