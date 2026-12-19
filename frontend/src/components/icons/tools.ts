import {
  type Pt,
  type Spec,
  R,
  arc,
  circle,
  dot,
  ellipse,
  h,
  head,
  line,
  mid,
  node,
  poly,
  rect,
  rot,
  route,
  seg,
  solidHead,
  through,
  v,
} from './draw';

/** A small anchor on a dense path (the waves and patterns). */
const dots = (pts: Pt[]) => pts.map((p) => dot(p, 1.5)).join('');

/** The levels of a Fibonacci-like tool as lines across the box. */
const levels = (ys: number[], x0 = 5, x1 = 24) => ys.map((y) => h(y, x0, x1)).join('');

/** The three tines of a pitchfork: the median line and one line from each of the other anchors. */
function fork(a: Pt, b: Pt, c: Pt, start: Pt = a): Spec {
  const m = mid(b, c);
  const k = (m[1] - start[1]) / (m[0] - start[0]);
  const at = (p: Pt): Pt => [24, Math.round((p[1] + k * (24 - p[0])) * 10) / 10];
  return {
    s:
      seg(start, at(start), start === a ? R : 0, 0) +
      seg(b, at(b), R, 0) +
      seg(c, at(c), R, 0) +
      [a, b, c].map((p) => node(p)).join(''),
    d: seg(b, c, R, R),
  };
}

/** A candle (wick and body) centred on x. */
const candle = (x: number, top: number, bot: number, body0: number, body1: number) =>
  v(x, top, body0) + v(x, body1, bot) + rect(x - 2.5, body0, 5, body1 - body0);

/** Horizontal bars of a volume profile from `x`, one per entry (the lengths) starting at y. */
const profile = (x: number, y: number, lengths: number[], step = 4): string =>
  lengths.map((len, i) => rect(x, y + i * step, len, step - 1)).join('');

const tilt = (pts: Pt[], deg: number) => rot(pts, 14, 14, deg);

