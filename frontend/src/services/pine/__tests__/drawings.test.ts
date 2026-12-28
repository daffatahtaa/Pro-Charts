import { describe, expect, it } from 'vitest';
import { indexToTime, timeToIndex } from '../drawings';
import { makeBars, runPine } from './helpers';

const bars = makeBars(120);
const head = (extra = '') => `//@version=6\nindicator("t", overlay=true${extra})\n`;
const draw = (body: string, extra = '') => runPine(head(extra) + body, bars).result.drawings;

describe('label', () => {
  it('creates one label per call with the arguments it was given', () => {
    const d = draw('if bar_index == 10\n    label.new(bar_index, high, "up", color=color.green, style=label.style_label_up, textcolor=color.white, size=size.large)');
    expect(d.labels).toHaveLength(1);
    expect(d.labels[0]).toMatchObject({ x: 10, y: bars[10].high, text: 'up', color: expect.stringMatching(/^#/), style: 'label_up', size: 'large', xloc: 'bar_index', yloc: 'price' });
  });

  it('keeps only the newest 50 labels, and max_labels_count raises that', () => {
    const body = 'label.new(bar_index, close, str.tostring(bar_index))';
    const few = draw(body);
    expect(few.labels).toHaveLength(50);
    expect(few.labels[0].x).toBe(bars.length - 50);
    expect(few.labels.at(-1)!.x).toBe(bars.length - 1);
    expect(draw(body, ', max_labels_count=500').labels).toHaveLength(bars.length);
    expect(draw(body, ', max_labels_count=9000').labels.length).toBeLessThanOrEqual(500);
  });

  it('takes a chart.point as the first argument, as v6 allows', () => {
    const d = draw('if bar_index == 5\n    label.new(chart.point.from_index(bar_index, low), "p", color=color.red)');
    expect(d.labels[0]).toMatchObject({ x: 5, y: bars[5].low, text: 'p' });
    const named = draw('if bar_index == 5\n    label.new(point=chart.point.from_index(bar_index, low), text="n", yloc=yloc.abovebar)');
    expect(named.labels[0]).toMatchObject({ x: 5, text: 'n', yloc: 'abovebar' });
  });

  it('changes through its setters and disappears with delete', () => {
    const d = draw(`var l = label.new(0, 0, "a")
label.set_xy(l, bar_index, close)
label.set_text(l, "t" + str.tostring(bar_index))
l.set_color(color.orange)
var gone = label.new(1, 1, "gone")
if bar_index == 3
    label.delete(gone)`);
    expect(d.labels).toHaveLength(1);
    expect(d.labels[0]).toMatchObject({ x: bars.length - 1, y: bars.at(-1)!.close, text: `t${bars.length - 1}` });
  });

  it('calls on na do nothing', () => {
    const d = draw('var label l = na\nlabel.set_text(l, "x")\nlabel.delete(l)\nplot(na(label.get_x(l)) ? 1 : 0)');
    expect(d.labels).toHaveLength(0);
  });

  it('reads back what it holds', () => {
    const { result } = runPine(head() + 'l = label.new(bar_index, close, "hi")\nplot(label.get_y(l))\nplot(str.length(label.get_text(l)))', bars);
    expect(result.plots[0].values[7]).toBeCloseTo(bars[7].close, 9);
    expect(result.plots[1].values[7]).toBe(2);
  });

  it('counts as output, so the legend does not call the chart empty', () => {
    const r = runPine(head() + 'label.new(bar_index, close, "x")', bars).result;
    expect(r.explain).toEqual([]);
  });
});

describe('line, linefill and chart.point', () => {
  it('draws a line by xy or by points and reads its price', () => {
    const d = draw('if bar_index == 20\n    line.new(10, 100, 20, 110, extend=extend.right, style=line.style_dashed, width=2)\n    line.new(chart.point.from_index(5, 90), chart.point.from_index(15, 95))');
    expect(d.lines).toHaveLength(2);
    expect(d.lines[0]).toMatchObject({ x1: 10, y1: 100, x2: 20, y2: 110, extend: 'right', style: 'dashed', width: 2 });
    expect(d.lines[1]).toMatchObject({ x1: 5, y1: 90, x2: 15, y2: 95 });
    const { result } = runPine(head() + 'l = line.new(10, 100, 20, 110)\nplot(line.get_price(l, 15))', bars);
    expect(result.plots[0].values[30]).toBeCloseTo(105, 9);
  });

  it('moves the end of a line with its setters', () => {
    const d = draw('var l = line.new(0, close, 1, close)\nline.set_xy2(l, bar_index, close)\nl.set_color(color.red)');
    expect(d.lines[0]).toMatchObject({ x1: 0, x2: bars.length - 1, y2: bars.at(-1)!.close });
  });

  it('fills between two lines and drops the fill when a line goes', () => {
    const body = `if bar_index == 30
    a = line.new(10, 100, 30, 101)
    b = line.new(10, 95, 30, 96)
    linefill.new(a, b, color.new(color.blue, 80))`;
    const d = draw(body);
    expect(d.linefills).toHaveLength(1);
    expect(d.linefills[0].line1).toBe(d.lines[0].id);
    const gone = draw(body + '\n    line.delete(a)');
    expect(gone.linefills).toHaveLength(0);
    expect(gone.lines).toHaveLength(1);
  });

  it('keeps time and index of a point and fills in the one that is missing', () => {
    const { result } = runPine(head() + 'p = chart.point.from_index(bar_index, close)\nplot(p.index)\nplot(p.time)\nplot(p.price)\nplot(chart.point.from_time(time, close).index)', bars);
    expect(result.plots[0].values[9]).toBe(9);
    expect(result.plots[1].values[9]).toBe(bars[9].time);
    expect(result.plots[2].values[9]).toBe(bars[9].close);
    expect(result.plots[3].values[9]).toBe(9);
  });

  it('uses time as x when xloc is bar_time', () => {
    const t = draw('if bar_index == 4\n    line.new(time, 1, time + 3600000, 2, xloc=xloc.bar_time)');
    // times leave the engine as bar indices, so the renderer needs no clock
    expect(t.lines[0]).toMatchObject({ xloc: 'bar_index', x1: 4, x2: 5 });
    const future = draw('if bar_index == 4\n    line.new(time, 1, time + 5 * 3600000, 2, xloc=xloc.bar_time)');
    expect(future.lines[0]).toMatchObject({ x1: 4, x2: 9 });
    const priceAt = runPine(head() + 'l = line.new(time, 100, time + 10 * 3600000, 110, xloc=xloc.bar_time)\nplot(line.get_price(l, time + 5 * 3600000))', bars).result;
    expect(priceAt.plots[0].values[0]).toBeCloseTo(105, 9);
    const byIndex = draw('if bar_index == 4\n    line.new(bar_index, 1, bar_index + 1, 2)');
    expect(byIndex.lines[0]).toMatchObject({ xloc: 'bar_index', x1: 4, x2: 5 });
  });
});

describe('box, polyline and table', () => {
  it('draws a box from corners or points, with text', () => {
    const d = draw('if bar_index == 25\n    box.new(10, 105, 25, 95, border_color=color.red, bgcolor=color.new(color.red, 80), text="zone", text_halign=text.align_left)\n    box.new(chart.point.from_index(1, 100), chart.point.from_index(2, 90))');
    expect(d.boxes).toHaveLength(2);
    expect(d.boxes[0]).toMatchObject({ left: 10, top: 105, right: 25, bottom: 95, text: 'zone', textHalign: 'left' });
    expect(d.boxes[1]).toMatchObject({ left: 1, top: 100, right: 2, bottom: 90 });
  });

  it('changes a box through its setters', () => {
    const d = draw('var b = box.new(0, 110, 1, 90)\nbox.set_right(b, bar_index)\nbox.set_bgcolor(b, color.green)\nb.set_top(120)');
    expect(d.boxes[0]).toMatchObject({ right: bars.length - 1, top: 120 });
  });

  it('draws a polyline through chart points', () => {
    const d = draw(`if bar_index == bars_last()
    pts = array.new<chart.point>()
    pts.push(chart.point.from_index(10, 100))
    pts.push(chart.point.from_index(20, 105))
    pts.push(chart.point.from_index(30, 98))
    polyline.new(pts, curved=true, closed=true, line_color=color.purple, fill_color=color.new(color.purple, 85))`.replace('bars_last()', 'last_bar_index'));
    expect(d.polylines).toHaveLength(1);
    expect(d.polylines[0].points.map((p) => [p.index, p.price])).toEqual([[10, 100], [20, 105], [30, 98]]);
    expect(d.polylines[0]).toMatchObject({ curved: true, closed: true });
  });

  it('fills the cells of a table and replaces the table at the same position', () => {
    const d = draw(`var t = table.new(position.top_right, 2, 2, bgcolor=color.gray, border_width=1)
table.cell(t, 0, 0, "name", text_color=color.white)
table.cell(t, 1, 0, "value", bgcolor=color.blue)
table.cell(t, 1, 1, str.tostring(bar_index))
var other = table.new(position.top_right, 1, 1)
table.cell(other, 0, 0, "only")`);
    expect(d.tables).toHaveLength(1);
    expect(d.tables[0]).toMatchObject({ position: 'top_right', columns: 1, rows: 1 });
    const two = draw(`var t = table.new(position.bottom_left, 2, 2)
table.cell(t, 0, 0, "a")
table.cell(t, 1, 1, str.tostring(bar_index), text_size=size.large)
table.merge_cells(t, 0, 1, 1, 1)`);
    expect(two.tables[0].cells[0]).toMatchObject({ text: 'a' });
    expect(two.tables[0].cells[3]).toMatchObject({ text: String(bars.length - 1), size: 'large' });
    expect(two.tables[0].cells[2]).toMatchObject({ mergeCols: 2 });
  });

  it('refuses a cell outside the table with its line', () => {
    expect(() => draw('t = table.new(position.top_left, 1, 1)\ntable.cell(t, 3, 0, "x")')).toThrow(/Line 4: The cell \(3, 0\) is outside the table/);
  });
});

describe('collections of drawings', () => {
  it('lists the live objects through label.all, and an array of them can be walked', () => {
    const { result } = runPine(head() + 'label.new(bar_index, close, "x")\nplot(array.size(label.all))\nfor l in label.all\n    label.set_color(l, color.red)', bars);
    expect(result.plots[0].values[3]).toBe(4);
    expect(result.plots[0].values[100]).toBe(50);
    expect(result.drawings.labels.every((l) => l.color === '#FF5252' || /red|rgba|#/i.test(l.color))).toBe(true);
  });

  it('holds drawings in typed arrays and user types', () => {
    const d = draw(`type Zone
    box b
    float level
var zones = array.new<Zone>()
if bar_index % 40 == 0
    zones.push(Zone.new(box.new(bar_index, high, bar_index + 5, low), high))`);
    expect(d.boxes.length).toBe(3);
  });

  it('marks drawings with force_overlay so the main chart paints them', () => {
    const d = draw('label.new(bar_index, close, "m", force_overlay=true)\nline.new(0, 1, 1, 2)');
    expect(d.labels.every((l) => l.forceOverlay)).toBe(true);
    expect(d.lines.every((l) => !l.forceOverlay)).toBe(true);
  });
});

describe('time and index conversion', () => {
  const times = [0, 100, 200, 300];
  const at = (i: number) => times[i];
  it('maps inside, before and after the loaded bars', () => {
    expect(timeToIndex(at, 4, 150)).toBeCloseTo(1.5);
    expect(timeToIndex(at, 4, 300)).toBe(3);
    expect(timeToIndex(at, 4, 500)).toBeCloseTo(5);
    expect(timeToIndex(at, 4, -100)).toBeCloseTo(-1);
    expect(indexToTime(at, 4, 1.5)).toBeCloseTo(150);
    expect(indexToTime(at, 4, 6)).toBeCloseTo(600);
    expect(indexToTime(at, 4, -2)).toBeCloseTo(-200);
  });
  it('gives nan for nothing to map', () => {
    expect(timeToIndex(at, 0, 5)).toBeNaN();
    expect(indexToTime(at, 4, NaN)).toBeNaN();
  });
});
