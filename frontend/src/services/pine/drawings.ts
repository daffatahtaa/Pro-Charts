// Drawing objects of Pine: label, line, box, table, polyline, linefill and chart.point.
// They are created while the script runs, change through their setters, and the ones still alive at the end
// are handed to the renderer as plain data. Each kind has a count limit (the oldest object goes first), as in Pine.

import type { CallCtx, FnSpec } from './builtins';
import { isNa, NA, PineError, Rt } from './values';

export type Xloc = 'bar_index' | 'bar_time';
export type Extend = 'none' | 'left' | 'right' | 'both';

interface Base {
  id: number;
  deleted: boolean;
  /** draw on the main chart even when the script has its own pane */
  forceOverlay: boolean;
}

export interface ChartPoint { __kind: 'chart.point'; time: number; index: number; price: number }

export interface LabelObj extends Base {
  __kind: 'label';
  x: number; y: number; xloc: Xloc; yloc: 'price' | 'abovebar' | 'belowbar';
  text: string; color: string; style: string; textcolor: string; size: string; textalign: string; tooltip: string;
}
export interface LineObj extends Base {
  __kind: 'line';
  x1: number; y1: number; x2: number; y2: number; xloc: Xloc; extend: Extend; color: string; style: string; width: number;
}
export interface BoxObj extends Base {
  __kind: 'box';
  left: number; top: number; right: number; bottom: number; xloc: Xloc; extend: Extend;
  borderColor: string; borderWidth: number; borderStyle: string; bgcolor: string;
  text: string; textSize: string; textColor: string; textHalign: string; textValign: string; textWrap: string;
}
export interface TableCell {
  text: string; width: number; height: number; textColor: string; halign: string; valign: string; size: string;
  bgcolor: string; tooltip: string;
  /** set on the first cell of a merged range */
  mergeCols?: number; mergeRows?: number;
  /** set on the other cells of a merged range: they draw nothing */
  mergedInto?: boolean;
}
export interface TableObj extends Base {
  __kind: 'table';
  position: string; columns: number; rows: number; bgcolor: string; frameColor: string; frameWidth: number;
  borderColor: string; borderWidth: number;
  cells: Array<TableCell | undefined>;
}
export interface PolylinePoint { index: number; time: number; price: number }
export interface PolylineObj extends Base {
  __kind: 'polyline';
  points: PolylinePoint[]; curved: boolean; closed: boolean; xloc: Xloc; lineColor: string; fillColor: string; lineStyle: string; lineWidth: number;
}
export interface LinefillObj extends Base { __kind: 'linefill'; line1: LineObj; line2: LineObj; color: string }

/** what the renderer receives: no references between objects, linefills name their lines by id */
export type LinefillOut = Omit<LinefillObj, 'line1' | 'line2'> & { line1: number; line2: number };
export interface DrawingsOut {
  labels: LabelObj[];
  lines: LineObj[];
  boxes: BoxObj[];
  tables: TableObj[];
  polylines: PolylineObj[];
  linefills: LinefillOut[];
}
export const emptyDrawings = (): DrawingsOut => ({ labels: [], lines: [], boxes: [], tables: [], polylines: [], linefills: [] });
export const hasDrawings = (d: DrawingsOut): boolean =>
  d.labels.length + d.lines.length + d.boxes.length + d.tables.length + d.polylines.length + d.linefills.length > 0;

export interface DrawingLimits { labels: number; lines: number; boxes: number; polylines: number; linefills: number; tables: number }
/** Pine's defaults, and the highest value indicator(max_*_count=...) may ask for */
export const DEFAULT_LIMITS: DrawingLimits = { labels: 50, lines: 50, boxes: 50, polylines: 50, linefills: 100, tables: 9 };
export const MAX_LIMITS: DrawingLimits = { labels: 500, lines: 500, boxes: 500, polylines: 100, linefills: 100, tables: 9 };

type Kind = keyof DrawingLimits;
type Obj = LabelObj | LineObj | BoxObj | TableObj | PolylineObj | LinefillObj;

export class DrawingStore {
  private lists: Record<Kind, Obj[]> = { labels: [], lines: [], boxes: [], polylines: [], linefills: [], tables: [] };
  private head: Record<Kind, number> = { labels: 0, lines: 0, boxes: 0, polylines: 0, linefills: 0, tables: 0 };
  private liveCount: Record<Kind, number> = { labels: 0, lines: 0, boxes: 0, polylines: 0, linefills: 0, tables: 0 };
  private seq = 0;
  readonly limits: DrawingLimits;

  constructor(limits: Partial<DrawingLimits> = {}) {
    this.limits = { ...DEFAULT_LIMITS };
    for (const k of Object.keys(limits) as Kind[]) {
      const v = limits[k];
      if (typeof v === 'number' && v >= 1) this.limits[k] = Math.min(MAX_LIMITS[k], Math.trunc(v));
    }
  }

