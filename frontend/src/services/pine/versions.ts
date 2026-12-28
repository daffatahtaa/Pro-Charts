// Language versions: detection, name changes between versions, positional argument order of the
// older versions and the behaviour switches that differ per version.

import { PineSyntaxError } from './lexer';

export type PineVer = 1 | 2 | 3 | 4 | 5 | 6;

const VERSION_LINE = /^[ \t]*\/\/[ \t]*@version[ \t]*=[ \t]*(\S*)/m;

/** a byte order mark in front of the first line belongs to the file, not to the script */
export const stripBom = (src: string): string => (src.charCodeAt(0) === 0xfeff ? src.slice(1) : src);

export const hasVersionLine = (src: string): boolean => VERSION_LINE.test(stripBom(src));

/**
 * `//@version=N` can sit on any line; the first one counts. A script without one is version 1, as in the Pine
 * reference, unless the caller knows better: a script saved by an earlier build was read as version 6.
 */
export function detectVersion(src: string, assumed: PineVer = 1): PineVer {
  const text = stripBom(src);
  const m = VERSION_LINE.exec(text);
  if (!m) return assumed;
  const n = Number(m[1]);
  if (!Number.isInteger(n) || n < 1 || n > 6) {
    const line = text.slice(0, m.index).split('\n').length;
    throw new PineSyntaxError(`Unsupported version '${m[1]}': use //@version=1 to //@version=6`, line, 1);
  }
  return n as PineVer;
}

export interface VersionRules {
  version: PineVer;
  /** v1 and v2: a variable may refer to its own previous value without `:=` */
  selfReference: boolean;
  /** `request.security` reads the forming higher-timeframe bar by default */
  lookaheadDefault: boolean;
  /** integer constant divided by integer constant is truncated */
  intDivTruncate: boolean;
  /** `and` / `or` stop at the left operand */
  shortCircuit: boolean;
  /** the end bound of `for` is read once before the loop */
  forBoundOnce: boolean;
  /** `%` follows the sign of the divisor */
  modFloor: boolean;
  /** negative array index counts from the end */
  negativeIndexWraps: boolean;
  /** `timeframe.period` for daily charts */
  dailyPeriod: string;
  /** transparency of bgcolor and fill when none is given */
  defaultTransp: number;
  /** a call of `rsi(a, b)` with two series gives 100 - 100 / (1 + a / b) */
  rsiRatioForm: boolean;
  /** bool values can be na */
  boolNa: boolean;
  /** v6 colours */
  palette: Record<string, string>;
}

export const COLOR_NAMES = [
  'aqua', 'black', 'blue', 'fuchsia', 'gray', 'green', 'lime', 'maroon', 'navy', 'olive', 'orange', 'purple',
  'red', 'silver', 'teal', 'white', 'yellow',
] as const;

const PALETTE_V5: Record<string, string> = {
  aqua: '#00BCD4', black: '#363A45', blue: '#2962FF', fuchsia: '#E040FB', gray: '#787B86', green: '#4CAF50',
  lime: '#00E676', maroon: '#880E4F', navy: '#311B92', olive: '#808000', orange: '#FF9800', purple: '#9C27B0',
  red: '#FF5252', silver: '#B2B5BE', teal: '#00897B', white: '#FFFFFF', yellow: '#FFEB3B',
};
const PALETTE_V6: Record<string, string> = { ...PALETTE_V5, red: '#F23645', teal: '#089981', yellow: '#FDD835' };

export function versionRules(version: PineVer): VersionRules {
  return {
    version,
    selfReference: version <= 2,
    lookaheadDefault: version <= 2,
    intDivTruncate: version <= 5,
    shortCircuit: version >= 6,
    forBoundOnce: version <= 5,
    modFloor: version >= 6,
    negativeIndexWraps: version >= 6,
    dailyPeriod: version >= 6 ? '1D' : 'D',
    defaultTransp: version <= 4 ? 90 : 0,
    rsiRatioForm: version <= 4,
    boolNa: version <= 5,
    palette: version >= 6 ? PALETTE_V6 : PALETTE_V5,
  };
}

