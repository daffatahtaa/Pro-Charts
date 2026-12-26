// Paints the drawing objects of a run (label, line, box, table, polyline, linefill) onto a pane.
// Every coordinate arrives as a bar index and a price, so all this needs from the chart is two functions:
// bar index to pixel and price to pixel.

import type { BoxObj, DrawingsOut, Extend, LabelObj, LineObj, LinefillOut, PolylineObj, TableCell, TableObj } from './drawings';
import { paintGlyph } from './glyphs';

export interface PaintView {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** candles, for labels that sit above or below a bar */
  data: ReadonlyArray<{ high: number; low: number }>;
  /** the y axis is the price axis, so a bar's high and low are positions on it */
  price: boolean;
  x(i: number): number;
  y(v: number): number;
}

const TEXT_PX: Record<string, number> = { tiny: 8, small: 10, normal: 12, large: 16, huge: 24, auto: 12 };
export const textPx = (size: string): number => {
  const known = TEXT_PX[size];
  if (known) return known;
  const n = Number(size);
  return Number.isFinite(n) && n > 0 ? Math.min(48, Math.max(6, n)) : 12;
};
const FONT = (px: number) => `${px}px sans-serif`;
const finite = (...n: number[]): boolean => n.every(Number.isFinite);
const dashFor = (style: string, width: number): number[] =>
  style === 'dashed' ? [6 + width, 4 + width] : style === 'dotted' ? [1.5, 2 + width] : [];

/** rectangle with rounded corners; `radii` goes top-left, top-right, bottom-right, bottom-left */
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radii: number | number[]): void {
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, radii);
  else ctx.rect(x, y, w, h);
}

interface Block { lines: string[]; w: number; h: number; lh: number }
function measure(ctx: CanvasRenderingContext2D, text: string, px: number, maxWidth = Infinity): Block {
  ctx.font = FONT(px);
  const lh = Math.round(px * 1.25);
  const lines: string[] = [];
  for (const raw of text.split('\n')) {
    if (!(maxWidth < Infinity) || ctx.measureText(raw).width <= maxWidth) { lines.push(raw); continue; }
    let row = '';
    for (const word of raw.split(' ')) {
      const next = row ? `${row} ${word}` : word;
      if (row && ctx.measureText(next).width > maxWidth) { lines.push(row); row = word; } else row = next;
    }
    lines.push(row);
  }
  let w = 0;
  for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
  return { lines, w, h: lh * lines.length, lh };
}

/** the text of `b`, its block starting at `left`/`top` and `width` wide, lines aligned within that width */
function drawBlock(ctx: CanvasRenderingContext2D, b: Block, left: number, top: number, width: number, align: string, color: string): void {
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center';
  const x = align === 'left' ? left : align === 'right' ? left + width : left + width / 2;
  b.lines.forEach((l, i) => ctx.fillText(l, x, top + b.lh * (i + 0.5)));
}

// ------------------------------------------------------------------ labels