/** One icon per drawing tool of the left toolbar, keyed by the tool id. */
export const TOOL_ICONS: Record<string, Spec> = {
  // Lines
  segment: { s: route([[5, 23], [23, 5]]) },
  rayLine: { s: seg([5, 22], [24.5, 3.7], R, 0) + node([5, 22]) + node([13, 14.5]) },
  infoLine: { s: route([[5, 23], [23, 10]]) + rect(5.5, 3.5, 11, 6) + h(6.5, 8, 14) },
  straightLine: { s: through([[3, 25], [10, 18], [18, 10], [25, 3]]) },
  trendAngle: {
    s: route([[5, 22], [22, 8]]) + arc(5, 22, 12, 4, 36),
    d: h(22.5, 5, 24),
  },
  horizontalStraightLine: { s: through([[3, 14.5], [14.5, 14.5], [25, 14.5]]) },
  horizontalRayLine: { s: seg([6, 14.5], [25, 14.5], R, 0) + node([6, 14.5]) },
  verticalStraightLine: { s: through([[14.5, 3], [14.5, 14.5], [14.5, 25]]) },
  crossLine: {
    s: seg([3, 14.5], [14.5, 14.5], 0, R) + seg([14.5, 14.5], [25, 14.5], R, 0) +
      seg([14.5, 3], [14.5, 14.5], 0, R) + seg([14.5, 14.5], [14.5, 25], R, 0) + node([14.5, 14.5]),
  },

  // Channels
  parallelStraightLine: {
    s: seg([5, 15], [22, 5], R, R) + seg([5, 23], [22, 13], 0, R) + node([5, 15]) + node([22, 5]) + node([22, 13]),
    d: seg([5, 19], [22, 9], 0, 0),
    f: poly([5, 15], [22, 5], [22, 13], [5, 23]),
  },
  regressionTrend: {
    s: route([[5, 18.5], [23, 10.5]]) + seg([5, 12.5], [23, 4.5]) + seg([5, 24.5], [23, 16.5]),
    f: poly([5, 12.5], [23, 4.5], [23, 16.5], [5, 24.5]),
  },
  flatTopBottom: {
    s: h(5.5, 5, 23) + h(22.5, 5, 23) + route([[7, 19], [21, 9]]),
    f: rect(5, 5.5, 18, 17),
  },
  disjointChannel: {
    s: route([[4, 12], [16, 5]]) + route([[12, 23], [24, 16]]),
    f: poly([4, 12], [16, 5], [24, 16], [12, 23]),
  },

  // Pitchforks
  pitchfork: fork([4, 23], [9, 14], [12, 24]),
  schiffPitchfork: { ...fork([4, 24], [9, 11], [14, 24], [6.5, 17.5]), d: seg([4, 24], [6.5, 17.5], R, 0) },
  modifiedSchiffPitchfork: { ...fork([4, 23], [10, 9], [13, 24], [7, 23]), d: h(23.5, 6.5, 8) },
  insidePitchfork: {
    s: fork([4, 23], [9, 14], [12, 24]).s,
    d: seg([9, 14], [12, 24], R, R) + seg([4, 23], [24, 15.5]) + seg([9, 19], [24, 10.5]),
  },

  // Fibonacci
  fibonacciLine: { s: levels([5.5, 11.5, 17.5, 22.5]) + route([[7, 22.5], [21, 5.5]]) },
  fibExtension: {
    s: route([[5, 22], [11, 10], [15, 18]]) + levels([5.5], 13, 24) + levels([14.5], 17, 24) + levels([22.5], 17, 24),
  },
  fibChannel: {
    s: route([[5, 13], [23, 5]], [0, 1]) + seg([5, 18], [23, 10]) + seg([5, 24], [23, 16]) + node([5, 24]),
  },
  fibTimeZone: {
    s: [5.5, 8.5, 11.5, 16.5, 24.5].map((x) => v(x, 4, 24)).join(''),
    d: h(14.5, 5.5, 24.5),
  },
  fibSpeedResistanceFan: {
    s: ([[24, 5], [24, 10.5], [24, 16], [24, 21]] as Pt[]).map((p) => seg([5, 23], p, R, 0)).join('') + node([5, 23]) + v(24, 4, 24),
  },
  trendBasedFibTime: {
    s: route([[5, 22], [12, 9], [16, 16]]) + [16, 19.5, 24].map((x) => v(x, 4, 24)).join(''),
  },
  fibCircles: {
    s: circle(14, 14, 4) + circle(14, 14, 8) + circle(14, 14, 11.5) + seg([14, 14], [24, 4], 0, 0),
    f: circle(14, 14, 4),
  },
  fibSpiral: {
    s: 'M14 14a1.5 1.5 0 0 1 3 0a3.5 3.5 0 0 1-7 0a6 6 0 0 1 12 0a9.5 9.5 0 0 1-19 0',
  },
  fibSpeedResistanceArcs: {
    s: seg([5, 22], [23, 6], R, R) + node([5, 22]) + node([23, 6]) +
      arc(5, 22, 12, 8, 70) + arc(5, 22, 18, 12, 54) + arc(5, 22, 24, 18, 44),
  },
  fibWedge: {
    s: route([[5, 22], [22, 8]], [0]) + seg([5, 22], [24, 20], R, 0) + arc(5, 22, 13, 0, 36) + arc(5, 22, 18, 0, 28),
  },
  pitchfan: {
    s: seg([5, 22], [24, 5], R, 0) + seg([5, 22], [24, 12], R, 0) + seg([5, 22], [24, 18], R, 0) +
      node([5, 22]) + node([13, 8]) + seg([5, 22], [13, 8], R, R),
  },

  // Gann
  gannBox: {
    s: rect(5.5, 5.5, 17, 17) + seg([5.5, 5.5], [22.5, 22.5]) + seg([5.5, 22.5], [22.5, 5.5]) + h(14, 5.5, 22.5) + v(14, 5.5, 22.5),
  },
  gannSquareFixed: {
    s: rect(5.5, 5.5, 17, 17) + h(11, 5.5, 22.5) + h(17, 5.5, 22.5) + v(11, 5.5, 22.5) + v(17, 5.5, 22.5),
  },
  gannSquare: {
    s: route([[5.5, 5.5], [22.5, 22.5]], [0, 1]) + seg([5.5, 22.5], [22.5, 5.5], 0, 0) + h(5.5, 8, 22.5) + v(22.5, 8, 20) + h(22.5, 5.5, 20) + v(5.5, 8, 22.5),
  },
  gannFan: {
    s: ([[24, 4], [24, 9], [24, 14.5], [24, 20], [20, 24]] as Pt[]).map((p) => seg([5, 23], p, R, 0)).join('') + node([5, 23]),
  },

  // Chart patterns
  xabcdPattern: {
    s: route([[4, 17], [9, 6], [14, 17], [18, 9], [24, 21]], undefined, false, 1.8),
    d: seg([4, 17], [14, 17], 1.8, 1.8) + seg([14, 17], [24, 21], 1.8, 1.8),
  },
  cypherPattern: {
    s: route([[4, 20], [10, 8], [14, 16], [19, 4], [24, 19]], undefined, false, 1.8),
    f: poly([4, 20], [10, 8], [14, 16]),
  },
  headAndShoulders: {
    s: line([4, 20], [7, 13], [10, 17.5], [14, 6], [18, 17.5], [21, 13], [24, 20]) + dots([[7, 13], [14, 6], [21, 13]]),
    d: h(17.5, 4, 24),
  },
  abcdPattern: {
    s: route([[5, 21], [11, 7], [17, 16], [23, 4]]),
  },
  trianglePattern: {
    s: seg([5, 6], [24, 14.5]) + seg([5, 23], [24, 16.5]) + route([[5, 6], [5, 23]], [0, 1]) + node([13, 10.3]),
  },
  threeDrivesPattern: {
    s: route([[4, 22], [8, 13], [11, 17], [15, 9], [18, 13], [23, 4]], undefined, false, 1.8),
  },

  // Elliott waves
  elliottImpulse: {
    s: line([4, 23], [8, 12], [11, 17], [18, 4], [21, 12], [24, 8]) + dots([[4, 23], [8, 12], [11, 17], [18, 4], [21, 12], [24, 8]]),
  },
  elliottCorrection: {
    s: line([4, 5], [11, 19], [16, 11], [24, 24]) + dots([[4, 5], [11, 19], [16, 11], [24, 24]]),
  },
  elliottTriangle: {
    s: line([4, 7], [8, 21], [12, 10], [16, 19], [20, 12], [24, 17]) + dots([[4, 7], [8, 21], [12, 10], [16, 19], [20, 12], [24, 17]]),
  },
  elliottDoubleCombo: {
    s: line([4, 5], [9, 17], [13, 11], [18, 23], [22, 16], [25, 21]) + dots([[4, 5], [9, 17], [13, 11], [18, 23], [22, 16]]),
  },
  elliottTripleCombo: {
    s: line([4, 4], [7, 12], [10, 8], [14, 18], [17, 13], [21, 24], [24, 18]) + dots([[4, 4], [7, 12], [10, 8], [14, 18], [17, 13], [21, 24]]),
  },

  // Cycles
  cyclicLines: {
    s: [5.5, 11.5, 17.5, 23.5].map((x) => v(x, 4, 24)).join(''),
    d: h(14.5, 5.5, 23.5),
  },
  timeCycles: {
    s: 'M4 20a5 5 0 0 1 10 0a5 5 0 0 1 10 0',
    d: h(20.5, 4, 24),
  },
  sineLine: {
    s: 'M4 14C7 4 11 4 14 14S21 24 24 14',
    d: h(14.5, 4, 24),
  },

  // Forecasting
  riskRewardLong: {
    s: rect(6.5, 5.5, 15, 17) + h(14.5, 6.5, 21.5) + node([6.5, 14.5], 2),
    f: rect(6.5, 5.5, 15, 9),
  },
  riskRewardShort: {
    s: rect(6.5, 5.5, 15, 17) + h(13.5, 6.5, 21.5) + node([6.5, 13.5], 2),
    f: rect(6.5, 13.5, 15, 9),
  },
  forecastLine: {
    s: route([[5, 21], [13, 14]]) + head([24, 5], [18, 10.5]),
    d: seg([13, 14], [24, 5], R, 0),
  },
  barsPattern: {
    s: v(7.5, 8, 21) + h(11.5, 5, 7.5) + h(18.5, 7.5, 10) + v(14.5, 5, 18) + h(8.5, 12, 14.5) + h(14.5, 14.5, 17) +
      v(21.5, 10, 23) + h(13.5, 19, 21.5) + h(20.5, 21.5, 24),
  },
  ghostFeed: {
    s: candle(8, 5, 23, 9, 18),
    d: candle(19, 8, 24, 12, 20),
  },
  sectorTool: {
    s: 'M6.5 22.5V6.5a16 16 0 0 1 16 16z',
    f: 'M6.5 22.5V6.5a16 16 0 0 1 16 16z',
  },

  // Volume based
  anchoredVwap: {
    s: 'M7.5 20C10 20 11 10 15 13S20 9 24 7' + node([5, 20]),
  },
  fixedRangeVolumeProfile: {
    s: v(5.5, 3, 25) + v(23.5, 3, 25) + profile(5.5, 5, [7, 11, 15, 10, 6]),
    f: profile(5.5, 5, [7, 11, 15, 10, 6]),
  },
  anchoredVolumeProfile: {
    s: v(5.5, 3, 25) + profile(5.5, 5, [7, 11, 15, 10, 6]) + node([5.5, 14.5], 2),
    f: profile(5.5, 5, [7, 11, 15, 10, 6]),
  },

  // Measurers
  priceRange: {
    s: v(14.5, 6, 22) + h(5.5, 8, 21) + h(22.5, 8, 21) + head([14.5, 5.5], [14.5, 11]) + head([14.5, 22.5], [14.5, 17]),
  },
  dateRange: {
    s: h(14.5, 6, 22) + v(5.5, 8, 21) + v(22.5, 8, 21) + head([5.5, 14.5], [11, 14.5]) + head([22.5, 14.5], [17, 14.5]),
  },
  rulerMeasure: {
    s: h(13.5, 6, 22) + v(14.5, 6, 22) + head([5.5, 13.5], [10, 13.5]) + head([22.5, 13.5], [18, 13.5]) +
      head([14.5, 5.5], [14.5, 10]) + head([14.5, 22.5], [14.5, 18]),
    d: rect(5.5, 5.5, 17, 17),
    f: rect(5.5, 5.5, 17, 17),
  },

  // Brushes
  brushTool: {
    s: 'M22.5 4.5l-9 9M13.5 13.5c-3-1-5.5 1-5.5 3.5c0 2-1.5 3-3.5 3.5c4 1.5 9 .5 9-4.5c0-1-.3-1.8-.8-2.4',
  },
  highlighterTool: {
    s: poly([15, 5], [23, 13], [13.5, 22.5], [8.5, 22.5], [5.5, 19.5], [5.5, 14.5]) + seg([10, 10], [18, 18]) + h(24.5, 5, 14),
    f: poly([15, 5], [23, 13], [13.5, 22.5], [8.5, 22.5], [5.5, 19.5], [5.5, 14.5]),
  },

  // Arrows
  arrowMarker: {
    s: poly(...tilt([[5, 12], [14, 12], [14, 8], [23, 14], [14, 20], [14, 16], [5, 16]], -45)),
    f: poly(...tilt([[5, 12], [14, 12], [14, 8], [23, 14], [14, 20], [14, 16], [5, 16]], -45)),
  },
  arrowLine: {
    s: seg([5, 23], [22, 6], R, 0) + node([5, 23]) + head([24, 4], [18, 10], 6, 30),
  },
  arrowMarkUp: {
    s: poly([14, 4], [23, 14], [17.5, 14], [17.5, 24], [10.5, 24], [10.5, 14], [5, 14]),
    f: poly([14, 4], [23, 14], [17.5, 14], [17.5, 24], [10.5, 24], [10.5, 14], [5, 14]),
  },
  arrowMarkDown: {
    s: poly([14, 24], [23, 14], [17.5, 14], [17.5, 4], [10.5, 4], [10.5, 14], [5, 14]),
    f: poly([14, 24], [23, 14], [17.5, 14], [17.5, 4], [10.5, 4], [10.5, 14], [5, 14]),
  },

  // Shapes
  rectBox: {
    s: route([[5.5, 7.5], [22.5, 7.5], [22.5, 20.5], [5.5, 20.5]], [0, 2], true),
    f: rect(5.5, 7.5, 17, 13),
  },
  rotatedRectangle: {
    s: route(tilt([[5, 9], [23, 9], [23, 19], [5, 19]], -30), [0, 1, 2], true),
    f: poly(...tilt([[5, 9], [23, 9], [23, 19], [5, 19]], -30)),
  },
  pathTool: {
    s: route([[5, 21], [10, 8], [17, 16]], [0, 1, 2]) + seg([17, 16], [23, 6], R, 0) + head([23, 6], [20, 11], 5, 30),
  },
  circleShape: {
    s: circle(14, 14, 9) + seg([14, 14], [23, 14], R, 0) + node([14, 14]),
    f: circle(14, 14, 9),
  },
  ellipseShape: {
    s: ellipse(14, 14, 10, 6.5) + node([14, 14], 2),
    f: ellipse(14, 14, 10, 6.5),
  },
  polylineShape: {
    s: route([[5, 20], [9, 7], [18, 11], [23, 22]], undefined, true),
    f: poly([5, 20], [9, 7], [18, 11], [23, 22]),
  },
  triangleShape: {
    s: route([[14, 5.5], [23, 22.5], [5, 22.5]], [0, 1, 2], true),
    f: poly([14, 5.5], [23, 22.5], [5, 22.5]),
  },
  arcShape: {
    s: 'M6 18C6 8 22 8 22 18' + node([6, 21]) + node([22, 21]),
  },
  curveShape: {
    s: 'M7.5 21C14 21 14 7 20.5 7' + node([5, 21]) + node([23, 7]),
  },
  doubleCurveShape: {
    s: 'M7.5 21C11 21 11 14 14 14S17 7 20.5 7' + node([5, 21]) + node([23, 7]),
    k: dot([14, 14], 1.6),
  },

  // Text and notes
  textNote: { s: h(6.5, 7, 21) + v(14, 6.5, 22.5) + h(22.5, 10.5, 17.5) },
  anchoredNote: {
    s: rect(6.5, 4.5, 15, 13) + h(9.5, 10, 18) + h(13.5, 10, 15) + v(14, 17.5, 21) + circle(14, 23, 1.6),
  },
  priceNote: {
    s: line([5, 14.5], [10, 8.5], [23, 8.5], [23, 20.5], [10, 20.5], [5, 14.5]) + h(12.5, 13, 20) + h(16.5, 13, 18),
  },
  pinMarker: {
    s: 'M14 24c-5-5.5-7.5-9-7.5-12.5a7.5 7.5 0 0 1 15 0c0 3.5-2.5 7-7.5 12.5z' + circle(14, 11.5, 2.5),
  },
  chartTable: {
    s: rect(5.5, 6.5, 17, 15) + h(11.5, 5.5, 22.5) + h(16.5, 5.5, 22.5) + v(11.5, 6.5, 21.5),
  },
  simpleAnnotation: {
    s: line([5.5, 6.5], [22.5, 6.5], [22.5, 18.5], [14.5, 18.5], [10.5, 22.5], [10.5, 18.5], [5.5, 18.5]) + 'z' + h(10.5, 9, 19) + h(14.5, 9, 15),
  },
  commentBubble: {
    s: 'M6 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.5 4.5V18H8a2 2 0 0 1-2-2z',
  },
  simpleTag: {
    s: poly([5, 14], [14, 5], [23, 5], [23, 14], [14, 23]) + circle(18.5, 9.5, 1.6),
  },
  signpostMarker: {
    s: v(9.5, 4, 24) + poly([9.5, 6.5], [22, 6.5], [24.5, 10], [22, 13.5], [9.5, 13.5]) + h(17.5, 5, 14),
  },
  flagMarker: {
    s: v(7.5, 4, 24) + poly([7.5, 5.5], [21.5, 5.5], [18, 10.5], [21.5, 15.5], [7.5, 15.5]),
    f: poly([7.5, 5.5], [21.5, 5.5], [18, 10.5], [21.5, 15.5], [7.5, 15.5]),
  },

  // Content
  chartImage: {
    s: rect(5.5, 6.5, 17, 15) + 'M5.5 18l4.5-5 4 4 3-3 5.5 5' + circle(10, 10.5, 1.5),
  },
  socialPostTag: {
    s: rect(5.5, 5.5, 17, 17) + circle(10.5, 11, 2) + h(10, 15, 20) + h(13, 15, 20) + h(18, 8.5, 19.5),
  },
  tradingIdeaTag: {
    s: 'M14 4.5a6.5 6.5 0 0 0-3.5 12c.6.5 1 1.3 1 2.1V20h5v-1.4c0-.8.4-1.6 1-2.1A6.5 6.5 0 0 0 14 4.5z' + h(22.5, 11.5, 16.5),
  },

  // Others used by the favourites bar
  priceLine: { s: seg([4, 14.5], [15, 14.5]) + line([15, 14.5], [18, 9.5], [24.5, 9.5], [24.5, 19.5], [18, 19.5], [15, 14.5]) },
  iconStamp: { s: circle(14, 14, 9.5) + 'M9.5 16.5c1 2 2.6 3 4.5 3s3.5-1 4.5-3', k: dot([10.8, 11.5], 1.2) + dot([17.2, 11.5], 1.2) },

  // Cursors
  cursorCross: {
    s: seg([14.5, 4], [14.5, 11.5]) + seg([14.5, 17.5], [14.5, 25]) + seg([4, 14.5], [11.5, 14.5]) + seg([17.5, 14.5], [25, 14.5]),
    k: dot([14.5, 14.5], 1.2),
  },
  cursorDot: { s: circle(14, 14, 4), k: circle(14, 14, 4) },
  cursorArrow: {
    s: poly([8, 5], [8, 21], [12, 17.5], [15, 24], [17.5, 23], [14.5, 16.5], [20, 16]),
  },
};
