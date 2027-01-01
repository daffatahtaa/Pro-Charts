import { type Spec, circle, dot, h, poly, rect, seg, v } from './draw';

/** Short strokes around a centre, like the rays of a sun or the teeth of a gear. */
const spokes = (cx: number, cy: number, r0: number, r1: number, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n;
    return seg([cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)], [cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)]);
  }).join('');

/** A cog: a ring with `n` square teeth. */
function cog(cx: number, cy: number, r0: number, r1: number, n: number): string {
  const p = (r: number, a: number) =>
    `${Math.round((cx + r * Math.cos(a)) * 100) / 100} ${Math.round((cy + r * Math.sin(a)) * 100) / 100}`;
  const step = (2 * Math.PI) / n;
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * step;
    pts.push(p(r0, a - step * 0.3), p(r1, a - step * 0.17), p(r1, a + step * 0.17), p(r0, a + step * 0.3));
  }
  return 'M' + pts.join('L') + 'z';
}

const dots = (...pts: [number, number][]) => pts.map((p) => dot(p, 1.3)).join('');
const folder =
  'M4.5 8A1.5 1.5 0 0 1 6 6.5h4.5l2 2.5H22a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 20.5z';
const bell = 'M7 19v-6a7 7 0 0 1 14 0v6l1.5 2h-17z';
const speaker = 'M5.5 11.5h4l5-4v13l-5-4h-4z';
const wifi = 'M4.5 12a13 13 0 0 1 19 0M8 15.5a8 8 0 0 1 12 0M11.5 19a3.5 3.5 0 0 1 5 0';
const pencil = 'M6 22l1-5L19 5l4 4L11 21zM16.5 7.5l4 4';
const shield = 'M14 4.5l8 3v6.5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V7.5z';
const eye = 'M3.5 14S8 7 14 7s10.5 7 10.5 7S20 21 14 21 3.5 14 3.5 14z';
const candle = (x: number, top: number, bot: number, b0: number, b1: number) =>
  v(x, top, b0) + v(x, b1, bot) + rect(x - 2.5, b0, 5, b1 - b0);

/**
 * The small icons of the interface (buttons, menus, dialogs), drawn on the same 28 grid as the
 * drawing tools. The names are the ones the screens already use.
 */
