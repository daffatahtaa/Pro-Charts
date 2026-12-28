// The registry of built-in names. Each name of the Pine v6 reference is either implemented here or
// reported as unsupported with a reason; a name that is not Pine at all is a compile error.

import type * as A from './ast';
import { PINE_ARRAY_OBJECT, PINE_MAP_OBJECT, PINE_MATH_OBJECT, PINE_MATRIX_OBJECT, PINE_STR_OBJECT, pineColorB, pineColorFromGradient, pineColorG, pineColorNew, pineColorR, pineColorRgb, pineColorT } from './pineTaLib';
import { ARRAY_MORE, MATRIX_MORE } from './collections';
import { TA, TA_VARS } from './ta';
import { UNSUPPORTED } from './unsupported';
import { V6_CONSTANTS, V6_FUNCTIONS, V6_VARIABLES } from './v6Names';
import { calendarFields, formatTimeframe, isNa, NA, PineError, Rt, timeframeSeconds } from './values';
import type { PlotStyle } from './outputs';
import { registerDrawings } from './drawings';
import { registerStrategy } from './strategy';
import { bucketStart, isTuple, lowerResult } from './requests';
import type { AlertFacts } from './outputs';
import { ANY_CALL, freqOf } from './scriptAlerts';
import { formatTime, pineFormat, valueToString } from './strings';

export interface CallCtx {
  rt: Rt;
  node: A.Call;
  spec: FnSpec;
}
export type Impl = (a: any[], c: CallCtx) => any;

export interface FnSpec {
  name: string;
  /** parameters in call order; positional and named arguments are bound to these */
  params: string[];
  /** collects every positional argument in order (math.max, str.format, array.*) */
  variadic?: boolean;
  /** keeps a state object per call site */
  stateful?: boolean;
  impl?: Impl;
  unsupported?: string;
}

export interface VarSpec {
  name: string;
  /** a series the history operator can index */
  series?: boolean;
  /** called once per use */
  get?: (rt: Rt, st: Record<string, any>) => any;
  stateful?: boolean;
  unsupported?: string;
}

const fns = new Map<string, FnSpec>();
const vars = new Map<string, VarSpec>();
const consts = new Map<string, any>();

const DEFAULT_PLOT_COLOR = '#2962FF';
const truthy = (v: any) => (typeof v === 'number' ? v !== 0 && v === v : Boolean(v));

const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

function paramsOfV6(name: string): string[] {
  const sig = hasOwn(V6_FUNCTIONS, name) ? V6_FUNCTIONS[name] : undefined;
  if (!sig) return [];
  return sig.split('|').map((p) => p.split(':')[0].replace('?', ''));
}

function def(name: string, params: string | string[] | null, impl: Impl, opts: Partial<FnSpec> = {}): void {
  const list = params === null ? paramsOfV6(name) : Array.isArray(params) ? params : params.split(',').filter(Boolean);
  fns.set(name, { name, params: list, impl, ...opts });
}
const defVar = (name: string, get: VarSpec['get'], opts: Partial<VarSpec> = {}) => vars.set(name, { name, get, ...opts });

// ------------------------------------------------------------------ helpers

const num = (v: any, d: number): number => (typeof v === 'number' && v === v ? v : d);
const str = (v: any, d: string): string => (typeof v === 'string' ? v : d);
const displayVisible = (d: any) => d === undefined || isNa(d) || (Number(d) & 1) !== 0;
const colorOrUndef = (v: any): string | undefined => (typeof v === 'string' ? v : undefined);

/** apply a legacy `transp` argument to a colour */
function withTransp(color: any, transp: any, fallback: string | undefined): string | undefined {
  const base = color === undefined ? fallback : colorOrUndef(color);
  if (base === undefined) return undefined;
  if (transp === undefined || isNa(transp)) return base;
  return pineColorNew(base, Number(transp)) ?? undefined;
}

const PLOT_STYLES = new Set(['line', 'linebr', 'stepline', 'stepline_diamond', 'histogram', 'columns', 'circles', 'cross', 'area', 'areabr']);
function plotStyle(v: any): PlotStyle {
  const s = String(v ?? 'line');
  return (PLOT_STYLES.has(s) ? s : 'line') as PlotStyle;
}

// ------------------------------------------------------------------- outputs

const siteOf = (c: CallCtx): number => c.node.res?.site ?? c.node.id;

def('plot', 'series,title,color,linewidth,style,trackprice,histbase,offset,join,editable,show_last,display,format,precision,force_overlay,linestyle,transp', (a, c) => {
  const site = siteOf(c);
  const [series, title, color, linewidth, style, , histbase, offset, , , , display, , , force, , transp] = a;
  const rt = c.rt;
  const fallback = withTransp(undefined, transp, DEFAULT_PLOT_COLOR);
  const p = rt.out.plot(site, () => ({
    title: str(title, `Plot ${site}`),
    style: plotStyle(style),
    linewidth: Math.max(1, num(linewidth, 1)),
    color: withTransp(color, transp, DEFAULT_PLOT_COLOR) ?? DEFAULT_PLOT_COLOR,
    offset: Math.trunc(num(offset, 0)),
    visible: displayVisible(display),
    histbase: num(histbase, 0),
    forceOverlay: Boolean(force),
  }));
  const v = typeof series === 'boolean' ? (series ? 1 : 0) : Number(series);
  p.values[rt.bar] = v;
  p.colors[rt.bar] = color === undefined ? fallback : withTransp(color, transp, undefined);
  if (p.color === DEFAULT_PLOT_COLOR && typeof color === 'string') p.color = color;
  return { __h: 'plot', site };
});

function shapeImpl(kind: 'shape' | 'char'): Impl {
  return (a, c) => {
    const site = siteOf(c);
    const [series, title, styleOrChar, location, color, offset, text, textcolor, , size, , display, , , force, transp] = a;
    const rt = c.rt;
    const s = rt.out.shape(site, () => ({
      kind,
      title: str(title, kind === 'char' ? 'Char' : 'Shape'),
      style: kind === 'char' ? str(styleOrChar, '\u2605') : str(styleOrChar, 'xcross'),
      location: str(location, 'abovebar'),
      size: str(size, 'auto'),
      offset: Math.trunc(num(offset, 0)),
      visible: displayVisible(display),
      forceOverlay: Boolean(force),
      minheight: 0,
      maxheight: 0,
    }));
    const on = truthy(series);
    s.flags[rt.bar] = on ? 1 : 0;
    if (on) {
      s.values[rt.bar] = typeof series === 'number' ? series : 1;
      s.colors[rt.bar] = withTransp(color, transp, DEFAULT_PLOT_COLOR);
      s.texts[rt.bar] = typeof text === 'string' ? text : undefined;
      s.textColors[rt.bar] = colorOrUndef(textcolor);
    }
    return undefined;
  };
}
def('plotshape', 'series,title,style,location,color,offset,text,textcolor,editable,size,show_last,display,format,precision,force_overlay,transp', shapeImpl('shape'));
def('plotchar', 'series,title,char,location,color,offset,text,textcolor,editable,size,show_last,display,format,precision,force_overlay,transp', shapeImpl('char'));