function paintLabel(v: PaintView, l: LabelObj): void {
  const { ctx } = v;
  const ax = v.x(l.x);
  const bar = v.data[Math.round(l.x)];
  let ay: number;
  if (l.yloc === 'price') ay = v.y(l.y);
  else if (v.price && bar) ay = l.yloc === 'abovebar' ? v.y(bar.high) - 2 : v.y(bar.low) + 2;
  else ay = l.yloc === 'abovebar' ? 6 : v.h - 6;
  if (!finite(ax, ay) || ax < -300 || ax > v.w + 300 || ay < -300 || ay > v.h + 300) return;

  const px = textPx(l.size);
  const text = measure(ctx, l.text, px);
  const padX = Math.max(4, px * 0.45);
  const padY = Math.max(3, px * 0.3);
  const bw = Math.max(text.w + padX * 2, px * 1.4);
  const bh = Math.max(text.h + padY * 2, px * 1.4);
  const tip = 5;
  const r = 3;
  const style = l.style;
  ctx.font = FONT(px);

  const body = (x: number, y: number, radii: number | number[] = r) => {
    ctx.fillStyle = l.color;
    ctx.beginPath();
    roundedRect(ctx, x, y, bw, bh, radii);
    ctx.fill();
    drawBlock(ctx, text, x + padX, y + padY, bw - padX * 2, l.textalign, l.textcolor);
  };
  const pointer = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(ax, ay);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.fill();
  };

  switch (style) {
    case 'label_up': { const y = ay + tip; pointer(ax - tip, y + 1, ax + tip, y + 1); body(ax - bw / 2, y); break; }
    case 'label_down': { const y = ay - tip - bh; pointer(ax - tip, y + bh - 1, ax + tip, y + bh - 1); body(ax - bw / 2, y); break; }
    case 'label_left': { const x = ax + tip; pointer(x + 1, ay - tip, x + 1, ay + tip); body(x, ay - bh / 2); break; }
    case 'label_right': { const x = ax - tip - bw; pointer(x + bw - 1, ay - tip, x + bw - 1, ay + tip); body(x, ay - bh / 2); break; }
    case 'label_center': body(ax - bw / 2, ay - bh / 2); break;
    case 'label_upper_left': body(ax, ay, [0, r, r, r]); break;
    case 'label_upper_right': body(ax - bw, ay, [r, 0, r, r]); break;
    case 'label_lower_left': body(ax, ay - bh, [r, r, r, 0]); break;
    case 'label_lower_right': body(ax - bw, ay - bh, [r, r, 0, r]); break;
    case 'none': drawBlock(ctx, text, ax - text.w / 2, ay - text.h / 2, text.w, l.textalign, l.textcolor); break;
    case 'text_outline': {
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = l.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      text.lines.forEach((line, i) => ctx.strokeText(line, ax, ay - text.h / 2 + text.lh * (i + 0.5)));
      drawBlock(ctx, text, ax - text.w / 2, ay - text.h / 2, text.w, l.textalign, l.textcolor);
      break;
    }
    case 'circle': case 'square': case 'diamond': {
      const rad = Math.max(px * 0.9, Math.hypot(text.w, text.h) / 2 + 3) * (style === 'diamond' ? 1.3 : 1);
      paintGlyph(ctx, style, ax, ay, rad, l.color);
      drawBlock(ctx, text, ax - text.w / 2, ay - text.h / 2, text.w, 'center', l.textcolor);
      break;
    }
    case 'arrowup': case 'triangleup': {
      paintGlyph(ctx, style, ax, ay + px * 0.7, px * 0.7, l.color);
      drawBlock(ctx, text, ax - text.w / 2, ay + px * 1.5, text.w, l.textalign, l.textcolor);
      break;
    }
    case 'arrowdown': case 'triangledown': {
      paintGlyph(ctx, style, ax, ay - px * 0.7, px * 0.7, l.color);
      drawBlock(ctx, text, ax - text.w / 2, ay - px * 1.5 - text.h, text.w, l.textalign, l.textcolor);
      break;
    }
    default: {
      // flag, cross, xcross: the marker sits on the point and the text follows it
      paintGlyph(ctx, style, ax, ay, px * 0.6, l.color);
      drawBlock(ctx, text, ax + px, ay - text.h / 2, text.w, 'left', l.textcolor);
    }
  }
}

// ------------------------------------------------------------------ lines, boxes, polylines

/** pixel ends of a line, stretched far past the pane on the sides it extends to */
function lineEnds(v: PaintView, l: LineObj): [number, number, number, number] | undefined {
  const x1 = v.x(l.x1);
  const y1 = v.y(l.y1);
  const x2 = v.x(l.x2);
  const y2 = v.y(l.y2);
  if (!finite(x1, y1, x2, y2)) return undefined;
  return stretch(x1, y1, x2, y2, l.extend, (v.w + v.h) * 3 + 200);
}
function stretch(x1: number, y1: number, x2: number, y2: number, extend: Extend, reach: number): [number, number, number, number] {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (extend === 'none' || len === 0) return [x1, y1, x2, y2];
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const left = extend === 'left' || extend === 'both';
  const right = extend === 'right' || extend === 'both';
  return [left ? x1 - ux * reach : x1, left ? y1 - uy * reach : y1, right ? x2 + ux * reach : x2, right ? y2 + uy * reach : y2];
}

function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, fromX: number, fromY: number, size: number): void {
  const a = Math.atan2(y - fromY, x - fromX);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * Math.cos(a - 0.45), y - size * Math.sin(a - 0.45));
  ctx.lineTo(x - size * Math.cos(a + 0.45), y - size * Math.sin(a + 0.45));
  ctx.closePath();
  ctx.fill();
}

function paintLine(v: PaintView, l: LineObj): void {
  const { ctx } = v;
  const ends = lineEnds(v, l);
  if (!ends) return;
  const [x1, y1, x2, y2] = ends;
  const width = Math.max(1, l.width);
  ctx.strokeStyle = l.color;
  ctx.fillStyle = l.color;
  ctx.lineWidth = width;
  ctx.setLineDash(dashFor(l.style, width));
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  const head = 4 + width * 2;
  if (l.style === 'arrow_right' || l.style === 'arrow_both') arrowHead(ctx, x2, y2, x1, y1, head);
  if (l.style === 'arrow_left' || l.style === 'arrow_both') arrowHead(ctx, x1, y1, x2, y2, head);
}