  nextId(): number { return ++this.seq; }

  add<T extends Obj>(kind: Kind, obj: T): T {
    const list = this.lists[kind];
    list.push(obj);
    this.liveCount[kind]++;
    while (this.liveCount[kind] > this.limits[kind]) {
      let h = this.head[kind];
      while (h < list.length && list[h].deleted) h++;
      this.head[kind] = h + 1;
      if (h < list.length) this.remove(list[h]);
    }
    // forget the deleted prefix now and then so the list does not grow with the run
    if (this.head[kind] > 2048) {
      this.lists[kind] = list.slice(this.head[kind]);
      this.head[kind] = 0;
    }
    return obj;
  }

  remove(obj: Obj): void {
    if (obj.deleted) return;
    obj.deleted = true;
    const kind = KIND_OF[obj.__kind];
    this.liveCount[kind]--;
  }

  live<T extends Obj>(kind: Kind): T[] {
    return (this.lists[kind] as T[]).filter((o) => !o.deleted);
  }

  /**
   * The objects alive now as plain data. Every x coordinate leaves as a (fractional) bar index: times are
   * converted with the bars of this run, so the renderer needs nothing but the index.
   */
  snapshot(n: number, timeAt: (i: number) => number): DrawingsOut {
    const idx = (x: number, xloc: Xloc) => (xloc === 'bar_time' ? timeToIndex(timeAt, n, x) : x);
    return {
      labels: this.live<LabelObj>('labels').map((o) => ({ ...o, x: idx(o.x, o.xloc), xloc: 'bar_index' })),
      lines: this.live<LineObj>('lines').map((o) => ({ ...o, x1: idx(o.x1, o.xloc), x2: idx(o.x2, o.xloc), xloc: 'bar_index' })),
      boxes: this.live<BoxObj>('boxes').map((o) => ({ ...o, left: idx(o.left, o.xloc), right: idx(o.right, o.xloc), xloc: 'bar_index' })),
      tables: this.live<TableObj>('tables').map((t) => ({ ...t, cells: t.cells.map((c) => (c ? { ...c } : c)) })),
      polylines: this.live<PolylineObj>('polylines').map((p) => ({
        ...p,
        xloc: 'bar_index',
        points: p.points.map((q) => ({ time: q.time, price: q.price, index: p.xloc === 'bar_time' ? timeToIndex(timeAt, n, q.time) : q.index })),
      })),
      linefills: this.live<LinefillObj>('linefills')
        .filter((f) => !f.line1.deleted && !f.line2.deleted)
        .map((f) => ({ ...f, line1: f.line1.id, line2: f.line2.id })),
    };
  }
}
const KIND_OF: Record<Obj['__kind'], Kind> = {
  label: 'labels', line: 'lines', box: 'boxes', table: 'tables', polyline: 'polylines', linefill: 'linefills',
};

// ------------------------------------------------------------ time <-> bar index

/** fractional bar index of `t` (ms); times after the last bar continue at the spacing of the last two bars */
export function timeToIndex(timeAt: (i: number) => number, n: number, t: number): number {
  if (n === 0 || !Number.isFinite(t)) return NaN;
  const last = n - 1;
  const spacing = last > 0 ? timeAt(last) - timeAt(last - 1) : 60000;
  if (t >= timeAt(last)) return last + (t - timeAt(last)) / (spacing > 0 ? spacing : 60000);
  if (t <= timeAt(0)) return 0 - (timeAt(0) - t) / ((n > 1 ? timeAt(1) - timeAt(0) : 60000) || 60000);
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (timeAt(mid) <= t) lo = mid; else hi = mid;
  }
  const a = timeAt(lo);
  const b = timeAt(hi);
  return lo + (b > a ? (t - a) / (b - a) : 0);
}
export function indexToTime(timeAt: (i: number) => number, n: number, idx: number): number {
  if (n === 0 || !Number.isFinite(idx)) return NaN;
  const last = n - 1;
  if (idx >= 0 && idx <= last) {
    const lo = Math.floor(idx);
    const hi = Math.min(last, lo + 1);
    return timeAt(lo) + (timeAt(hi) - timeAt(lo)) * (idx - lo);
  }
  const spacing = n > 1 ? (idx > last ? timeAt(last) - timeAt(last - 1) : timeAt(1) - timeAt(0)) : 60000;
  return idx > last ? timeAt(last) + (idx - last) * spacing : timeAt(0) + idx * spacing;
}

// ------------------------------------------------------------------ argument helpers

