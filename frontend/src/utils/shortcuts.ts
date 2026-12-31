/**
 * Every keyboard shortcut of the app, in one place. The chart panes and the global handler look keys up
 * here, and the shortcuts dialog and the button tooltips are written from the same list.
 *
 * Keys are matched on `e.code` (the physical key): on a Mac, Option changes `e.key` (Option+H types a
 * different character), so `e.key` cannot be trusted for Alt shortcuts.
 */
export interface Shortcut {
  id: string;
  label: string;
  group: string;
  /** `KeyboardEvent.code` of the key, e.g. 'KeyH' or 'ArrowLeft' */
  code: string;
  /** Ctrl on Windows and Linux, Cmd on a Mac */
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  /** Another way to press the same thing (redo is Ctrl+Y and Ctrl+Shift+Z) */
  also?: Array<Pick<Shortcut, 'code' | 'ctrl' | 'alt' | 'shift'>>;
}

export const SHORTCUTS: Shortcut[] = [
  { id: 'tool.trendline', label: 'Trend line', group: 'Drawing', code: 'KeyT', alt: true },
  { id: 'tool.horizontal', label: 'Horizontal line', group: 'Drawing', code: 'KeyH', alt: true },
  { id: 'tool.horizontalRay', label: 'Horizontal ray', group: 'Drawing', code: 'KeyJ', alt: true },
  { id: 'tool.vertical', label: 'Vertical line', group: 'Drawing', code: 'KeyV', alt: true },
  { id: 'tool.cross', label: 'Cross line', group: 'Drawing', code: 'KeyC', alt: true },
  { id: 'tool.fib', label: 'Fib retracement', group: 'Drawing', code: 'KeyF', alt: true },
  { id: 'tool.rect', label: 'Rectangle', group: 'Drawing', code: 'KeyR', alt: true, shift: true },
  { id: 'edit.copy', label: 'Copy the selected drawing', group: 'Drawing', code: 'KeyC', ctrl: true },
  { id: 'edit.paste', label: 'Paste the drawing (into any pane)', group: 'Drawing', code: 'KeyV', ctrl: true },
  { id: 'edit.delete', label: 'Delete the selected drawing, or the measure', group: 'Drawing', code: 'Delete' },
  {
    id: 'edit.undo',
    label: 'Undo',
    group: 'Drawing',
    code: 'KeyZ',
    ctrl: true,
  },
  {
    id: 'edit.redo',
    label: 'Redo',
    group: 'Drawing',
    code: 'KeyY',
    ctrl: true,
    also: [{ code: 'KeyZ', ctrl: true, shift: true }],
  },
  { id: 'tool.cancel', label: 'Cancel the tool, close a menu, clear the measure', group: 'Drawing', code: 'Escape' },

  { id: 'scale.invert', label: 'Invert the price scale', group: 'Chart', code: 'KeyI', alt: true },
  { id: 'scale.log', label: 'Logarithmic price scale', group: 'Chart', code: 'KeyL', alt: true },
  { id: 'scale.percent', label: 'Percent price scale', group: 'Chart', code: 'KeyP', alt: true },
  { id: 'view.reset', label: 'Reset the chart view', group: 'Chart', code: 'KeyR', alt: true },
  { id: 'view.goto', label: 'Go to a date', group: 'Chart', code: 'KeyG', alt: true },
  {
    id: 'pan.left',
    label: 'Move back one bar (Shift: ten)',
    group: 'Chart',
    code: 'ArrowLeft',
    also: [{ code: 'ArrowLeft', shift: true }],
  },
  {
    id: 'pan.right',
    label: 'Move forward one bar (Shift: ten)',
    group: 'Chart',
    code: 'ArrowRight',
    also: [{ code: 'ArrowRight', shift: true }],
  },
  { id: 'alert.cursor', label: 'Add an alert at the cursor price', group: 'Chart', code: 'KeyA', alt: true },
  { id: 'watchlist.add', label: 'Add this symbol to the watchlist', group: 'Chart', code: 'KeyW', alt: true },

  { id: 'order.ticket', label: 'Order ticket at the cursor price', group: 'Trading', code: 'KeyT', shift: true },
  { id: 'order.sellLimit', label: 'Pending sell at the cursor price', group: 'Trading', code: 'KeyS', alt: true, shift: true },
  { id: 'order.buyLimit', label: 'Pending buy at the cursor price', group: 'Trading', code: 'KeyB', alt: true, shift: true },

  { id: 'search.quick', label: 'Quick search', group: 'General', code: 'KeyK', ctrl: true },
  { id: 'view.fullscreen', label: 'Full screen chart', group: 'General', code: 'KeyF', shift: true },
  { id: 'snapshot.link', label: 'Copy a link to a snapshot', group: 'General', code: 'KeyS', alt: true },
  { id: 'snapshot.copy', label: 'Copy a snapshot image', group: 'General', code: 'KeyS', ctrl: true, shift: true },
  { id: 'snapshot.download', label: 'Download a snapshot', group: 'General', code: 'KeyS', ctrl: true, alt: true },
  { id: 'help.shortcuts', label: 'Keyboard shortcuts', group: 'General', code: 'Slash', shift: true },
];