function paintLinefill(v: PaintView, f: LinefillOut, lines: Map<number, LineObj>): void {
  const a = lines.get(f.line1);
  const b = lines.get(f.line2);
  if (!a || !b) return;
  const ea = lineEnds(v, a);
  const eb = lineEnds(v, b);
  if (!ea || !eb) return;
  const { ctx } = v;
  ctx.fillStyle = f.color;
  ctx.beginPath();
  ctx.moveTo(ea[0], ea[1]);
  ctx.lineTo(ea[2], ea[3]);
  ctx.lineTo(eb[2], eb[3]);
  ctx.lineTo(eb[0], eb[1]);
  ctx.closePath();
  ctx.fill();
}

function paintBox(v: PaintView, b: BoxObj): void {
  const { ctx } = v;
  let left = Math.min(v.x(b.left), v.x(b.right));
  let right = Math.max(v.x(b.left), v.x(b.right));
  const top = Math.min(v.y(b.top), v.y(b.bottom));
  const bottom = Math.max(v.y(b.top), v.y(b.bottom));
  if (!finite(left, right, top, bottom)) return;
  const reach = (v.w + v.h) * 3 + 200;
  if (b.extend === 'left' || b.extend === 'both') left = -reach;
  if (b.extend === 'right' || b.extend === 'both') right = reach;
  const w = right - left;
  const h = bottom - top;
  if (right < 0 || left > v.w || bottom < 0 || top > v.h) return;
  ctx.fillStyle = b.bgcolor;
  ctx.fillRect(left, top, w, h);
  if (b.borderWidth > 0) {
    ctx.strokeStyle = b.borderColor;
    ctx.lineWidth = b.borderWidth;
    ctx.setLineDash(dashFor(b.borderStyle, b.borderWidth));
    ctx.strokeRect(left + 0.5, top + 0.5, w - 1, h - 1);
    ctx.setLineDash([]);
  }
  if (!b.text) return;
  // 'auto' text follows the height of the box
  const px = b.textSize === 'auto' ? Math.min(14, Math.max(8, Math.floor(h * 0.5))) : textPx(b.textSize);
  const wrap = b.textWrap === 'wrap_auto';
  const block = measure(ctx, b.text, px, wrap ? Math.max(10, w - 8) : Infinity);
  const innerLeft = Math.max(left, 0) + 4;
  const innerRight = Math.min(right, v.w) - 4;
  const inner = Math.max(0, innerRight - innerLeft);
  const y = b.textValign === 'top' ? top + 3 : b.textValign === 'bottom' ? bottom - 3 - block.h : (top + bottom) / 2 - block.h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.clip();
  drawBlock(ctx, block, innerLeft, y, inner, b.textHalign, b.textColor);
  ctx.restore();
}

/** Catmull-Rom through the points, written as cubic segments */
function curveThrough(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>, closed: boolean): void {
  const n = pts.length;
  const get = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.min(n - 1, Math.max(0, i))]);
  ctx.moveTo(pts[0][0], pts[0][1]);
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
      p2[0], p2[1],
    );
  }
}

function paintPolyline(v: PaintView, p: PolylineObj): void {
  const { ctx } = v;
  const pts: Array<[number, number]> = [];
  for (const q of p.points) {
    const x = v.x(q.index);
    const y = v.y(q.price);
    if (finite(x, y)) pts.push([x, y]);
  }
  if (pts.length < 2) return;
  ctx.beginPath();
  if (p.curved) curveThrough(ctx, pts, p.closed);
  else {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  }
  if (p.closed) ctx.closePath();
  ctx.fillStyle = p.fillColor;
  if (p.closed) ctx.fill();
  const width = Math.max(1, p.lineWidth);
  ctx.strokeStyle = p.lineColor;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.setLineDash(dashFor(p.lineStyle, width));
  ctx.stroke();
  ctx.setLineDash([]);
}

// ------------------------------------------------------------------ tables

const MARGIN = 6;
const CELL_PAD = 6;

interface Placed { cell: TableCell; col: number; row: number; x: number; y: number; w: number; h: number; block: Block }

