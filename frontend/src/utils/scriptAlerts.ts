// The alerts a user sets on what a Pine script raises (alertcondition() and alert()), kept apart from the
// price alerts: they live in the browser, follow one script on one symbol, and fire from the script's own
// report rather than from a price.

import { type AlertEventOut, dueEvents, type ScriptAlertSource } from '../services/pine/scriptAlerts';

export interface ScriptAlertItem {
  id: string;
  /** saved script name, and its title for the lists */
  script: string;
  scriptTitle: string;
  /** alertcondition title, or '*' for alert() calls, and the words shown for it */
  condition: string;
  conditionLabel: string;
  symbol: string;
  note: string;
  /** 'bar': fire when it first holds on a bar; 'close': when the bar it held on has closed */
  mode: 'bar' | 'close';
  sound_enabled: boolean;
  /** 0 = no limit */
  repeat_limit: number;
  trigger_count: number;
  active: boolean;
  /** open time of the newest bar already dealt with */
  lastBarTime: number;
  created_at: number;
}

export function newScriptAlert(o: {
  script: string; scriptTitle: string; condition: string; conditionLabel: string; symbol: string; note: string;
  mode: 'bar' | 'close'; sound: boolean; repeat: number; lastBarTime: number; now: number;
}): ScriptAlertItem {
  return {
    id: `script_alert_${o.now}_${Math.floor(Math.random() * 1e6)}`,
    script: o.script,
    scriptTitle: o.scriptTitle,
    condition: o.condition,
    conditionLabel: o.conditionLabel,
    symbol: o.symbol,
    note: o.note.trim(),
    mode: o.mode,
    sound_enabled: o.sound,
    repeat_limit: Math.max(0, Math.trunc(o.repeat)),
    trigger_count: 0,
    active: true,
    lastBarTime: o.lastBarTime,
    created_at: o.now,
  };
}

const isItem = (v: unknown): v is ScriptAlertItem => {
  const a = v as ScriptAlertItem | null;
  return Boolean(a) && typeof a === 'object' && typeof a!.id === 'string' && typeof a!.script === 'string'
    && typeof a!.condition === 'string' && typeof a!.symbol === 'string' && typeof a!.lastBarTime === 'number';
};

/** what was saved as the script alerts, or an empty list when it is missing or damaged */
export function parseScriptAlerts(raw: string | null): ScriptAlertItem[] {
  try {
    const saved = JSON.parse(raw || '[]');
    return Array.isArray(saved) ? saved.filter(isItem) : [];
  } catch {
    return [];
  }
}

export interface Firing { item: ScriptAlertItem; event: AlertEventOut }

/**
 * Settle every active alert against the latest report of its script: the firings that are due, and the
 * alerts as they stand after them (counted, switched off at their limit, moved on to the newest bar dealt
 * with). The list comes back as the same object when nothing changed.
 */
export function evaluateScriptAlerts(items: ScriptAlertItem[], sources: ScriptAlertSource[], now: number): { items: ScriptAlertItem[]; fired: Firing[] } {
  const fired: Firing[] = [];
  let changed = false;
  const next = items.map((item) => {
    if (!item.active) return item;
    const source = sources.find((s) => s.script === item.script && s.symbol === item.symbol);
    if (!source) return item;
    let cur = item;
    for (const event of dueEvents(source.alerts.events, { condition: item.condition, mode: item.mode, lastBarTime: item.lastBarTime }, source.periodMs, now)) {
      if (!cur.active) break;
      const count = cur.trigger_count + 1;
      const exhausted = cur.repeat_limit > 0 && count >= cur.repeat_limit;
      cur = { ...cur, trigger_count: count, active: !exhausted, lastBarTime: event.time };
      fired.push({ item: cur, event });
    }
    if (cur !== item) changed = true;
    return cur;
  });
  return { items: changed ? next : items, fired };
}