def('plotarrow', 'series,title,colorup,colordown,offset,minheight,maxheight,editable,show_last,display,format,precision,force_overlay,transp', (a, c) => {
  const site = siteOf(c);
  const [series, title, colorup, colordown, offset, minheight, maxheight, , , display, , , force, transp] = a;
  const rt = c.rt;
  const s = rt.out.shape(site, () => ({
    kind: 'arrow' as const,
    title: str(title, 'Arrow'),
    style: 'arrow',
    location: 'absolute',
    size: 'auto',
    offset: Math.trunc(num(offset, 0)),
    visible: displayVisible(display),
    forceOverlay: Boolean(force),
    minheight: num(minheight, 5),
    maxheight: num(maxheight, 100),
  }));
  const v = Number(series);
  if (v === v && v !== 0) {
    s.flags[rt.bar] = 1;
    s.values[rt.bar] = v;
    s.colors[rt.bar] = v > 0 ? withTransp(colorup, transp, '#00FF00') : withTransp(colordown, transp, '#FF0000');
  }
  return undefined;
});

def('plotcandle', 'open,high,low,close,title,color,wickcolor,editable,show_last,bordercolor,display,format,precision,force_overlay', candleImpl('candle'));
def('plotbar', 'open,high,low,close,title,color,editable,show_last,display,format,precision,force_overlay', candleImpl('bar'));
function candleImpl(kind: 'candle' | 'bar'): Impl {
  return (a, c) => {
    const site = siteOf(c);
    const rt = c.rt;
    const title = kind === 'candle' ? a[4] : a[4];
    const o = rt.out.candle(site, kind, str(title, 'Candle'), Boolean(kind === 'candle' ? a[13] : a[11]));
    o.open[rt.bar] = Number(a[0]);
    o.high[rt.bar] = Number(a[1]);
    o.low[rt.bar] = Number(a[2]);
    o.close[rt.bar] = Number(a[3]);
    o.colors[rt.bar] = colorOrUndef(a[5]);
    if (kind === 'candle') {
      o.wickColors[rt.bar] = colorOrUndef(a[6]);
      o.borderColors[rt.bar] = colorOrUndef(a[9]);
    }
    return undefined;
  };
}

def('hline', 'price,title,color,linestyle,linewidth,editable,display', (a, c) => {
  const site = siteOf(c);
  const [price, title, color, linestyle, linewidth, , display] = a;
  const out = c.rt.out;
  if (!out.hlines.has(site)) {
    out.hlines.set(site, {
      site,
      title: str(title, `Level ${site}`),
      price: Number(price),
      color: colorOrUndef(color) ?? '#787B86',
      linestyle: linestyle === 'dashed' || linestyle === 'dotted' ? linestyle : 'solid',
      linewidth: Math.max(1, num(linewidth, 1)),
      visible: displayVisible(display),
    });
  } else if (!(out.hlines.get(site)!.price === out.hlines.get(site)!.price)) {
    out.hlines.get(site)!.price = Number(price);
  }
  return { __h: 'hline', site };
});

const handleKey = (h: any): string => (h && typeof h === 'object' && h.__h ? `${h.__h}:${h.site}` : '');

def('fill', 'plot1,plot2,color,title,editable,show_last,fillgaps,display,transp', (a, c) => {
  const site = siteOf(c);
  const [h1, h2, color, title, , , , , transp] = a;
  const rt = c.rt;
  const key1 = handleKey(h1);
  const key2 = handleKey(h2);
  if (!key1 || !key2) throw new PineError('fill() needs two plot or hline handles (assign plot() or hline() to a variable)', rt.line);
  if (key1.split(':')[0] !== key2.split(':')[0] && (key1.startsWith('hline') || key2.startsWith('hline'))) {
    throw new PineError('fill() cannot mix a plot and an hline', rt.line);
  }
  let f = rt.out.fills.get(site);
  if (!f) {
    f = { site, a: key1, b: key2, title: str(title, 'Fill'), colors: new Array(rt.out.n).fill(undefined), visible: true };
    rt.out.fills.set(site, f);
  }
  const defaultTransp = rt.rules.defaultTransp;
  let col = colorOrUndef(color);
  if (col !== undefined) col = transp !== undefined ? withTransp(col, transp, undefined) : defaultTransp > 0 ? pineColorNew(col, defaultTransp) ?? col : col;
  f.colors[rt.bar] = col;
  return undefined;
});

def('fill.gradient', 'plot1,plot2,top_value,bottom_value,top_color,bottom_color,title,display,fillgaps,editable', (a, c) => {
  const site = siteOf(c);
  const rt = c.rt;
  const key1 = handleKey(a[0]);
  const key2 = handleKey(a[1]);
  if (!key1 || !key2) throw new PineError('fill() needs two plot or hline handles', rt.line);
  let f = rt.out.fills.get(site);
  const n = rt.out.n;
  if (!f) {
    f = {
      site, a: key1, b: key2, title: str(a[6], 'Fill'), colors: new Array(n).fill(undefined), visible: true,
      gradient: { topValue: new Float64Array(n).fill(NaN), bottomValue: new Float64Array(n).fill(NaN), topColor: new Array(n).fill(undefined), bottomColor: new Array(n).fill(undefined) },
    };
    rt.out.fills.set(site, f);
  }
  const g = f.gradient!;
  g.topValue[rt.bar] = Number(a[2]);
  g.bottomValue[rt.bar] = Number(a[3]);
  g.topColor[rt.bar] = colorOrUndef(a[4]);
  g.bottomColor[rt.bar] = colorOrUndef(a[5]);
  f.colors[rt.bar] = colorOrUndef(a[4]);
  return undefined;
});

def('bgcolor', 'color,offset,editable,show_last,title,display,force_overlay,transp', (a, c) => {
  const rt = c.rt;
  const [color, offset, , , , , force, transp] = a;
  const o = rt.out.colorBars(rt.out.bgcolors, siteOf(c), Math.trunc(num(offset, 0)), Boolean(force));
  const base = colorOrUndef(color);
  if (base === undefined) return undefined;
  o.colors[rt.bar] = transp !== undefined ? withTransp(base, transp, undefined) : rt.rules.defaultTransp > 0 ? pineColorNew(base, rt.rules.defaultTransp) ?? base : base;
  return undefined;
});
def('barcolor', 'color,offset,editable,show_last,title,display', (a, c) => {
  const rt = c.rt;
  const o = rt.out.colorBars(rt.out.barcolors, siteOf(c), Math.trunc(num(a[1], 0)), false);
  o.colors[rt.bar] = colorOrUndef(a[0]);
  return undefined;
});