const numOf = (v: any, d = NaN): number => (typeof v === 'number' && v === v ? v : d);
const textOf = (v: any, d = ''): string => (typeof v === 'string' ? v : v === undefined || isNa(v) ? d : String(v));
const colorOf = (v: any, d: string): string => (typeof v === 'string' && v !== '' ? v : d);
const boolOf = (v: any, d = false): boolean => (typeof v === 'boolean' ? v : typeof v === 'number' && v === v ? v !== 0 : d);
const nameOf = (v: any, d: string): string => (typeof v === 'string' && v !== '' ? v : d);
const xlocOf = (v: any): Xloc => (v === 'bar_time' ? 'bar_time' : 'bar_index');
const ylocOf = (v: any): LabelObj['yloc'] => (v === 'abovebar' || v === 'belowbar' ? v : 'price');
const extendOf = (v: any): Extend => (v === 'left' || v === 'right' || v === 'both' ? v : 'none');
const alignOf = (v: any, d: string): string => nameOf(v, d).replace(/^align_/, '');
const positionOf = (v: any): string => nameOf(v, 'top_right').replace(/^position\./, '');
const sizeOf = (v: any, d: string): string => {
  if (typeof v === 'number' && v === v) return String(Math.trunc(v));
  return nameOf(v, d);
};
const lineStyleOf = (v: any): string => nameOf(v, 'solid');
const wrapOf = (v: any): string => nameOf(v, 'wrap_none');

export const isChartPoint = (v: any): v is ChartPoint => Boolean(v) && typeof v === 'object' && v.__kind === 'chart.point';
const isKind = (v: any, kind: string): boolean => Boolean(v) && typeof v === 'object' && v.__kind === kind;

const DEFAULT_BLUE = '#2962FF';
const WHITE = '#FFFFFF';
const BLACK = '#000000';
const NO_COLOR = 'rgba(0,0,0,0)';

/** the arguments as the caller wrote them, in call order, with the names they used */
function written(c: CallCtx, a: any[]): Array<{ name?: string; value: any }> {
  const map = (c.node.res as { map: number[] }).map;
  return c.node.args.map((arg, i) => ({ name: arg.name, value: a[map[i]] }));
}
/** bind written arguments to another parameter list: positional ones in order, named ones by name */
function bindTo(w: Array<{ name?: string; value: any }>, params: string[]): Record<string, any> {
  const out: Record<string, any> = {};
  let pos = 0;
  for (const x of w) {
    const key = x.name ?? params[pos++];
    if (key !== undefined) out[key] = x.value;
  }
  return out;
}

function pointXY(rt: Rt, pt: ChartPoint, xloc: Xloc): number {
  void rt;
  return xloc === 'bar_time' ? pt.time : pt.index;
}

export type Def = (name: string, params: string | string[] | null, impl: (a: any[], c: CallCtx) => any, opts?: Partial<FnSpec>) => void;
export type DefVar = (name: string, get: (rt: Rt, st: Record<string, any>) => any) => void;

// ------------------------------------------------------------------ registration

