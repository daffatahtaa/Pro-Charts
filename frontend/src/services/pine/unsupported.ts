// The names of Pine v6 that this engine does not implement, each with the reason. A call or use of one of them
// compiles, warns in the legend ("'<name>' is <reason>; it returns na") and gives na. coverage.test.ts fails for a
// name of v6Names.ts that is neither implemented nor listed here, and for a name that is both.

export const UNSUPPORTED: Record<string, string> = {};

function add(reason: string, names: string): void {
  for (const name of names.split(/\s+/).filter(Boolean)) UNSUPPORTED[name] = reason;
}
const noData = (what: string) => `not available: this build has no ${what} data`;
const chartType = (name: string) => `not available: request.security gets the standard candles of a symbol, not the bars of a ${name} chart`;

add(
  'not available: footprint data needs the volume at every price, which the candles of a MetaTrader 5 chart do not carry',
  `footprint.buy_volume footprint.delta footprint.get_row_by_price footprint.poc footprint.rows footprint.sell_volume
   footprint.total_volume footprint.vah footprint.val request.footprint
   volume_row.buy_volume volume_row.delta volume_row.down_price volume_row.has_buy_imbalance volume_row.has_sell_imbalance
   volume_row.sell_volume volume_row.total_volume volume_row.up_price`,
);

// data sources behind request.*
add(noData('currency conversion rate'), 'request.currency_rate');
add(noData('dividend'), 'request.dividends dividends.future_amount dividends.future_ex_date dividends.future_pay_date');
add(noData('earnings'), 'request.earnings earnings.future_eps earnings.future_period_end_time earnings.future_revenue earnings.future_time');
add(noData('stock split'), 'request.splits');
add(noData('financial statement'), 'request.financial');
add(noData('economic'), 'request.economic');
add(noData('Quandl'), 'request.quandl');
add(noData('seed'), 'request.seed');

add(chartType('Heikin Ashi'), 'ticker.heikinashi');
add(chartType('Kagi'), 'ticker.kagi');
add(chartType('Line Break'), 'ticker.linebreak');
add(chartType('Point and Figure'), 'ticker.pointfigure');
add(chartType('Renko'), 'ticker.renko');

add(
  'not available: MetaTrader 5 symbols carry no company, share or analyst data',
  `syminfo.country syminfo.employees syminfo.industry syminfo.isin syminfo.sector syminfo.shareholders
   syminfo.shares_outstanding_float syminfo.shares_outstanding_total
   syminfo.recommendations_buy syminfo.recommendations_buy_strong syminfo.recommendations_date syminfo.recommendations_hold
   syminfo.recommendations_sell syminfo.recommendations_sell_strong syminfo.recommendations_total
   syminfo.target_price_average syminfo.target_price_date syminfo.target_price_estimates syminfo.target_price_high
   syminfo.target_price_low syminfo.target_price_median`,
);
add('not available: this build has no futures contract information', 'syminfo.current_contract syminfo.expiration_date');
add(
  'not available: a script is calculated on the whole history, not on the part of the chart that is on the screen',
  'chart.left_visible_bar_time chart.right_visible_bar_time',
);