function paintTable(v: PaintView, t: TableObj): void {
  const { ctx } = v;
  const cols = t.columns;
  const rows = t.rows;
  // sizes the script gives are a percentage of the pane; the rest follows the text
  const cellText = (c: TableCell) => measure(ctx, c.text, textPx(c.size));
  const colW = new Array<number>(cols).fill(0);
  const rowH = new Array<number>(rows).fill(0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = t.cells[r * cols + c];
      if (!cell || cell.mergedInto) continue;
      const span = Math.max(1, cell.mergeCols ?? 1);
      const rspan = Math.max(1, cell.mergeRows ?? 1);
      const block = cellText(cell);
      const wantW = cell.width > 0 ? (cell.width / 100) * v.w : cell.text ? block.w + CELL_PAD * 2 : 0;
      const wantH = cell.height > 0 ? (cell.height / 100) * v.h : cell.text ? block.h + CELL_PAD : 0;
      for (let k = 0; k < span && c + k < cols; k++) colW[c + k] = Math.max(colW[c + k], wantW / span);
      for (let k = 0; k < rspan && r + k < rows; k++) rowH[r + k] = Math.max(rowH[r + k], wantH / rspan);
    }
  }
  // empty columns and rows keep a little room so a grid of blanks does not collapse
  for (let c = 0; c < cols; c++) if (colW[c] === 0) colW[c] = 12;
  for (let r = 0; r < rows; r++) if (rowH[r] === 0) rowH[r] = 12;
  const totalW = colW.reduce((a, b) => a + b, 0);
  const totalH = rowH.reduce((a, b) => a + b, 0);

  const [vert, horiz] = t.position.split('_');
  const x0 = horiz === 'left' ? MARGIN : horiz === 'right' ? v.w - MARGIN - totalW : (v.w - totalW) / 2;
  const y0 = vert === 'top' ? MARGIN : vert === 'bottom' ? v.h - MARGIN - totalH : (v.h - totalH) / 2;
  const colX = [x0];
  for (let c = 0; c < cols; c++) colX.push(colX[c] + colW[c]);
  const rowY = [y0];
  for (let r = 0; r < rows; r++) rowY.push(rowY[r] + rowH[r]);

  ctx.fillStyle = t.bgcolor;
  ctx.fillRect(x0, y0, totalW, totalH);

  const placed: Placed[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = t.cells[r * cols + c];
      if (!cell || cell.mergedInto) continue;
      const cEnd = Math.min(cols, c + Math.max(1, cell.mergeCols ?? 1));
      const rEnd = Math.min(rows, r + Math.max(1, cell.mergeRows ?? 1));
      placed.push({ cell, col: c, row: r, x: colX[c], y: rowY[r], w: colX[cEnd] - colX[c], h: rowY[rEnd] - rowY[r], block: cellText(cell) });
    }
  }
  for (const p of placed) {
    ctx.fillStyle = p.cell.bgcolor;
    ctx.fillRect(p.x, p.y, p.w, p.h);
  }
  if (t.borderWidth > 0) {
    ctx.strokeStyle = t.borderColor;
    ctx.lineWidth = t.borderWidth;
    ctx.beginPath();
    for (const p of placed) ctx.rect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1);
    ctx.stroke();
  }
  for (const p of placed) {
    if (!p.cell.text) continue;
    const top = p.cell.valign === 'top' ? p.y + 2 : p.cell.valign === 'bottom' ? p.y + p.h - 2 - p.block.h : p.y + (p.h - p.block.h) / 2;
    ctx.font = FONT(textPx(p.cell.size));
    drawBlock(ctx, p.block, p.x + CELL_PAD / 2, top, p.w - CELL_PAD, p.cell.halign, p.cell.textColor);
  }
  if (t.frameWidth > 0) {
    ctx.strokeStyle = t.frameColor;
    ctx.lineWidth = t.frameWidth;
    ctx.strokeRect(x0, y0, totalW, totalH);
  }
}

// ------------------------------------------------------------------ everything

/** paint what `mine` owns; fills, boxes and polylines go under lines, lines under labels, tables on top */
export function paintDrawings(v: PaintView, d: DrawingsOut, mine: (forceOverlay: boolean) => boolean): void {
  const { ctx } = v;
  const lines = new Map<number, LineObj>(d.lines.map((l) => [l.id, l]));
  const each = <T extends { forceOverlay: boolean }>(list: T[], paint: (o: T) => void) => {
    for (const o of list) {
      if (!mine(o.forceOverlay)) continue;
      ctx.save();
      paint(o);
      ctx.restore();
    }
  };
  each(d.linefills, (f) => paintLinefill(v, f, lines));
  each(d.boxes, (b) => paintBox(v, b));
  each(d.polylines, (p) => paintPolyline(v, p));
  each(d.lines, (l) => paintLine(v, l));
  each(d.labels, (l) => paintLabel(v, l));
  each(d.tables, (t) => paintTable(v, t));
}
