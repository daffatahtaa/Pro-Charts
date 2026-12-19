/**
 * Helpers that write the path data of the icons. Every icon is drawn on a 28 x 28 grid with lines
 * of 1px; an anchor point is a hollow circle of radius R and a line that ends in one stops at its edge.
 * Horizontal and vertical lines sit on .5 coordinates so that they stay sharp at 28px.
 */
export type Pt = readonly [number, number];

/** The layers of an icon: s strokes, d dashed strokes, f translucent areas, k solid shapes. */
export interface Spec {
  s?: string;
  d?: string;
  f?: string;
  k?: string;
}

export const R = 2.5;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** A circle; as an anchor point it is hollow, in the k layer it is a solid dot. */
export const circle = (cx: number, cy: number, r: number) =>
  `M${r2(cx + r)} ${cy}a${r} ${r} 0 1 0 ${-2 * r} 0a${r} ${r} 0 1 0 ${2 * r} 0`;
export const node = (p: Pt, r = R) => circle(p[0], p[1], r);
export const dot = (p: Pt, r = 1.6) => circle(p[0], p[1], r);
export const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${r2(cx + rx)} ${cy}a${rx} ${ry} 0 1 0 ${-2 * rx} 0a${rx} ${ry} 0 1 0 ${2 * rx} 0`;

/** A segment from a to b, stopped `ta` short of a and `tb` short of b. */
export function seg(a: Pt, b: Pt, ta = 0, tb = 0): string {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  return `M${r2(a[0] + ux * ta)} ${r2(a[1] + uy * ta)}L${r2(b[0] - ux * tb)} ${r2(b[1] - uy * tb)}`;
}

/** A polyline through the points. */
export const line = (...pts: Pt[]) => 'M' + pts.map(([x, y]) => `${x} ${y}`).join('L');
/** The same, closed. */
export const poly = (...pts: Pt[]) => line(...pts) + 'z';
export const h = (y: number, x0: number, x1: number) => `M${x0} ${y}H${x1}`;
export const v = (x: number, y0: number, y1: number) => `M${x} ${y0}V${y1}`;
export const rect = (x: number, y: number, w: number, hh: number) => `M${x} ${y}h${w}v${hh}h${-w}z`;
export const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/**
 * Segments between consecutive points; `nodes` lists the points that carry an anchor (default all).
 * Segments stop at the edge of an anchor and the anchors are added; `close` joins the last point to the first.
 */
export function route(pts: Pt[], nodes?: number[], close = false, r = R): string {
  const has = (i: number) => (nodes ? nodes.includes(i % pts.length) : true);
  const n = pts.length;
  let out = '';
  for (let i = 1; i < n + (close ? 1 : 0); i++) {
    out += seg(pts[i - 1], pts[i % n], has(i - 1) ? r : 0, has(i) ? r : 0);
  }
  pts.forEach((p, i) => {
    if (has(i)) out += node(p, r);
  });
  return out;
}

/** The points turned by `deg` degrees (clockwise on screen) around (cx, cy). */
export function rot(pts: Pt[], cx: number, cy: number, deg: number): Pt[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([x, y]) => [r2(cx + (x - cx) * c - (y - cy) * s), r2(cy + (x - cx) * s + (y - cy) * c)] as Pt);
}

/** A line that runs past its anchors: from a to b with the anchors in between. */
export function through(pts: Pt[]): string {
  let out = '';
  for (let i = 1; i < pts.length; i++) {
    const inner0 = i - 1 > 0;
    const inner1 = i < pts.length - 1;
    out += seg(pts[i - 1], pts[i], inner0 ? R : 0, inner1 ? R : 0);
  }
  pts.slice(1, -1).forEach((p) => (out += node(p)));
  return out;
}

/** An arc around (cx, cy) from angle a0 to a1 in degrees, measured counter-clockwise from the right. */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number) => `${r2(cx + r * Math.cos((a * Math.PI) / 180))} ${r2(cy - r * Math.sin((a * Math.PI) / 180))}`;
  return `M${p(a0)}A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} ${a1 > a0 ? 0 : 1} ${p(a1)}`;
}

/** The two short strokes of an arrow head at `tip`, for a line that comes from `from`. */
export function head(tip: Pt, from: Pt, len = 4.5, ang = 28): string {
  const base = Math.atan2(from[1] - tip[1], from[0] - tip[0]);
  const at = (d: number) =>
    `${r2(tip[0] + len * Math.cos(base + d))} ${r2(tip[1] + len * Math.sin(base + d))}`;
  const a = (ang * Math.PI) / 180;
  return `M${at(a)}L${tip[0]} ${tip[1]}L${at(-a)}`;
}

/** A filled arrow head (solid triangle). */
export function solidHead(tip: Pt, from: Pt, len = 5, ang = 24): string {
  const base = Math.atan2(from[1] - tip[1], from[0] - tip[0]);
  const a = (ang * Math.PI) / 180;
  const at = (d: number): Pt => [r2(tip[0] + len * Math.cos(base + d)), r2(tip[1] + len * Math.sin(base + d))];
  return poly(tip, at(a), at(-a));
}