export function registerDrawings(def: Def, defVar: DefVar): void {
  const store = (c: CallCtx): DrawingStore => c.rt.out.drawings;
  const force = (v: any) => v === true;
  const pineArray = (items: any[]): any[] => {
    (items as any).__isPineArray = true;
    return items;
  };
  /** an na object id: calls on it do nothing (delete) or give na (getters) rather than stopping the script */
  const obj = <T extends Obj>(v: any, kind: T['__kind']): T | undefined => (isKind(v, kind) ? (v as T) : undefined);

  // ---- chart.point
  const timeAt = (rt: Rt) => (i: number) => rt.bars[i]?.time ?? NaN;
  const makePoint = (rt: Rt, time: number, index: number, price: number): ChartPoint => {
    const n = rt.bars.length;
    let t = time;
    let i = index;
    if (!Number.isFinite(t) && Number.isFinite(i)) t = indexToTime(timeAt(rt), n, i);
    if (!Number.isFinite(i) && Number.isFinite(t)) i = timeToIndex(timeAt(rt), n, t);
    return { __kind: 'chart.point', time: t, index: i, price };
  };
  def('chart.point.new', 'time,index,price', (a, c) => makePoint(c.rt, numOf(a[0]), numOf(a[1]), numOf(a[2])));
  def('chart.point.from_index', 'index,price', (a, c) => makePoint(c.rt, NaN, numOf(a[0]), numOf(a[1])));
  def('chart.point.from_time', 'time,price', (a, c) => makePoint(c.rt, numOf(a[0]), NaN, numOf(a[1])));
  def('chart.point.now', 'price', (a, c) => makePoint(c.rt, c.rt.bars[c.rt.bar].time, c.rt.bar, numOf(a[0], c.rt.bars[c.rt.bar].close)));
  def('chart.point.copy', 'id', (a) => (isChartPoint(a[0]) ? { ...a[0] } : NA));

  // ---- label
  const LABEL_XY = ['x', 'y', 'text', 'xloc', 'yloc', 'color', 'style', 'textcolor', 'size', 'textalign', 'tooltip', 'text_font_family', 'force_overlay', 'text_formatting', 'point'];
  const LABEL_POINT = ['point', 'text', 'xloc', 'yloc', 'color', 'style', 'textcolor', 'size', 'textalign', 'tooltip', 'text_font_family', 'force_overlay', 'text_formatting'];
  def('label.new', LABEL_XY, (a, c) => {
    const byPoint = isChartPoint(a[0]) || isChartPoint(a[14]);
    const p = byPoint
      ? bindTo(written(c, a), LABEL_POINT)
      : { x: a[0], y: a[1], text: a[2], xloc: a[3], yloc: a[4], color: a[5], style: a[6], textcolor: a[7], size: a[8], textalign: a[9], tooltip: a[10], force_overlay: a[12] };
    const xloc = xlocOf(p.xloc);
    const pt: ChartPoint | undefined = isChartPoint(p.point) ? p.point : undefined;
    const s = store(c);
    return s.add('labels', {
      __kind: 'label', id: s.nextId(), deleted: false, forceOverlay: force(p.force_overlay),
      x: pt ? pointXY(c.rt, pt, xloc) : numOf(p.x), y: pt ? pt.price : numOf(p.y),
      xloc, yloc: ylocOf(p.yloc), text: textOf(p.text), color: colorOf(p.color, DEFAULT_BLUE),
      style: nameOf(p.style, 'label_down'), textcolor: colorOf(p.textcolor, WHITE), size: sizeOf(p.size, 'normal'),
      textalign: alignOf(p.textalign, 'center'), tooltip: textOf(p.tooltip),
    } as LabelObj);
  });
  const setter = <T extends Obj>(name: string, kind: T['__kind'], apply: (o: T, a: any[], c: CallCtx) => void) =>
    def(name, null, (a, c) => {
      const o = obj<T>(a[0], kind);
      if (o && !o.deleted) apply(o, a, c);
      return undefined;
    });
  const getter = <T extends Obj>(name: string, kind: T['__kind'], read: (o: T, a: any[], c: CallCtx) => any) =>
    def(name, null, (a, c) => {
      const o = obj<T>(a[0], kind);
      return o ? read(o, a, c) : NA;
    });
  const deleter = (name: string, kind: Obj['__kind']) =>
    def(name, null, (a, c) => {
      const o = obj<Obj>(a[0], kind);
      if (o) store(c).remove(o);
      return undefined;
    });

  setter<LabelObj>('label.set_color', 'label', (o, a) => { o.color = colorOf(a[1], o.color); });
  setter<LabelObj>('label.set_textcolor', 'label', (o, a) => { o.textcolor = colorOf(a[1], o.textcolor); });
  setter<LabelObj>('label.set_text', 'label', (o, a) => { o.text = textOf(a[1]); });
  setter<LabelObj>('label.set_size', 'label', (o, a) => { o.size = sizeOf(a[1], o.size); });
  setter<LabelObj>('label.set_style', 'label', (o, a) => { o.style = nameOf(a[1], o.style); });
  setter<LabelObj>('label.set_tooltip', 'label', (o, a) => { o.tooltip = textOf(a[1]); });
  setter<LabelObj>('label.set_textalign', 'label', (o, a) => { o.textalign = alignOf(a[1], o.textalign); });
  setter<LabelObj>('label.set_x', 'label', (o, a) => { o.x = numOf(a[1]); });
  setter<LabelObj>('label.set_y', 'label', (o, a) => { o.y = numOf(a[1]); });
  setter<LabelObj>('label.set_xy', 'label', (o, a) => { o.x = numOf(a[1]); o.y = numOf(a[2]); });
  setter<LabelObj>('label.set_xloc', 'label', (o, a) => { o.x = numOf(a[1]); o.xloc = xlocOf(a[2]); });
  setter<LabelObj>('label.set_yloc', 'label', (o, a) => { o.yloc = ylocOf(a[1]); });
  setter<LabelObj>('label.set_point', 'label', (o, a, c) => {
    if (isChartPoint(a[1])) { o.x = pointXY(c.rt, a[1], o.xloc); o.y = a[1].price; }
  });
  for (const name of ['set_text_font_family', 'set_text_formatting']) setter(`label.${name}`, 'label', () => undefined);
  getter<LabelObj>('label.get_x', 'label', (o) => o.x);
  getter<LabelObj>('label.get_y', 'label', (o) => o.y);
  getter<LabelObj>('label.get_text', 'label', (o) => o.text);
  deleter('label.delete', 'label');
  def('label.copy', 'id', (a, c) => {
    const o = obj<LabelObj>(a[0], 'label');
    if (!o) return NA;
    const s = store(c);
    return s.add('labels', { ...o, id: s.nextId(), deleted: false });
  });

  // ---- line
  const LINE_XY = ['x1', 'y1', 'x2', 'y2', 'xloc', 'extend', 'color', 'style', 'width', 'force_overlay', 'first_point', 'second_point'];
  const LINE_POINT = ['first_point', 'second_point', 'xloc', 'extend', 'color', 'style', 'width', 'force_overlay'];
  def('line.new', LINE_XY, (a, c) => {
    const byPoint = isChartPoint(a[0]) || isChartPoint(a[10]);
    const p = byPoint
      ? bindTo(written(c, a), LINE_POINT)
      : { x1: a[0], y1: a[1], x2: a[2], y2: a[3], xloc: a[4], extend: a[5], color: a[6], style: a[7], width: a[8], force_overlay: a[9] };
    const xloc = xlocOf(p.xloc);
    const p1: ChartPoint | undefined = isChartPoint(p.first_point) ? p.first_point : undefined;
    const p2: ChartPoint | undefined = isChartPoint(p.second_point) ? p.second_point : undefined;
    const s = store(c);
    return s.add('lines', {
      __kind: 'line', id: s.nextId(), deleted: false, forceOverlay: force(p.force_overlay),
      x1: p1 ? pointXY(c.rt, p1, xloc) : numOf(p.x1), y1: p1 ? p1.price : numOf(p.y1),
      x2: p2 ? pointXY(c.rt, p2, xloc) : numOf(p.x2), y2: p2 ? p2.price : numOf(p.y2),
      xloc, extend: extendOf(p.extend), color: colorOf(p.color, DEFAULT_BLUE), style: lineStyleOf(p.style), width: numOf(p.width, 1),
    } as LineObj);
  });
  setter<LineObj>('line.set_color', 'line', (o, a) => { o.color = colorOf(a[1], o.color); });
  setter<LineObj>('line.set_width', 'line', (o, a) => { o.width = numOf(a[1], o.width); });
  setter<LineObj>('line.set_style', 'line', (o, a) => { o.style = lineStyleOf(a[1]); });
  setter<LineObj>('line.set_extend', 'line', (o, a) => { o.extend = extendOf(a[1]); });
  setter<LineObj>('line.set_x1', 'line', (o, a) => { o.x1 = numOf(a[1]); });
  setter<LineObj>('line.set_x2', 'line', (o, a) => { o.x2 = numOf(a[1]); });
  setter<LineObj>('line.set_y1', 'line', (o, a) => { o.y1 = numOf(a[1]); });
  setter<LineObj>('line.set_y2', 'line', (o, a) => { o.y2 = numOf(a[1]); });
  setter<LineObj>('line.set_xy1', 'line', (o, a) => { o.x1 = numOf(a[1]); o.y1 = numOf(a[2]); });
  setter<LineObj>('line.set_xy2', 'line', (o, a) => { o.x2 = numOf(a[1]); o.y2 = numOf(a[2]); });
  setter<LineObj>('line.set_xloc', 'line', (o, a) => { o.x1 = numOf(a[1]); o.x2 = numOf(a[2]); o.xloc = xlocOf(a[3]); });
  setter<LineObj>('line.set_first_point', 'line', (o, a, c) => {
    if (isChartPoint(a[1])) { o.x1 = pointXY(c.rt, a[1], o.xloc); o.y1 = a[1].price; }
  });
  setter<LineObj>('line.set_second_point', 'line', (o, a, c) => {
    if (isChartPoint(a[1])) { o.x2 = pointXY(c.rt, a[1], o.xloc); o.y2 = a[1].price; }
  });
  getter<LineObj>('line.get_x1', 'line', (o) => o.x1);
  getter<LineObj>('line.get_x2', 'line', (o) => o.x2);
  getter<LineObj>('line.get_y1', 'line', (o) => o.y1);
  getter<LineObj>('line.get_y2', 'line', (o) => o.y2);
  getter<LineObj>('line.get_price', 'line', (o, a, c) => {
    const at = (x: number) => (o.xloc === 'bar_time' ? timeToIndex(timeAt(c.rt), c.rt.bars.length, x) : x);
    const x1 = at(o.x1);
    const x2 = at(o.x2);
    return x2 === x1 ? NA : o.y1 + ((o.y2 - o.y1) * (at(numOf(a[1])) - x1)) / (x2 - x1);
  });
  deleter('line.delete', 'line');
  def('line.copy', 'id', (a, c) => {
    const o = obj<LineObj>(a[0], 'line');
    if (!o) return NA;
    const s = store(c);
    return s.add('lines', { ...o, id: s.nextId(), deleted: false });
  });

  // ---- linefill
  def('linefill.new', 'line1,line2,color', (a, c) => {
    const l1 = obj<LineObj>(a[0], 'line');
    const l2 = obj<LineObj>(a[1], 'line');
    if (!l1 || !l2) return NA;
    const s = store(c);
    return s.add('linefills', { __kind: 'linefill', id: s.nextId(), deleted: false, forceOverlay: l1.forceOverlay, line1: l1, line2: l2, color: colorOf(a[2], DEFAULT_BLUE) } as LinefillObj);
  });
  setter<LinefillObj>('linefill.set_color', 'linefill', (o, a) => { o.color = colorOf(a[1], o.color); });
  getter<LinefillObj>('linefill.get_line1', 'linefill', (o) => o.line1);
  getter<LinefillObj>('linefill.get_line2', 'linefill', (o) => o.line2);
  deleter('linefill.delete', 'linefill');

  // ---- box
  const BOX_XY = ['left', 'top', 'right', 'bottom', 'border_color', 'border_width', 'border_style', 'extend', 'xloc', 'bgcolor', 'text', 'text_size', 'text_color', 'text_halign', 'text_valign', 'text_wrap', 'text_font_family', 'force_overlay', 'text_formatting', 'top_left', 'bottom_right'];
  const BOX_POINT = ['top_left', 'bottom_right', 'border_color', 'border_width', 'border_style', 'extend', 'xloc', 'bgcolor', 'text', 'text_size', 'text_color', 'text_halign', 'text_valign', 'text_wrap', 'text_font_family', 'force_overlay', 'text_formatting'];
  def('box.new', BOX_XY, (a, c) => {
    const byPoint = isChartPoint(a[0]) || isChartPoint(a[19]);
    const p = byPoint
      ? bindTo(written(c, a), BOX_POINT)
      : Object.fromEntries(BOX_XY.map((k, i) => [k, a[i]]));
    const xloc = xlocOf(p.xloc);
    const tl: ChartPoint | undefined = isChartPoint(p.top_left) ? p.top_left : undefined;
    const br: ChartPoint | undefined = isChartPoint(p.bottom_right) ? p.bottom_right : undefined;
    const s = store(c);
    return s.add('boxes', {
      __kind: 'box', id: s.nextId(), deleted: false, forceOverlay: force(p.force_overlay),
      left: tl ? pointXY(c.rt, tl, xloc) : numOf(p.left), top: tl ? tl.price : numOf(p.top),
      right: br ? pointXY(c.rt, br, xloc) : numOf(p.right), bottom: br ? br.price : numOf(p.bottom),
      xloc, extend: extendOf(p.extend), borderColor: colorOf(p.border_color, DEFAULT_BLUE), borderWidth: numOf(p.border_width, 1),
      borderStyle: lineStyleOf(p.border_style), bgcolor: colorOf(p.bgcolor, 'rgba(41,98,255,0.15)'), text: textOf(p.text),
      textSize: sizeOf(p.text_size, 'auto'), textColor: colorOf(p.text_color, BLACK), textHalign: alignOf(p.text_halign, 'center'),
      textValign: alignOf(p.text_valign, 'center'), textWrap: wrapOf(p.text_wrap),
    } as BoxObj);
  });
  setter<BoxObj>('box.set_left', 'box', (o, a) => { o.left = numOf(a[1]); });
  setter<BoxObj>('box.set_right', 'box', (o, a) => { o.right = numOf(a[1]); });
  setter<BoxObj>('box.set_top', 'box', (o, a) => { o.top = numOf(a[1]); });
  setter<BoxObj>('box.set_bottom', 'box', (o, a) => { o.bottom = numOf(a[1]); });
  setter<BoxObj>('box.set_lefttop', 'box', (o, a) => { o.left = numOf(a[1]); o.top = numOf(a[2]); });
  setter<BoxObj>('box.set_rightbottom', 'box', (o, a) => { o.right = numOf(a[1]); o.bottom = numOf(a[2]); });
  setter<BoxObj>('box.set_top_left_point', 'box', (o, a, c) => {
    if (isChartPoint(a[1])) { o.left = pointXY(c.rt, a[1], o.xloc); o.top = a[1].price; }
  });
  setter<BoxObj>('box.set_bottom_right_point', 'box', (o, a, c) => {
    if (isChartPoint(a[1])) { o.right = pointXY(c.rt, a[1], o.xloc); o.bottom = a[1].price; }
  });
  setter<BoxObj>('box.set_xloc', 'box', (o, a) => { o.left = numOf(a[1]); o.right = numOf(a[2]); o.xloc = xlocOf(a[3]); });
  setter<BoxObj>('box.set_extend', 'box', (o, a) => { o.extend = extendOf(a[1]); });
  setter<BoxObj>('box.set_bgcolor', 'box', (o, a) => { o.bgcolor = colorOf(a[1], o.bgcolor); });
  setter<BoxObj>('box.set_border_color', 'box', (o, a) => { o.borderColor = colorOf(a[1], o.borderColor); });
  setter<BoxObj>('box.set_border_width', 'box', (o, a) => { o.borderWidth = numOf(a[1], o.borderWidth); });
  setter<BoxObj>('box.set_border_style', 'box', (o, a) => { o.borderStyle = lineStyleOf(a[1]); });
  setter<BoxObj>('box.set_text', 'box', (o, a) => { o.text = textOf(a[1]); });
  setter<BoxObj>('box.set_text_color', 'box', (o, a) => { o.textColor = colorOf(a[1], o.textColor); });
  setter<BoxObj>('box.set_text_size', 'box', (o, a) => { o.textSize = sizeOf(a[1], o.textSize); });
  setter<BoxObj>('box.set_text_halign', 'box', (o, a) => { o.textHalign = alignOf(a[1], o.textHalign); });
  setter<BoxObj>('box.set_text_valign', 'box', (o, a) => { o.textValign = alignOf(a[1], o.textValign); });
  setter<BoxObj>('box.set_text_wrap', 'box', (o, a) => { o.textWrap = wrapOf(a[1]); });
  for (const name of ['set_text_font_family', 'set_text_formatting']) setter(`box.${name}`, 'box', () => undefined);
  getter<BoxObj>('box.get_left', 'box', (o) => o.left);
  getter<BoxObj>('box.get_right', 'box', (o) => o.right);
  getter<BoxObj>('box.get_top', 'box', (o) => o.top);
  getter<BoxObj>('box.get_bottom', 'box', (o) => o.bottom);
  deleter('box.delete', 'box');
  def('box.copy', 'id', (a, c) => {
    const o = obj<BoxObj>(a[0], 'box');
    if (!o) return NA;
    const s = store(c);
    return s.add('boxes', { ...o, id: s.nextId(), deleted: false });
  });

  // ---- polyline
  def('polyline.new', 'points,curved,closed,xloc,line_color,fill_color,line_style,line_width,force_overlay', (a, c) => {
    const pts = Array.isArray(a[0]) ? a[0].filter(isChartPoint) : [];
    const s = store(c);
    return s.add('polylines', {
      __kind: 'polyline', id: s.nextId(), deleted: false, forceOverlay: force(a[8]),
      points: pts.map((p: ChartPoint) => ({ index: p.index, time: p.time, price: p.price })),
      curved: boolOf(a[1]), closed: boolOf(a[2]), xloc: xlocOf(a[3]), lineColor: colorOf(a[4], DEFAULT_BLUE),
      fillColor: colorOf(a[5], NO_COLOR), lineStyle: lineStyleOf(a[6]), lineWidth: numOf(a[7], 1),
    } as PolylineObj);
  });
  deleter('polyline.delete', 'polyline');

  // ---- table
  const cellAt = (t: TableObj, col: number, row: number, c: CallCtx): TableCell | undefined => {
    const x = Math.trunc(col);
    const y = Math.trunc(row);
    if (!(x >= 0 && x < t.columns && y >= 0 && y < t.rows)) {
      throw new PineError(`The cell (${x}, ${y}) is outside the table, which has ${t.columns} columns and ${t.rows} rows`, c.rt.line);
    }
    return t.cells[y * t.columns + x];
  };
  const ensureCell = (t: TableObj, col: number, row: number, c: CallCtx): TableCell => {
    let cell = cellAt(t, col, row, c);
    if (!cell) {
      cell = { text: '', width: 0, height: 0, textColor: BLACK, halign: 'center', valign: 'center', size: 'normal', bgcolor: NO_COLOR, tooltip: '' };
      t.cells[Math.trunc(row) * t.columns + Math.trunc(col)] = cell;
    }
    return cell;
  };
  def('table.new', 'position,columns,rows,bgcolor,frame_color,frame_width,border_color,border_width,force_overlay', (a, c) => {
    const s = store(c);
    const cols = Math.max(1, Math.min(100, Math.trunc(numOf(a[1], 1))));
    const rows = Math.max(1, Math.min(100, Math.trunc(numOf(a[2], 1))));
    const position = positionOf(a[0]);
    // one table per position: a new one replaces the old
    for (const old of s.live<TableObj>('tables')) if (old.position === position) s.remove(old);
    return s.add('tables', {
      __kind: 'table', id: s.nextId(), deleted: false, forceOverlay: force(a[8]),
      position, columns: cols, rows, bgcolor: colorOf(a[3], NO_COLOR), frameColor: colorOf(a[4], NO_COLOR), frameWidth: numOf(a[5], 0),
      borderColor: colorOf(a[6], NO_COLOR), borderWidth: numOf(a[7], 0), cells: new Array(cols * rows).fill(undefined),
    } as TableObj);
  });
  def('table.cell', 'table_id,column,row,text,width,height,text_color,text_halign,text_valign,text_size,bgcolor,tooltip,text_font_family,text_formatting', (a, c) => {
    const t = obj<TableObj>(a[0], 'table');
    if (!t || t.deleted) return undefined;
    const cell = ensureCell(t, numOf(a[1], 0), numOf(a[2], 0), c);
    if (a[3] !== undefined) cell.text = textOf(a[3]);
    if (a[4] !== undefined) cell.width = numOf(a[4], 0);
    if (a[5] !== undefined) cell.height = numOf(a[5], 0);
    if (a[6] !== undefined) cell.textColor = colorOf(a[6], cell.textColor);
    if (a[7] !== undefined) cell.halign = alignOf(a[7], cell.halign);
    if (a[8] !== undefined) cell.valign = alignOf(a[8], cell.valign);
    if (a[9] !== undefined) cell.size = sizeOf(a[9], cell.size);
    if (a[10] !== undefined) cell.bgcolor = colorOf(a[10], cell.bgcolor);
    if (a[11] !== undefined) cell.tooltip = textOf(a[11]);
    return undefined;
  });
  const cellSetter = (name: string, apply: (cell: TableCell, v: any) => void) =>
    def(`table.cell_set_${name}`, null, (a, c) => {
      const t = obj<TableObj>(a[0], 'table');
      if (t && !t.deleted) apply(ensureCell(t, numOf(a[1], 0), numOf(a[2], 0), c), a[3]);
      return undefined;
    });
  cellSetter('text', (cell, v) => { cell.text = textOf(v); });
  cellSetter('bgcolor', (cell, v) => { cell.bgcolor = colorOf(v, cell.bgcolor); });
  cellSetter('text_color', (cell, v) => { cell.textColor = colorOf(v, cell.textColor); });
  cellSetter('text_halign', (cell, v) => { cell.halign = alignOf(v, cell.halign); });
  cellSetter('text_valign', (cell, v) => { cell.valign = alignOf(v, cell.valign); });
  cellSetter('text_size', (cell, v) => { cell.size = sizeOf(v, cell.size); });
  cellSetter('width', (cell, v) => { cell.width = numOf(v, 0); });
  cellSetter('height', (cell, v) => { cell.height = numOf(v, 0); });
  cellSetter('tooltip', (cell, v) => { cell.tooltip = textOf(v); });
  cellSetter('text_font_family', () => undefined);
  cellSetter('text_formatting', () => undefined);
  setter<TableObj>('table.set_bgcolor', 'table', (o, a) => { o.bgcolor = colorOf(a[1], o.bgcolor); });
  setter<TableObj>('table.set_frame_color', 'table', (o, a) => { o.frameColor = colorOf(a[1], o.frameColor); });
  setter<TableObj>('table.set_frame_width', 'table', (o, a) => { o.frameWidth = numOf(a[1], o.frameWidth); });
  setter<TableObj>('table.set_border_color', 'table', (o, a) => { o.borderColor = colorOf(a[1], o.borderColor); });
  setter<TableObj>('table.set_border_width', 'table', (o, a) => { o.borderWidth = numOf(a[1], o.borderWidth); });
  setter<TableObj>('table.set_position', 'table', (o, a) => { o.position = positionOf(a[1]); });
  setter<TableObj>('table.clear', 'table', (o, a) => {
    const c0 = Math.max(0, Math.trunc(numOf(a[1], 0)));
    const r0 = Math.max(0, Math.trunc(numOf(a[2], 0)));
    const c1 = Math.min(o.columns - 1, Math.trunc(numOf(a[3], o.columns - 1)));
    const r1 = Math.min(o.rows - 1, Math.trunc(numOf(a[4], o.rows - 1)));
    for (let r = r0; r <= r1; r++) for (let x = c0; x <= c1; x++) o.cells[r * o.columns + x] = undefined;
  });
  setter<TableObj>('table.merge_cells', 'table', (o, a, c) => {
    const c0 = Math.trunc(numOf(a[1], 0));
    const r0 = Math.trunc(numOf(a[2], 0));
    const c1 = Math.trunc(numOf(a[3], c0));
    const r1 = Math.trunc(numOf(a[4], r0));
    const head = ensureCell(o, c0, r0, c);
    head.mergeCols = Math.max(1, c1 - c0 + 1);
    head.mergeRows = Math.max(1, r1 - r0 + 1);
    for (let r = r0; r <= r1; r++) {
      for (let x = c0; x <= c1; x++) if (r !== r0 || x !== c0) ensureCell(o, x, r, c).mergedInto = true;
    }
  });
  deleter('table.delete', 'table');

  // ---- label.all, line.all, ...
  const all = (name: string, kind: Kind) => defVar(name, (rt) => pineArray(rt.out.drawings.live<Obj>(kind)));
  all('label.all', 'labels');
  all('line.all', 'lines');
  all('box.all', 'boxes');
  all('table.all', 'tables');
  all('polyline.all', 'polylines');
  all('linefill.all', 'linefills');
}