// ------------------------------------------------------------------ renames

const PLOT_STYLES = ['line', 'linebr', 'stepline', 'histogram', 'cross', 'circles', 'area', 'areabr', 'columns'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const INPUT_TYPES = ['integer', 'float', 'bool', 'string', 'symbol', 'resolution', 'session', 'source', 'color', 'time', 'price'];

/** names that existed bare in v1 to v3 */
const RENAME_V3: Record<string, string> = {
  n: 'bar_index',
  interval: 'timeframe.multiplier',
  period: 'timeframe.period',
  isintraday: 'timeframe.isintraday',
  isdaily: 'timeframe.isdaily',
  isweekly: 'timeframe.isweekly',
  ismonthly: 'timeframe.ismonthly',
  isdwm: 'timeframe.isdwm',
  ticker: 'syminfo.ticker',
  tickerid: 'syminfo.tickerid',
  solid: 'hline.style_solid',
  dashed: 'hline.style_dashed',
  dotted: 'hline.style_dotted',
};
for (const c of COLOR_NAMES) RENAME_V3[c] = `color.${c}`;
for (const s of PLOT_STYLES) RENAME_V3[s] = `plot.style_${s}`;
for (const d of DAYS) RENAME_V3[d] = `dayofweek.${d}`;
for (const t of INPUT_TYPES) RENAME_V3[`${t}`] = `input.${t}`;

const TA_FUNCS = 'alma atr barssince bb bbw cci change cmo cog correlation cross crossover crossunder cum dev dmi ema falling highest highestbars hma kc kcw linreg lowest lowestbars macd median mfi mode mom percentile_linear_interpolation percentile_nearest_rank percentrank pivothigh pivotlow range rising rma roc rsi sar sma stdev stoch supertrend swma tr tsi valuewhen variance vwap vwma wma wpr'.split(' ');
const TA_VARS = 'accdist iii nvi obv pvi pvt tr vwap wad wvad'.split(' ');
const MATH_FUNCS = 'abs acos asin atan avg ceil cos exp floor log log10 max min pow random round round_to_mintick sign sin sqrt sum tan todegrees toradians'.split(' ');
const REQUEST_FUNCS = 'security financial quandl dividends earnings splits'.split(' ');
const TICKER_FUNCS = 'heikinashi kagi linebreak pointfigure renko'.split(' ');

/** functions that existed bare in v4 and moved into a namespace in v5 */
const V4_FUNCS: Record<string, string> = { study: 'indicator', tostring: 'str.tostring', tonumber: 'str.tonumber', tickerid: 'ticker.new' };
for (const f of TA_FUNCS) V4_FUNCS[f] = `ta.${f}`;
for (const f of MATH_FUNCS) V4_FUNCS[f] = `math.${f}`;
for (const f of REQUEST_FUNCS) V4_FUNCS[f] = `request.${f}`;
for (const f of TICKER_FUNCS) V4_FUNCS[f] = `ticker.${f}`;
const V4_VARS: Record<string, string> = {};
for (const f of TA_VARS) V4_VARS[f] = `ta.${f}`;

/**
 * Canonical (v6) name for a bare identifier or function name written in an older version, or undefined
 * when the name is the same in every version. Only called for names the script did not declare itself.
 */
const own = (t: Record<string, string>, k: string): string | undefined => (Object.prototype.hasOwnProperty.call(t, k) ? t[k] : undefined);

export function renameBare(name: string, version: PineVer, isCall: boolean): string | undefined {
  if (isCall) {
    if (version <= 3 && name === 'color') return 'color.new';
    return version <= 4 ? own(V4_FUNCS, name) : undefined;
  }
  if (version <= 3) {
    const r = own(RENAME_V3, name);
    if (r) return r;
  }
  return version <= 4 ? own(V4_VARS, name) : undefined;
}

// ----------------------------------------------------------- argument order

/** parameter spelled differently before v5 */
export const PARAM_ALIASES: Record<string, Record<string, string>> = {
  'request.security': { resolution: 'timeframe' },
  'ta.rsi': { x: 'source', y: 'length' },
  'ta.cross': { source1: 'source1', source2: 'source2' },
  nz: { source: 'source', replacement: 'replacement' },
  'str.tostring': { value: 'value', format: 'format' },
  'strategy.entry': { long: 'direction' },
  'strategy.order': { long: 'direction' },
  indicator: { resolution: 'timeframe', resolution_gaps: 'timeframe_gaps' },
  // the reference names the parameters of fill(hline, hline) differently from fill(plot, plot)
  fill: { hline1: 'plot1', hline2: 'plot2' },
};

/** positional order in v3 and v4, where `transp` sat inside the list and `when` came before the comment of a strategy call */
export const LEGACY_ARG_ORDER: Record<string, string[]> = {
  plot: ['series', 'title', 'color', 'linewidth', 'style', 'trackprice', 'transp', 'histbase', 'offset', 'join', 'editable', 'show_last', 'display'],
  plotshape: ['series', 'title', 'style', 'location', 'color', 'transp', 'offset', 'text', 'textcolor', 'editable', 'size', 'show_last', 'display'],
  plotchar: ['series', 'title', 'char', 'location', 'color', 'transp', 'offset', 'text', 'textcolor', 'editable', 'size', 'show_last', 'display'],
  plotarrow: ['series', 'title', 'colorup', 'colordown', 'transp', 'offset', 'minheight', 'maxheight', 'editable', 'show_last', 'display'],
  plotcandle: ['open', 'high', 'low', 'close', 'title', 'color', 'wickcolor', 'editable', 'show_last', 'bordercolor', 'display'],
  plotbar: ['open', 'high', 'low', 'close', 'title', 'color', 'editable', 'show_last', 'display'],
  fill: ['plot1', 'plot2', 'color', 'transp', 'title', 'editable', 'show_last', 'fillgaps'],
  bgcolor: ['color', 'transp', 'offset', 'editable', 'show_last', 'title'],
  barcolor: ['color', 'offset', 'editable', 'show_last', 'title'],
  'request.security': ['symbol', 'timeframe', 'expression', 'gaps', 'lookahead', 'ignore_invalid_symbol'],
  input: ['defval', 'title', 'type', 'minval', 'maxval', 'confirm', 'step', 'options', 'tooltip', 'inline', 'group'],
  indicator: ['title', 'shorttitle', 'overlay', 'format', 'precision', 'scale', 'max_bars_back', 'max_lines_count', 'max_labels_count', 'timeframe', 'timeframe_gaps', 'max_boxes_count'],
  'strategy.entry': ['id', 'direction', 'qty', 'limit', 'stop', 'oca_name', 'oca_type', 'comment', 'when', 'alert_message'],
  'strategy.order': ['id', 'direction', 'qty', 'limit', 'stop', 'oca_name', 'oca_type', 'comment', 'when', 'alert_message'],
  'strategy.close': ['id', 'when', 'comment', 'qty', 'qty_percent', 'alert_message'],
  'strategy.close_all': ['when', 'comment', 'alert_message'],
  'strategy.exit': ['id', 'from_entry', 'qty', 'qty_percent', 'profit', 'limit', 'loss', 'stop', 'trail_price', 'trail_points', 'trail_offset', 'oca_name', 'comment', 'when', 'alert_message'],
};

/** transparency-carrying parameters: `transp` is folded into the colour with color.new */
export const TRANSP_TARGETS: Record<string, string[]> = {
  plot: ['color'],
  plotshape: ['color'],
  plotchar: ['color'],
  plotarrow: ['colorup', 'colordown'],
  fill: ['color'],
  bgcolor: ['color'],
};