/** What the mouse does on the chart, for the shortcuts dialog. */
export const GESTURES: Array<{ label: string; keys: string }> = [
  { label: 'Zoom', keys: 'Scroll' },
  { label: 'Move the chart', keys: 'Drag' },
  { label: 'Quick measure', keys: 'Shift + click, click' },
  { label: 'Fit the price range', keys: 'Double-click the price scale' },
  { label: 'Reset the zoom', keys: 'Double-click the time scale' },
  { label: 'Maximize or restore a pane', keys: 'Double-click its number' },
];

/** Alt+1 to Alt+9 pick a pane. They are matched by the pane handler, so they are listed apart. */
export const PANE_SHORTCUT_LABEL = 'Focus pane 1 to 9 (in a multi-chart layout)';

type Combo = Pick<Shortcut, 'code' | 'ctrl' | 'alt' | 'shift'>;
type KeyLike = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

const same = (c: Combo, e: KeyLike) =>
  e.code === c.code &&
  (e.ctrlKey || e.metaKey) === !!c.ctrl &&
  e.altKey === !!c.alt &&
  e.shiftKey === !!c.shift;

/** The id of the shortcut a key press is, or null. Modifiers must match exactly. */
export function matchShortcut(e: KeyLike): string | null {
  for (const s of SHORTCUTS) {
    if (same(s, e) || s.also?.some((a) => same(a, e))) return s.id;
  }
  return null;
}

const CODE_NAMES: Record<string, string> = {
  Slash: '?',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
  Delete: 'Del',
};

export const isMac = (): boolean => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function keyName(code: string): string {
  if (CODE_NAMES[code]) return CODE_NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

/** "Alt+H" on Windows and Linux, "⌥H" on a Mac. */
export function formatCombo(c: Combo, mac = isMac()): string {
  const key = keyName(c.code);
  if (mac) return `${c.ctrl ? '⌘' : ''}${c.alt ? '⌥' : ''}${c.shift ? '⇧' : ''}${key}`;
  return [c.ctrl && 'Ctrl', c.alt && 'Alt', c.shift && 'Shift', key].filter(Boolean).join('+');
}

export function shortcutFor(id: string): Shortcut | undefined {
  return SHORTCUTS.find((s) => s.id === id);
}

/** The keys of a shortcut as written on a button or in a menu: "Alt+H", or nothing for an unknown id. */
export function shortcutLabel(id: string, mac = isMac()): string {
  const s = shortcutFor(id);
  return s ? formatCombo(s, mac) : '';
}

/** The text to add to a tooltip: " (Alt+H)", or nothing when there is no such shortcut. */
export function shortcutHint(id: string, mac = isMac()): string {
  const s = shortcutFor(id);
  return s ? ` (${formatCombo(s, mac)})` : '';
}