export const GLYPHS = {
  X: { s: 'M7.5 7.5l13 13M20.5 7.5l-13 13' },
  Plus: { s: 'M14 6v16M6 14h16' },
  Minus: { s: 'M6 14h16' },
  Check: { s: 'M6 14.5l5.5 5.5L22 8.5' },
  Search: { s: circle(12.5, 12.5, 6.5) + 'M17.5 17.5L23 23' },
  ChevronDown: { s: 'M7 11l7 7 7-7' },
  ChevronUp: { s: 'M7 17l7-7 7 7' },
  ChevronRight: { s: 'M11 7l7 7-7 7' },
  ChevronLeft: { s: 'M17 7l-7 7 7 7' },
  ChevronsDown: { s: 'M8 7l6 6 6-6M8 14l6 6 6-6' },
  ChevronsUp: { s: 'M8 14l6-6 6 6M8 21l6-6 6 6' },
  ChevronsRight: { s: 'M7 8l6 6-6 6M14 8l6 6-6 6' },
  /** The small solid arrow that opens the list of a group of tools. */
  GroupArrow: { k: poly([9, 7], [19, 14], [9, 21]) },
  RotateCcw: { s: 'M6.5 14a7.5 7.5 0 1 0 2.2-5.3M6 5.5v5.2h5.2' },
  RefreshCw: { s: 'M21.5 12a7.5 7.5 0 0 0-13-3.5L6 11M6 5.5V11h5.5M6.5 16a7.5 7.5 0 0 0 13 3.5L22 17M22 22.5V17h-5.5' },
  Trash2: { s: 'M6 8h16M11 8V5.5h6V8M8 8l1 14.5h10L20 8M12.5 12v7M15.5 12v7' },
  Eye: { s: eye + circle(14, 14, 3.2) },
  EyeOff: { s: eye + circle(14, 14, 3.2) + 'M5 5l18 18' },
  Calendar: { s: rect(5.5, 6.5, 17, 16) + h(11.5, 5.5, 22.5) + 'M10 4.5v4M18 4.5v4' },
  Settings: { s: cog(14, 14, 8, 10.6, 8) + circle(14, 14, 3) },
  Bell: { s: bell + 'M11.5 23.5a2.5 2.5 0 0 0 5 0' },
  BellPlus: { s: 'M6 20v-5.5a6.5 6.5 0 0 1 9-6M6 20h-1l1.5 2h13l1.5-2h-1M11.5 23.5a2.5 2.5 0 0 0 5 0M21 4.5v7M17.5 8h7' },
  AlarmClockPlus: { s: circle(13, 15.5, 7.5) + 'M13 11.5v4.5l3 1.5M5.5 8.5l3-3M20.5 8.5L19 7M22.5 3.5v5M20 6h5' },
  BarChart3: { s: rect(5.5, 13.5, 4, 9) + rect(12, 6.5, 4, 16) + rect(18.5, 16.5, 4, 6) },
  Clock: { s: circle(14, 14, 9) + 'M14 8.5V14l3.5 2.5' },
  AlertTriangle: { s: 'M14 5l10 17.5H4z' + 'M14 12v5', k: dot([14, 19.8], 1.1) },
  AlertCircle: { s: circle(14, 14, 9) + 'M14 9v6', k: dot([14, 18.5], 1.1) },
  Info: { s: circle(14, 14, 9) + 'M14 13v6', k: dot([14, 9.5], 1.1) },
  CheckCircle2: { s: circle(14, 14, 9) + 'M9.5 14.5l3.2 3.2 6-6.5' },
  Lock: { s: rect(6.5, 12.5, 15, 10) + 'M9.5 12.5v-3a4.5 4.5 0 0 1 9 0v3', k: dot([14, 17.5], 1.3) },
  Unlock: { s: rect(6.5, 12.5, 15, 10) + 'M9.5 12.5v-3a4.5 4.5 0 0 1 8.7-1.6', k: dot([14, 17.5], 1.3) },
  Layers: { s: 'M14 5l10 5.5-10 5.5L4 10.5zM4 15.5l10 5.5 10-5.5' },
  Newspaper: { s: 'M5.5 6.5h13v15h-13zM18.5 10.5h4v9a2 2 0 0 1-2 2M8.5 10h7M8.5 13.5h7M8.5 17h4' },
  BookOpen: { s: 'M14 8c-2-2-5-2.5-9-2v14c4-.5 7 0 9 2 2-2 5-2.5 9-2V6c-4-.5-7 0-9 2zM14 8v14' },
  Copy: { s: rect(9.5, 9.5, 13, 13) + 'M6 18.5V6h12.5' },
  Folder: { s: folder },
  FolderPlus: { s: folder + 'M14 12.5v6M11 15.5h6' },
  FolderMinus: { s: folder + 'M11 15.5h6' },
  ExternalLink: { s: 'M12.5 7H7a1.5 1.5 0 0 0-1.5 1.5v12A1.5 1.5 0 0 0 7 22h12a1.5 1.5 0 0 0 1.5-1.5V15M15 5.5h7.5V13M22.5 5.5L13 15' },
  TrendingUp: { s: 'M4.5 20l7-7 4 4 8-8.5M17.5 8.5h6v6' },
  Star: { s: 'M14 4.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L14 19.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z' },
  Volume2: { s: speaker + 'M18 10.5a5 5 0 0 1 0 7M20.5 7.5a9 9 0 0 1 0 13' },
  VolumeX: { s: speaker + 'M18.5 11.5l5 5M23.5 11.5l-5 5' },
  Camera: { s: 'M4.5 10.5h4l1.5-3h8l1.5 3h4v12h-19z' + circle(14, 16, 3.8) },
  Minimize: { s: 'M10 5v5H5M18 5v5h5M10 23v-5H5M18 23v-5h5' },
  Maximize: { s: 'M5 10V5h5M18 5h5v5M5 18v5h5M23 18v5h-5' },
  UserCheck: { s: circle(11, 10, 4) + 'M4.5 23c0-4 3-6.5 6.5-6.5s6.5 2.5 6.5 6.5M18 14.5l2.5 2.5 4.5-4.5' },
  Sparkles: { s: 'M12 5l1.8 5.2L19 12l-5.2 1.8L12 19l-1.8-5.2L5 12l5.2-1.8zM21 5v4M19 7h4' },
  Loader2: { s: 'M14 5.5a8.5 8.5 0 1 0 8.5 8.5' },
  Crosshair: { s: circle(14, 14, 8) + 'M14 3.5v6M14 18.5v6M3.5 14h6M18.5 14h6' },
  Download: { s: 'M14 5.5v12M9 12.5l5 5 5-5M5.5 22.5h17' },
  BookmarkPlus: { s: 'M8.5 5.5h11a1 1 0 0 1 1 1V23L14 18.5 7.5 23V6.5a1 1 0 0 1 1-1zM14 9v6M11 12h6' },
  Zap: { s: 'M16 4.5L7 16h6.5L12 23.5 21 12h-6.5z' },
  Sliders: { s: 'M8 5v18M14 5v18M20 5v18M5.5 10h5M11.5 18h5M17.5 8h5' },
  SlidersHorizontal: { s: 'M5 9h3M12 9h11M5 14h11M20 14h3M5 19h3M12 19h11' + circle(10, 9, 2) + circle(18, 14, 2) + circle(10, 19, 2) },
  Pencil: { s: pencil },
  MoreHorizontal: { k: dots([7, 14], [14, 14], [21, 14]) },
  Edit3: { s: pencil + 'M5.5 24.5h17' },
  GripVertical: { k: dots([11, 8], [17, 8], [11, 14], [17, 14], [11, 20], [17, 20]) },
  GripHorizontal: { k: dots([8, 11], [8, 17], [14, 11], [14, 17], [20, 11], [20, 17]) },
  Ruler: { s: poly([4.5, 18], [17, 5.5], [22.5, 11], [10, 23.5]) + 'M8.5 14.5l2.5 2.5M11.5 11.5l2.5 2.5M14.5 8.5l2.5 2.5' },
  Code2: { s: 'M10 8l-6 6 6 6M18 8l6 6-6 6' },
  Play: { s: poly([9, 6], [22, 14], [9, 22]) },
  Pause: { s: rect(8.5, 6.5, 4, 15) + rect(15.5, 6.5, 4, 15) },
  StepForward: { s: poly([8, 6.5], [19, 14], [8, 21.5]) + v(21.5, 6.5, 21.5) },
  StepBack: { s: poly([20, 6.5], [9, 14], [20, 21.5]) + v(6.5, 6.5, 21.5) },
  Rewind: { s: poly([14, 7], [4.5, 14], [14, 21]) + poly([23.5, 7], [14, 14], [23.5, 21]) },
  Flag: { s: 'M7 24V5M7 6.5h13l-3 5 3 5H7' },
  List: { s: 'M10 8h13M10 14h13M10 20h13', k: dots([5.5, 8], [5.5, 14], [5.5, 20]) },
  Database: { s: 'M5.5 8.5c0-2 3.8-3.5 8.5-3.5s8.5 1.5 8.5 3.5-3.8 3.5-8.5 3.5-8.5-1.5-8.5-3.5zM5.5 8.5v11c0 2 3.8 3.5 8.5 3.5s8.5-1.5 8.5-3.5v-11M5.5 14c0 2 3.8 3.5 8.5 3.5s8.5-1.5 8.5-3.5' },
  KeyRound: { s: circle(9.5, 17.5, 4.5) + 'M13 14.5L23 4.5M19.5 8l3 3M17 10.5l2 2' },
  Server: { s: rect(5.5, 6.5, 17, 6) + rect(5.5, 15.5, 17, 6), k: dots([9, 9.5], [9, 18.5]) },
  Shield: { s: shield },
  ShieldCheck: { s: shield + 'M10.5 14l2.8 2.8 5-5.3' },
  Laptop: { s: rect(7, 7.5, 14, 10) + 'M4.5 21h19l-1.5-3.5H6z' },
  Trophy: { s: 'M9 5.5h10v6a5 5 0 0 1-10 0zM9 8H5.5v1.5A3.5 3.5 0 0 0 9 13M19 8h3.5v1.5A3.5 3.5 0 0 1 19 13M14 16.5V20M10 23.5h8M11 20h6' },
  History: { s: 'M6 14a8 8 0 1 0 2.5-5.8M5 5v5h5M14 9.5V14l3 2' },
  Scissors: { s: circle(8.5, 20, 2.5) + circle(19.5, 20, 2.5) + 'M10.5 18.2L20.5 5M17.5 18.2L7.5 5' },
  Pin: { s: 'M16 5l7 7-2 2-1.5-.5-3.5 3.5.5 3.5-1.5 1.5-8-8 1.5-1.5 3.5.5 3.5-3.5-.5-1.5zM10 18l-5 5' },
  Tag: { s: 'M4.5 14.5V6.5h8l11 11-8 8z' + circle(9, 11, 1.4) },
  Palette: { s: 'M14 4.5a9.5 9.5 0 1 0 0 19c1.7 0 2.5-1.2 2-2.5-.5-1.3.4-2.5 1.8-2.5h2.2a3.5 3.5 0 0 0 3.5-3.5C23.5 8.5 19.4 4.5 14 4.5z', k: dots([9.5, 13], [13, 8.5], [18.5, 9.5]) },
  Square: { s: rect(6.5, 6.5, 15, 15) },
  ArrowUpRight: { s: 'M8 20L20 8M10 8h10v10' },
  ArrowDownRight: { s: 'M8 8l12 12M20 10v10H10' },
  MoveUpRight: { s: 'M9 19l10-10M12 9h7v7' },
  Type: { s: 'M7 7V5.5h14V7M14 5.5v17M10.5 22.5h7' },
  SeparatorVertical: { s: 'M14 5v18M8.5 10l-4 4 4 4M19.5 10l4 4-4 4' },
  GitCommitHorizontal: { s: 'M4.5 14h6.5M17 14h6.5' + circle(14, 14, 3) },
  ArrowUpDown: { s: 'M9.5 5.5v17M5.5 9.5l4-4 4 4M18.5 22.5v-17M14.5 18.5l4 4 4-4' },
  Magnet: { s: 'M7 5.5v9a7 7 0 0 0 14 0v-9h-4.5v9a2.5 2.5 0 0 1-5 0v-9zM7 10h4.5M16.5 10H21' },
  PenTool: { s: 'M6 23l1.5-6.5L18 6l4 4-10.5 10.5zM7.5 16.5l4 4M18 6l4 4' + circle(12, 16, 1.5) },
  Heart: { s: 'M14 23S4.5 17 4.5 10.8A5 5 0 0 1 14 8.3a5 5 0 0 1 9.5 2.5C23.5 17 14 23 14 23z' },
  ZoomIn: { s: circle(12, 12, 7) + 'M17.5 17.5L23 23M9 12h6M12 9v6' },
  Dices: { s: rect(5.5, 5.5, 17, 17), k: dots([10, 10], [14, 14], [18, 18], [10, 18], [18, 10]) },
  FlaskConical: { s: 'M11 5.5h6M12 5.5v6.5L5.5 22a1.5 1.5 0 0 0 1.3 2h14.4a1.5 1.5 0 0 0 1.3-2L16 12V5.5M9.5 17.5h9' },
  Link2: { s: 'M12 9H9.5a5 5 0 0 0 0 10H12M16 9h2.5a5 5 0 0 1 0 10H16M10 14h8' },
  Moon: { s: 'M21.5 16A9 9 0 1 1 12 6.5 7 7 0 0 0 21.5 16z' },
  Sun: { s: circle(14, 14, 4.5) + spokes(14, 14, 7.6, 10.8, 8) },
  Waves: { s: 'M4.5 10q2.4-3 4.75 0t4.75 0 4.75 0 4.75 0M4.5 15q2.4-3 4.75 0t4.75 0 4.75 0 4.75 0M4.5 20q2.4-3 4.75 0t4.75 0 4.75 0 4.75 0' },
  PanelRight: { s: rect(5.5, 6.5, 17, 15) + v(17, 6.5, 21.5) },
  Wifi: { s: wifi, k: dot([14, 22.2], 1.2) },
  WifiOff: { s: wifi + 'M5 5l18 18', k: dot([14, 22.2], 1.2) },
  CandlestickChart: { s: candle(8.5, 5, 23, 9, 18) + candle(19.5, 4, 21, 7, 15) },
  LineChart: { s: 'M5.5 5v17.5H23M8.5 18l4.5-5 3.5 3 6-7' },
  Monitor: { s: rect(5, 6.5, 18, 12) + 'M10.5 22.5h7M14 18.5v4' },
  LayoutGrid: { s: rect(5.5, 5.5, 7, 7) + rect(15.5, 5.5, 7, 7) + rect(5.5, 15.5, 7, 7) + rect(15.5, 15.5, 7, 7) },
  Undo2: { s: 'M10.5 7.5l-5 5 5 5M5.5 12.5H17a5 5 0 0 1 0 10h-3' },
  Redo2: { s: 'M17.5 7.5l5 5-5 5M22.5 12.5H11a5 5 0 0 0 0 10h3' },
  Save: { s: 'M6 5.5h13l3.5 3.5v13.5H6zM9.5 5.5v6h8v-6M9.5 22.5v-7h9v7' },
  FileText: { s: 'M8 4.5h8.5l5 5V23.5H8zM16.5 4.5v5h5M11 14h7M11 18h7' },
} satisfies Record<string, Spec>;

export type GlyphName = keyof typeof GLYPHS;