// script declaration calls carry only metadata, which the checker reads
const noop: Impl = () => undefined;
def('indicator', 'title,shorttitle,overlay,format,precision,scale,max_bars_back,timeframe,timeframe_gaps,explicit_plot_zorder,max_lines_count,max_labels_count,max_boxes_count,calc_bars_count,max_polylines_count,dynamic_requests,behind_chart', noop);
def('strategy', 'title,shorttitle,overlay,format,precision,scale,pyramiding,calc_on_order_fills,calc_on_every_tick,max_bars_back,backtest_fill_limits_assumption,default_qty_type,default_qty_value,initial_capital,currency,slippage,commission_type,commission_value,process_orders_on_close,close_entries_rule,margin_long,margin_short,explicit_plot_zorder,max_lines_count,max_labels_count,max_boxes_count,risk_free_rate,use_bar_magnifier,fill_orders_on_standard_ohlc,max_polylines_count,dynamic_requests,behind_chart', noop);
def('library', 'title,overlay,dynamic_requests', noop);
/** facts a message placeholder can name, taken on the bar the alert belongs to */
function alertFacts(rt: Rt, bar: number): AlertFacts {
  const b = rt.bars[bar];
  const sym = rt.ctx.symbol ?? '';
  const colon = sym.indexOf(':');
  return {
    open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume, time: b.time,
    ticker: colon >= 0 ? sym.slice(colon + 1) : sym, exchange: colon >= 0 ? sym.slice(0, colon) : '',
    interval: rt.ctx.timeframe ?? '', timezone: rt.ctx.timezone ?? 'UTC', now: Date.now(), mintick: rt.ctx.point ?? 0.01,
  };
}
// only the last two bars matter to an alert: the forming one, and the one that has just closed
const alertBar = (rt: Rt): boolean => rt.bar >= rt.bars.length - 2;
def('alertcondition', 'condition,title,message', (a, c) => {
  const st = c.rt.stateOf(c.node);
  if (st.title === undefined) {
    st.title = typeof a[1] === 'string' && a[1] !== '' ? a[1] : `Condition ${c.rt.out.alerts.conditions.length + 1}`;
    st.message = typeof a[2] === 'string' ? a[2] : '';
    c.rt.out.declareAlert(st.title, st.message);
  }
  if (a[0] === true && alertBar(c.rt)) {
    const b = c.rt.bars[c.rt.bar];
    c.rt.out.alertEvent({ title: st.title, message: st.message, bar: c.rt.bar, time: b.time, price: b.close }, alertFacts(c.rt, c.rt.bar));
  }
  return undefined;
});
def('alert', 'message,freq', (a, c) => {
  // alert() speaks only on a chart whose last bar is still forming
  if (c.rt.ctx.live && alertBar(c.rt)) {
    const b = c.rt.bars[c.rt.bar];
    c.rt.out.alertEvent({ title: ANY_CALL, message: typeof a[0] === 'string' ? a[0] : valueToString(a[0]), bar: c.rt.bar, time: b.time, price: b.close, freq: freqOf(a[1]) }, alertFacts(c.rt, c.rt.bar));
  }
  return undefined;
});

// --------------------------------------------------------------------- inputs

function inputImpl(type: string): Impl {
  return (a, c) => {
    const res = c.node.res;
    const idx = res?.inputIndex as number | undefined;
    let ov = idx === undefined ? undefined : c.rt.inputOverride(idx);
    // a default that was not known before the run is shown as a neutral value: getting that value back means "unchanged"
    if (ov !== undefined && res && 'inputPlaceholder' in res && ov === res.inputPlaceholder) ov = undefined;
    const dflt = a[0];
    const t = type === 'auto' ? c.node.res?.inputType ?? 'float' : type;
    const v = ov !== undefined ? ov : dflt;
    switch (t) {
      case 'int':
      case 'integer': {
        const n = Number(v);
        return n === n ? Math.trunc(n) : NA;
      }
      case 'float':
      case 'price': {
        const n = Number(v);
        return n === n ? n : NA;
      }
      case 'bool':
        return typeof v === 'string' ? v.toLowerCase() === 'true' : Boolean(v);
      case 'source':
        return typeof ov === 'string' ? seriesByName(c.rt, ov) : dflt;
      case 'color':
        return typeof v === 'string' ? v : NA;
      case 'time': {
        const n = Number(v);
        return n === n ? n : NA;
      }
      default:
        return v === undefined || isNa(v) ? '' : String(v);
    }
  };
}
const NUM_INPUT = 'defval,title,minval,maxval,step,tooltip,inline,group,confirm,display,active,options';
def('input.int', NUM_INPUT, inputImpl('int'));
def('input.float', NUM_INPUT, inputImpl('float'));
def('input.price', 'defval,title,tooltip,inline,group,confirm,display,active', inputImpl('price'));
def('input.bool', 'defval,title,tooltip,inline,group,confirm,display,active', inputImpl('bool'));
def('input.string', 'defval,title,options,tooltip,inline,group,confirm,display,active', inputImpl('string'));
def('input.color', 'defval,title,tooltip,inline,group,confirm,display,active', inputImpl('color'));
def('input.source', 'defval,title,tooltip,inline,group,display,active,confirm', inputImpl('source'));
def('input.timeframe', 'defval,title,options,tooltip,inline,group,confirm,display,active', inputImpl('timeframe'));
def('input.symbol', 'defval,title,tooltip,inline,group,confirm,display,active', inputImpl('symbol'));
def('input.session', 'defval,title,options,tooltip,inline,group,confirm,display,active', inputImpl('session'));
def('input.time', 'defval,title,tooltip,inline,group,confirm,display,active', inputImpl('time'));
def('input.text_area', 'defval,title,tooltip,group,confirm,display,active', inputImpl('string'));
def('input.enum', 'defval,title,options,tooltip,inline,group,confirm,display,active', (a) => a[0]);
def('input', 'defval,title,type,minval,maxval,confirm,step,options,tooltip,inline,group', (a, c) => {
  const t = typeof a[2] === 'string' ? a[2] : c.node.res?.inputType;
  return inputImpl(t ?? 'float')(a, c);
});

// ------------------------------------------------------------ series and time

function seriesByName(rt: Rt, name: string): number {
  const b = rt.bars[rt.bar];
  switch (name) {
    case 'open': return b.open;
    case 'high': return b.high;
    case 'low': return b.low;
    case 'volume': return b.volume;
    case 'hl2': return (b.high + b.low) / 2;
    case 'hlc3': return (b.high + b.low + b.close) / 3;
    case 'ohlc4': return (b.open + b.high + b.low + b.close) / 4;
    case 'hlcc4': return (b.high + b.low + 2 * b.close) / 4;
    case 'time': return b.time;
    case 'bar_index': return rt.bar;
    default: return b.close;
  }
}

/** value of a built-in series `n` bars ago */
export function seriesAt(rt: Rt, name: string, bar: number): number {
  if (bar < 0 || bar >= rt.bars.length) return NA;
  const b = rt.bars[bar];
  switch (name) {
    case 'open': return b.open;
    case 'high': return b.high;
    case 'low': return b.low;
    case 'close': return b.close;
    case 'volume': return b.volume;
    case 'hl2': return (b.high + b.low) / 2;
    case 'hlc3': return (b.high + b.low + b.close) / 3;
    case 'ohlc4': return (b.open + b.high + b.low + b.close) / 4;
    case 'hlcc4': return (b.high + b.low + 2 * b.close) / 4;
    case 'time': return b.time;
    case 'time_close': return barCloseTime(rt, bar);
    case 'bar_index': return bar;
    default: return NA;
  }
}
export const SERIES_NAMES = new Set(['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'time', 'time_close', 'bar_index']);

function chartSeconds(rt: Rt): number {
  const s = timeframeSeconds(rt.ctx.timeframe);
  if (s === s && s > 0) return s;
  const bars = rt.bars;
  return bars.length > 1 ? Math.max(1, Math.round((bars[1].time - bars[0].time) / 1000)) : 60;
}
function barCloseTime(rt: Rt, bar: number): number {
  const next = rt.bars[bar + 1];
  return next ? next.time : rt.bars[bar].time + chartSeconds(rt) * 1000;
}

for (const n of ['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'time', 'time_close', 'bar_index']) {
  defVar(n, (rt) => seriesAt(rt, n, rt.bar), { series: true });
}
defVar('time_tradingday', (rt) => {
  const d = calendarFields(rt.bars[rt.bar].time, rt.ctx.timezone || 'UTC');
  return Date.UTC(d.year, d.month - 1, d.dayofmonth);
});
defVar('timenow', () => Date.now());
defVar('last_bar_index', (rt) => rt.bars.length - 1);
defVar('last_bar_time', (rt) => rt.bars[rt.bars.length - 1].time);
defVar('ask', (rt) => rt.bars[rt.bar].close);
defVar('bid', (rt) => rt.bars[rt.bar].close);

const CAL_FIELDS = ['year', 'month', 'dayofmonth', 'dayofweek', 'hour', 'minute', 'second', 'weekofyear'] as const;
for (const f of CAL_FIELDS) {
  defVar(f, (rt) => calendarFields(rt.bars[rt.bar].time, rt.ctx.timezone || 'UTC')[f]);
  def(f, 'time,timezone', (a, c) => (isNa(a[0]) ? NA : calendarFields(Number(a[0]), (a[1] as string) || c.rt.ctx.timezone || 'UTC')[f]));
}

def('timestamp', null, (a) => {
  if (a.length === 1 && typeof a[0] === 'string') {
    const t = Date.parse(a[0]);
    return Number.isNaN(t) ? NA : t;
  }
  const nums = (typeof a[0] === 'string' ? a.slice(1) : a).map((x) => (isNa(x) ? 0 : Number(x)));
  const [y = 1970, mo = 1, d = 1, h = 0, mi = 0, s = 0] = nums;
  return Date.UTC(y, mo - 1, d, h, mi, s);
}, { variadic: true });

// barstate.* and timeframe.* variables
const bs = (name: string, get: VarSpec['get']) => defVar(`barstate.${name}`, get);
bs('isfirst', (rt) => rt.bar === 0);
bs('islast', (rt) => rt.bar === rt.bars.length - 1);
bs('ishistory', (rt) => !(rt.ctx.live && rt.bar === rt.bars.length - 1));
bs('isrealtime', (rt) => Boolean(rt.ctx.live) && rt.bar === rt.bars.length - 1);
bs('isnew', (rt) => !(rt.ctx.live && rt.bar === rt.bars.length - 1 && rt.tickNo > 0));
bs('isconfirmed', (rt) => !(rt.ctx.live && rt.bar === rt.bars.length - 1));
bs('islastconfirmedhistory', (rt) => (rt.ctx.live ? rt.bar === rt.bars.length - 2 : rt.bar === rt.bars.length - 1));

const tfPeriod = (rt: Rt) => {
  const tf = rt.ctx.timeframe || '60';
  return tf === 'D' || tf === '1D' ? rt.rules.dailyPeriod : tf;
};
defVar('timeframe.period', tfPeriod);
defVar('timeframe.main_period', tfPeriod);
const tfParts = (rt: Rt) => {
  const m = /^(\d*)([SDWM]?)$/i.exec(rt.ctx.timeframe || '60');
  return { n: m && m[1] ? Number(m[1]) : 1, u: (m?.[2] || '').toUpperCase() };
};
defVar('timeframe.multiplier', (rt) => tfParts(rt).n);
defVar('timeframe.isintraday', (rt) => ['', 'S'].includes(tfParts(rt).u));
defVar('timeframe.isminutes', (rt) => tfParts(rt).u === '');
defVar('timeframe.isseconds', (rt) => tfParts(rt).u === 'S');
defVar('timeframe.isticks', () => false);
defVar('timeframe.isdaily', (rt) => tfParts(rt).u === 'D');
defVar('timeframe.isweekly', (rt) => tfParts(rt).u === 'W');
defVar('timeframe.ismonthly', (rt) => tfParts(rt).u === 'M');
defVar('timeframe.isdwm', (rt) => ['D', 'W', 'M'].includes(tfParts(rt).u));

def('timeframe.in_seconds', 'timeframe', (a, c) => timeframeSeconds(typeof a[0] === 'string' && a[0] ? a[0] : c.rt.ctx.timeframe || '60'));
def('timeframe.from_seconds', 'seconds', (a) => formatTimeframe(Number(a[0])));
def('timeframe.change', 'timeframe', (a, c) => {
  const st = c.rt.stateOf(c.node);
  const sec = timeframeSeconds(typeof a[0] === 'string' && a[0] ? a[0] : c.rt.ctx.timeframe || '60') * 1000;
  const t = c.rt.bars[c.rt.bar].time;
  const bucket = sec >= 2592000000 ? Math.floor(Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), 1) / 86400000) : bucketStart(t, sec / 1000);
  const changed = st.b === undefined ? true : bucket !== st.b;
  st.b = bucket;
  return changed;
});
/** open and close time of the bar of timeframe `tf` that holds the current bar; na outside `session` */
function timeframeBar(rt: Rt, tf: any, session: any): { open: number; close: number } | undefined {
  const t = rt.bars[rt.bar].time;
  const frame = typeof tf === 'string' && tf ? tf : rt.ctx.timeframe || '60';
  const sec = timeframeSeconds(frame) * 1000;
  let open = t;
  let close = t + chartSeconds(rt) * 1000;
  if (sec > chartSeconds(rt) * 1000) {
    if (sec >= 2592000000) {
      const d = new Date(t);
      open = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
      close = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    } else {
      // days from midnight, weeks from Monday: the same buckets request.security() builds
      open = bucketStart(t, sec / 1000);
      close = open + sec;
    }
  }
  if (typeof session === 'string' && session && !inSession(t, session, rt.ctx.timezone || 'UTC', rt.version <= 4)) return undefined;
  return { open, close };
}
def('time', 'timeframe,session,bars_back,timeframe_bars_back', (a, c) => timeframeBar(c.rt, a[0], a[1])?.open ?? NA);
def('time_close', 'timeframe,session,bars_back,timeframe_bars_back', (a, c) => timeframeBar(c.rt, a[0], a[1])?.close ?? NA);

/** `weekdaysOnly`: v4 and older trade Monday to Friday when the session names no days */
function inSession(t: number, spec: string, tz: string, weekdaysOnly: boolean): boolean {
  const [range, daysPart] = spec.split(':');
  const m = /^(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(range);
  if (!m) return true;
  const f = calendarFields(t, tz);
  if (daysPart) {
    const days = daysPart.split('').map(Number);
    if (days.length && !days.includes(f.dayofweek)) return false;
  } else if (weekdaysOnly && (f.dayofweek === 1 || f.dayofweek === 7)) return false;
  const mins = f.hour * 60 + f.minute;
  const from = Number(m[1]) * 60 + Number(m[2]);
  const to = Number(m[3]) * 60 + Number(m[4]);
  return from <= to ? mins >= from && mins < to : mins >= from || mins < to;
}

// syminfo.*
function sym(rt: Rt) {
  const raw = rt.ctx.symbol || 'CHART';
  const root = raw.replace(/(?:[._-][A-Za-z0-9]+|[a-z]+)$/, '') || raw;
  const cat = (rt.ctx.category || 'forex').toLowerCase();
  const type = cat.includes('crypto') ? 'crypto' : /index|indices/.test(cat) ? 'index' : /stock|equit/.test(cat) ? 'stock' : /metal|commod|cfd|oil/.test(cat) ? 'cfd' : 'forex';
  let base = root;
  let quote = 'USD';
  if (/^[A-Z]{6}$/.test(root)) { base = root.slice(0, 3); quote = root.slice(3); }
  else if (root.endsWith('USDT')) { base = root.slice(0, -4) || root; quote = 'USDT'; }
  else if (root.endsWith('USD')) { base = root.slice(0, -3) || root; }
  const prefix = type === 'crypto' ? 'CRYPTO' : type === 'index' ? 'INDEX' : 'FX';
  const digits = rt.ctx.digits ?? 4;
  const mintick = rt.ctx.point && rt.ctx.point > 0 ? rt.ctx.point : Math.pow(10, -digits);
  return { raw, root, type, base, quote, prefix, mintick, digits };
}
// with a symbol they split a ticker id such as "FX:EURUSD"
const afterColon = (v: any) => String(v).slice(String(v).lastIndexOf(':') + 1);
const beforeColon = (v: any) => (String(v).includes(':') ? String(v).slice(0, String(v).indexOf(':')) : '');
def('syminfo.ticker', ['symbol'], (a) => afterColon(a[0]));
def('syminfo.prefix', ['symbol'], (a) => beforeColon(a[0]));
defVar('syminfo.ticker', (rt) => sym(rt).raw);
defVar('syminfo.tickerid', (rt) => `${sym(rt).prefix}:${sym(rt).raw}`);
defVar('syminfo.prefix', (rt) => sym(rt).prefix);
defVar('syminfo.root', (rt) => sym(rt).root);
defVar('syminfo.description', (rt) => rt.ctx.description || sym(rt).raw);
defVar('syminfo.currency', (rt) => sym(rt).quote);
defVar('syminfo.basecurrency', (rt) => sym(rt).base);
defVar('syminfo.type', (rt) => sym(rt).type);
defVar('syminfo.mintick', (rt) => sym(rt).mintick);
defVar('syminfo.pointvalue', () => 1);
defVar('syminfo.minmove', () => 1);
defVar('syminfo.pricescale', (rt) => Math.round(1 / sym(rt).mintick));
defVar('syminfo.session', () => 'regular');
defVar('syminfo.timezone', (rt) => rt.ctx.timezone || 'Etc/UTC');
defVar('syminfo.volumetype', () => 'tick');
defVar('syminfo.mincontract', () => 1);
defVar('syminfo.main_tickerid', (rt) => `${sym(rt).prefix}:${sym(rt).raw}`);
defVar('chart.is_standard', () => true);
for (const n of ['heikinashi', 'kagi', 'linebreak', 'pnf', 'range', 'renko']) defVar(`chart.is_${n}`, () => false);
defVar('chart.bg_color', () => '#131722');
defVar('chart.fg_color', () => '#B2B5BE');
defVar('session.ismarket', () => true);
defVar('session.ispremarket', () => false);
defVar('session.ispostmarket', () => false);
defVar('session.isfirstbar', (rt) => rt.bar === 0 || calendarFields(rt.bars[rt.bar].time, rt.ctx.timezone || 'UTC').dayofmonth !== calendarFields(rt.bars[rt.bar - 1].time, rt.ctx.timezone || 'UTC').dayofmonth);
defVar('session.isfirstbar_regular', (rt) => rt.bar === 0 || calendarFields(rt.bars[rt.bar].time, rt.ctx.timezone || 'UTC').dayofmonth !== calendarFields(rt.bars[rt.bar - 1].time, rt.ctx.timezone || 'UTC').dayofmonth);
defVar('session.islastbar', (rt) => rt.bar === rt.bars.length - 1 || calendarFields(rt.bars[rt.bar].time, rt.ctx.timezone || 'UTC').dayofmonth !== calendarFields(rt.bars[rt.bar + 1].time, rt.ctx.timezone || 'UTC').dayofmonth);
defVar('session.islastbar_regular', (rt) => rt.bar === rt.bars.length - 1 || calendarFields(rt.bars[rt.bar].time, rt.ctx.timezone || 'UTC').dayofmonth !== calendarFields(rt.bars[rt.bar + 1].time, rt.ctx.timezone || 'UTC').dayofmonth);

// ta.* functions and variables
for (const [name, fn] of Object.entries(TA)) {
  const params = ((): string[] => {
    switch (name) {
      case 'ta.highest': case 'ta.lowest': case 'ta.highestbars': case 'ta.lowestbars': return ['source', 'length'];
      case 'ta.pivothigh': case 'ta.pivotlow': return ['source', 'leftbars', 'rightbars'];
      case 'ta.change': return ['source', 'length'];
      case 'ta.kc': case 'ta.kcw': return ['series', 'length', 'mult', 'useTrueRange'];
      case 'ta.cmo': case 'ta.mfi': return ['series', 'length'];
      case 'ta.correlation': return ['source1', 'source2', 'length'];
      case 'ta.rsi': return ['source', 'length', '__ratio'];
      case 'ta.stdev': case 'ta.variance': return ['source', 'length', 'biased'];
      case 'ta.alma': return ['series', 'length', 'offset', 'sigma', 'floor'];
      case 'ta.linreg': return ['source', 'length', 'offset'];
      case 'ta.cross': case 'ta.crossover': case 'ta.crossunder': return ['source1', 'source2'];
      case 'ta.valuewhen': return ['condition', 'source', 'occurrence'];
      case 'ta.barssince': return ['condition'];
      case 'ta.macd': return ['source', 'fastlen', 'slowlen', 'siglen'];
      case 'ta.supertrend': return ['factor', 'atrPeriod'];
      case 'ta.dmi': return ['diLength', 'adxSmoothing'];
      case 'ta.tr': return ['handle_na'];
      case 'ta.atr': return ['length'];
      case 'ta.wpr': return ['length'];
      case 'ta.vwap': return ['source', 'anchor', 'stdev_mult'];
      case 'ta.max': case 'ta.min': return ['source'];
      case 'ta.pivot_point_levels': return ['type', 'anchor', 'developing'];
      case 'ta.bb': case 'ta.bbw': return ['series', 'length', 'mult'];
      case 'ta.stoch': return ['source', 'high', 'low', 'length'];
      case 'ta.tsi': return ['source', 'short_length', 'long_length'];
      case 'ta.percentile_nearest_rank': case 'ta.percentile_linear_interpolation': return ['source', 'length', 'percentage'];
      case 'ta.sar': return ['start', 'inc', 'max'];
      default: return ['source', 'length'];
    }
  })();
  def(name, params, (a, c) => {
    if (name === 'ta.rsi') a[2] = c.node.res?.rsiAuto === true && c.rt.rsiRatio(c.node, a[1]);
    return fn(c.rt.stateOf(c.node), a, c.rt);
  }, { stateful: true });
}
for (const [name, fn] of Object.entries(TA_VARS)) {
  defVar(name, (rt, st) => fn(st, rt), { stateful: true, series: false });
}
def('ta.tr', ['handle_na'], (a, c) => TA['ta.tr'](c.rt.stateOf(c.node), a, c.rt), { stateful: true });
vars.get('ta.tr')!.stateful = true;

// ----------------------------------------------------------------- core math

def('na', 'x', (a) => isNa(a[0]));
def('nz', 'source,replacement', (a) => (isNa(a[0]) ? (a[1] === undefined ? 0 : a[1]) : a[0]));
def('fixnan', 'source', (a, c) => {
  const st = c.rt.stateOf(c.node);
  if (!isNa(a[0])) st.last = a[0];
  return st.last === undefined ? NA : st.last;
}, { stateful: true });
// ticker ids are plain "PREFIX:SYMBOL" texts. The data has no session or adjustment variants, so the modifiers change nothing
def('ticker.new', ['prefix', 'ticker', 'session', 'adjustment', 'backadjustment', 'settlement_as_close'], (a) => (a[1] === undefined || a[1] === '' ? String(a[0]) : `${a[0]}:${a[1]}`));
def('ticker.standard', ['symbol'], (a, c) => (a[0] === undefined ? `${sym(c.rt).prefix}:${sym(c.rt).raw}` : String(a[0])));
def('ticker.inherit', ['from_tickerid', 'symbol'], (a) => String(a[1] ?? a[0]));
def('ticker.modify', ['tickerid', 'session', 'adjustment', 'backadjustment', 'settlement_as_close'], (a, c) => (a[0] === undefined ? `${sym(c.rt).prefix}:${sym(c.rt).raw}` : String(a[0])));
def('max_bars_back', ['var', 'num'], () => undefined); // the whole history is always kept
// a value of a drawing type can be cast from na: label(na)
for (const t of ['box', 'label', 'line', 'linefill', 'table']) def(t, ['x'], (a) => a[0]);
defVar('display.pine_screener', () => DISPLAY.pine_screener);
def('int', 'x', (a) => (isNa(a[0]) ? NA : Math.trunc(Number(a[0]))));
def('float', 'x', (a) => (isNa(a[0]) ? NA : Number(a[0])));
def('bool', 'x', (a) => truthy(a[0]));
def('string', 'x', (a) => PINE_STR_OBJECT.tostring(a[0]));
def('color', 'x', (a) => (isNa(a[0]) ? NA : String(a[0])));
def('iff', 'condition,then_value,else_value', (a) => (truthy(a[0]) ? a[1] : a[2]));

const MATH_FNS: Record<string, (...x: number[]) => any> = {
  abs: Math.abs, acos: Math.acos, asin: Math.asin, atan: Math.atan, ceil: Math.ceil, cos: Math.cos, exp: Math.exp, floor: Math.floor,
  log: Math.log, log10: Math.log10, sign: Math.sign, sin: Math.sin, sqrt: Math.sqrt, tan: Math.tan,
  todegrees: PINE_MATH_OBJECT.todegrees, toradians: PINE_MATH_OBJECT.toradians,
};
for (const [k, f] of Object.entries(MATH_FNS)) def(`math.${k}`, paramsOfV6(`math.${k}`), (a) => (isNa(a[0]) ? NA : f(Number(a[0]))));
def('math.pow', ['base', 'exponent'], (a) => Math.pow(a[0], a[1]));
def('math.round', ['number', 'precision'], (a) => PINE_MATH_OBJECT.round(a[0], a[1]));
def('math.max', null, (a) => (a.some(isNa) ? NA : Math.max(...a.map(Number))), { variadic: true });
def('math.min', null, (a) => (a.some(isNa) ? NA : Math.min(...a.map(Number))), { variadic: true });
def('math.avg', null, (a) => (a.some(isNa) ? NA : a.reduce((s, x) => s + Number(x), 0) / a.length), { variadic: true });
def('math.sum', ['source', 'length'], (a, c) => {
  const st = c.rt.stateOf(c.node);
  const b: number[] = (st.b ??= []);
  b.push(a[0]);
  const len = Math.trunc(a[1]);
  if (b.length < len) return NA;
  let s = 0;
  for (let i = b.length - len; i < b.length; i++) {
    if (isNa(b[i])) return NA;
    s += b[i];
  }
  return s;
}, { stateful: true });
def('math.random', ['min', 'max', 'seed'], (a) => {
  const lo = a[0] === undefined ? 0 : Number(a[0]);
  const hi = a[1] === undefined ? 1 : Number(a[1]);
  return lo + Math.random() * (hi - lo);
});
def('math.round_to_mintick', ['number'], (a, c) => {
  const mt = (vars.get('syminfo.mintick')!.get as any)(c.rt);
  return Math.round(Number(a[0]) / mt) * mt;
});

// ------------------------------------------------------------ strings, colours

for (const k of Object.keys(PINE_STR_OBJECT)) {
  def(`str.${k}`, null, (a) => (PINE_STR_OBJECT as any)[k](...a), { variadic: true });
}
const mintickOf = (rt: Rt): number => (vars.get('syminfo.mintick')!.get as any)(rt) as number;
const zoneOf = (rt: Rt): string => rt.ctx.timezone || 'UTC';
def('str.tostring', ['value', 'format'], (a, c) => valueToString(a[0], typeof a[1] === 'string' ? a[1] : undefined, mintickOf(c.rt)));
def('str.format', ['formatString'], (a, c) => pineFormat(a[0], a.slice(1), mintickOf(c.rt), zoneOf(c.rt)), { variadic: true });
def('str.format_time', ['time', 'format', 'timezone'], (a, c) => formatTime(a[0], typeof a[1] === 'string' ? a[1] : undefined, typeof a[2] === 'string' ? a[2] : zoneOf(c.rt)));
def('str.tonumber', ['string'], (a) => PINE_STR_OBJECT.tonumber(a[0]));
def('str.length', ['string'], (a) => String(a[0] ?? '').length);
const MAX_STRING = 40960; // characters, as in the reference
def('str.repeat', ['source', 'repeat', 'separator'], (a, c) => {
  const unit = String(a[0]);
  const separator = a[2] === undefined ? '' : String(a[2]);
  const times = Math.max(0, Math.trunc(Number(a[1])) || 0);
  const length = times * unit.length + Math.max(0, times - 1) * separator.length;
  if (length > MAX_STRING) throw new PineError(`A string can have at most ${MAX_STRING} characters, and this one would have ${length}`, c.rt.line);
  return length === 0 ? '' : Array(times).fill(unit).join(separator);
});
def('str.trim', ['source'], (a) => String(a[0] ?? '').trim());
def('str.pos', ['source', 'str'], (a) => String(a[0] ?? '').indexOf(String(a[1])));
def('str.match', ['source', 'regex'], (a, c) => {
  try {
    const pattern = new RegExp(String(a[1]));
    // a pattern can take longer than any deadline to give up (nested repeats), and nothing interrupts it: the editor only reads it
    if (c.rt.checking) return '';
    const m = pattern.exec(String(a[0]));
    return m ? m[0] : '';
  } catch {
    return '';
  }
});

def('color.new', ['color', 'transp'], (a) => pineColorNew(a[0], Number(a[1] ?? 0)) ?? NA);
def('color.rgb', ['red', 'green', 'blue', 'transp'], (a) => pineColorRgb(a[0], a[1], a[2], Number(a[3] ?? 0)));
def('color.from_gradient', ['value', 'bottom_value', 'top_value', 'bottom_color', 'top_color'], (a) => pineColorFromGradient(a[0], a[1], a[2], a[3], a[4]) ?? NA);
def('color.t', ['color'], (a) => pineColorT(a[0]));
def('color.r', ['color'], (a) => pineColorR(a[0]));
def('color.g', ['color'], (a) => pineColorG(a[0]));
def('color.b', ['color'], (a) => pineColorB(a[0]));

// ------------------------------------------------------------ collections

/** an array or a matrix holds at most this many elements, as in the reference */
const MAX_ELEMENTS = 100000;
const elementsOf = (x: any): number => (Array.isArray(x) ? x.length : x?.__rows ? x.__rows.length * (x.__rows[0]?.length ?? 0) : 0);
function capElements(c: CallCtx, n: number): void {
  if (n > MAX_ELEMENTS) throw new PineError(`A collection can have at most ${MAX_ELEMENTS} elements, and this one would have ${n}`, c.rt.line);
}

function collection(ns: string, obj: Record<string, any>, create: (c: CallCtx, a: any[], k: string) => any | undefined) {
  for (const k of Object.keys(obj)) {
    if (typeof obj[k] !== 'function') continue;
    const name = `${ns}.${k}`;
    if (fns.has(name)) continue;
    def(name, null, (a, c) => {
      const made = create(c, a, k);
      if (made !== undefined) return made;
      const out = obj[k](...a);
      // a call that makes a collection grow (push, insert, concat, add_row, ...) is looked at after it, the size is only known then
      if (ns === 'array' || ns === 'matrix') capElements(c, Math.max(elementsOf(out), elementsOf(a[0])));
      return out;
    }, { variadic: true });
  }
}
Object.assign(PINE_ARRAY_OBJECT, ARRAY_MORE);
Object.assign(PINE_MATRIX_OBJECT, MATRIX_MORE);
collection('array', PINE_ARRAY_OBJECT, () => undefined);
collection('map', PINE_MAP_OBJECT, () => undefined);
// the size of a new matrix is looked at before it is made
collection('matrix', PINE_MATRIX_OBJECT, (c, a, k) => {
  if (k === 'new' || k.startsWith('new_')) capElements(c, Math.max(0, Math.trunc(Number(a[0]) || 0)) * Math.max(0, Math.trunc(Number(a[1]) || 0)));
  return undefined;
});
function naFill(c: CallCtx, a: any[], fill: any): any[] {
  const size = Math.max(0, Math.trunc(Number(a[0]) || 0));
  capElements(c, size);
  const arr = new Array(size).fill(a[1] === undefined ? fill : a[1]);
  (arr as any).__isPineArray = true;
  return arr;
}
def('array.new', ['size', 'initial_value'], (a, c) => naFill(c, a, c.node.typeArgs?.[0] === 'bool' ? false : NA));
for (const [t, d] of [['float', NA], ['int', NA], ['bool', false], ['string', NA], ['color', NA], ['label', NA], ['line', NA], ['box', NA], ['table', NA], ['linefill', NA]] as const) {
  def(`array.new_${t}`, ['size', 'initial_value'], (a, c) => naFill(c, a, d));
}
// Out-of-range access is a runtime error, as in Pine; a negative index counts from the end only in v6.
function arrIndex(c: CallCtx, arr: any, idx: any, name: string, allowEnd = false): number {
  if (!Array.isArray(arr)) throw new PineError(`Cannot call ${name}() on an na array`, c.rt.line);
  let i = Math.trunc(Number(idx));
  if (i < 0 && c.rt.rules.negativeIndexWraps) i += arr.length;
  if (!(i >= 0 && i <= (allowEnd ? arr.length : arr.length - 1))) throw new PineError(`Index ${Number(idx)} is out of bounds, array size is ${arr.length}`, c.rt.line);
  return i;
}
const nonEmpty = (c: CallCtx, arr: any, name: string): any[] => {
  if (!Array.isArray(arr)) throw new PineError(`Cannot call ${name}() on an na array`, c.rt.line);
  if (arr.length === 0) throw new PineError(`Cannot call ${name}() on an empty array`, c.rt.line);
  return arr;
};
def('array.get', ['id', 'index'], (a, c) => a[0][arrIndex(c, a[0], a[1], 'array.get')]);
def('array.set', ['id', 'index', 'value'], (a, c) => {
  a[0][arrIndex(c, a[0], a[1], 'array.set')] = a[2];
  return undefined;
});
def('array.remove', ['id', 'index'], (a, c) => a[0].splice(arrIndex(c, a[0], a[1], 'array.remove'), 1)[0]);
def('array.insert', ['id', 'index', 'value'], (a, c) => {
  a[0].splice(arrIndex(c, a[0], a[1], 'array.insert', true), 0, a[2]);
  return undefined;
});
def('array.pop', ['id'], (a, c) => nonEmpty(c, a[0], 'array.pop').pop());
def('array.shift', ['id'], (a, c) => nonEmpty(c, a[0], 'array.shift').shift());
def('array.first', ['id'], (a, c) => nonEmpty(c, a[0], 'array.first')[0]);
def('array.last', ['id'], (a, c) => {
  const arr = nonEmpty(c, a[0], 'array.last');
  return arr[arr.length - 1];
});
def('array.from', null, (a) => {
  const arr = [...a];
  (arr as any).__isPineArray = true;
  return arr;
}, { variadic: true });

/** call `recv.name(args)` on a built-in collection, string or drawing object; undefined when the receiver has no such method */
export function methodOf(recv: any): { ns: string; obj: Record<string, any> } | undefined {
  if (Array.isArray(recv)) return { ns: 'array', obj: PINE_ARRAY_OBJECT };
  if (recv && typeof recv === 'object') {
    if (recv.__isPineMap) return { ns: 'map', obj: PINE_MAP_OBJECT };
    if (recv.__isPineMatrix) return { ns: 'matrix', obj: PINE_MATRIX_OBJECT };
    if (typeof recv.__kind === 'string') return { ns: recv.__kind, obj: {} };
  }
  if (typeof recv === 'string') return { ns: 'str', obj: PINE_STR_OBJECT as any };
  return undefined;
}

// ------------------------------------------------------------ drawing objects

registerDrawings(def, defVar);
registerStrategy(def, defVar, { mintick: (rt) => mintickOf(rt), currency: (rt) => sym(rt).quote });

// ---------------------------------------------------------------- request.*

/** request.security and request.security_lower_tf: the expression is calculated on the other bars (see Runner.request) */
function requestCall(lower: boolean) {
  return (a: any[], c: CallCtx) => {
    if (c.rt.collecting) {
      c.rt.collect(c.node.id, a[2]);
      return lower ? lowerResult([a[2]], isTuple(a[2]) ? a[2].length : 0) : a[2];
    }
    return c.rt.request({ site: c.node.id, symbol: a[0], timeframe: a[1], value: a[2], gaps: lower ? undefined : a[3], lookahead: lower ? undefined : a[4], lower });
  };
}
def('request.security', ['symbol', 'timeframe', 'expression', 'gaps', 'lookahead', 'ignore_invalid_symbol', 'currency', 'calc_bars_count'], requestCall(false));
fns.set('security', fns.get('request.security')!);
def('request.security_lower_tf', ['symbol', 'timeframe', 'expression', 'ignore_invalid_symbol', 'currency', 'ignore_invalid_timeframe', 'calc_bars_count'], requestCall(true));

// ----------------------------------------------------------------- runtime.*

def('runtime.error', ['message'], (a, c) => {
  throw new PineError(String(a[0]), c.rt.line);
});
for (const k of ['info', 'warning', 'error']) def(`log.${k}`, null, noop, { variadic: true });

// ----------------------------------------------------------------- constants

const DISPLAY: Record<string, number> = { none: 0, pane: 1, data_window: 2, price_scale: 4, status_line: 8, all: 15, pine_screener: 16 };
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MATH_CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E, phi: 1.618033988749895, rphi: 0.6180339887498949 };

/** value of a constant; palette depends on the language version */
export function constantValue(name: string, palette: Record<string, string>): any {
  if (consts.has(name)) return consts.get(name);
  const dot = name.indexOf('.');
  const ns = name.slice(0, dot);
  const member = name.slice(dot + 1);
  switch (ns) {
    case 'color': return palette[member];
    case 'display': return DISPLAY[member];
    case 'dayofweek': return DAYS.indexOf(member) + 1;
    case 'math': return MATH_CONSTS[member];
    case 'barmerge': return member === 'gaps_on' || member === 'lookahead_on';
    case 'strategy': return member.slice(member.lastIndexOf('.') + 1);
    case 'plot': case 'hline': case 'line': case 'label': return member.replace(/^style_/, '');
    default: return member;
  }
}
// v4 spelled the type of an input as a constant
for (const t of ['integer', 'float', 'bool', 'string', 'symbol', 'resolution', 'session', 'source', 'color', 'time', 'price']) consts.set(`input.${t}`, t);
consts.set('na', NA);

// ------------------------------------------------------------------ lookup

const V6_CONST_SET = new Set(V6_CONSTANTS);
const V6_VAR_SET = new Set(V6_VARIABLES);
const reasonOf = (name: string): string => (hasOwn(UNSUPPORTED, name) ? UNSUPPORTED[name] : 'not available in this build yet');

export function lookupFn(name: string): FnSpec | undefined {
  const f = fns.get(name);
  if (f) return f;
  if (hasOwn(V6_FUNCTIONS, name)) return { name, params: paramsOfV6(name), unsupported: reasonOf(name) };
  return undefined;
}
export function lookupVar(name: string): VarSpec | undefined {
  const v = vars.get(name);
  if (v) return v;
  if (V6_VAR_SET.has(name)) return { name, unsupported: reasonOf(name) };
  return undefined;
}
export function isConstant(name: string): boolean {
  return consts.has(name) || V6_CONST_SET.has(name);
}
export function isNamespace(name: string): boolean {
  const prefix = name + '.';
  for (const k of fns.keys()) if (k.startsWith(prefix)) return true;
  for (const k of V6_CONST_SET) if (k.startsWith(prefix)) return true;
  for (const k of V6_VAR_SET) if (k.startsWith(prefix)) return true;
  for (const k of Object.keys(V6_FUNCTIONS)) if (k.startsWith(prefix)) return true;
  return false;
}
export const implementedFunctions = (): string[] => [...fns.keys()];
export const implementedVariables = (): string[] => [...vars.keys()];
