// The alerts set on what Pine scripts raise. They are kept in the browser, apart from the price alerts that
// live on the server, and settled every time a script reports (see alertWatcher).

import { create } from 'zustand';
import { getScriptAlertSources } from '../services/pine/scriptAlerts';
import { playAlertSound } from '../services/sound';
import type { AlertHistoryEntry } from '../types/chart';
import { pushHistory } from '../utils/alerts';
import { evaluateScriptAlerts, type Firing, parseScriptAlerts, type ScriptAlertItem } from '../utils/scriptAlerts';
import { useChartStore } from './useChartStore';

const KEY = 'tv_script_alerts';
const HISTORY_KEY = 'tv_alert_history';

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the value just is not kept
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

interface ScriptAlertState {
  items: ScriptAlertItem[];
  add: (item: ScriptAlertItem) => void;
  remove: (id: string) => void;
  /** switch an alert on again from the bar the script is on now */
  rearm: (id: string) => void;
  /** check every alert against what the scripts last reported */
  settle: () => void;
}

/** sound, message and a line in the alert history for one firing */
function announce({ item, event }: Firing): void {
  const chart = useChartStore.getState();
  const { alertSoundEnabled, alertVolume, alertToastEnabled } = chart.chartSettings;
  const message = event.message || item.note || item.conditionLabel;
  if (alertSoundEnabled && item.sound_enabled) playAlertSound(alertVolume);
  if (alertToastEnabled) chart.showToast('info', `🔔 ${item.symbol} · ${item.scriptTitle}: ${message}`);
  const entry: AlertHistoryEntry = {
    id: `${item.id}_${event.time}`,
    alertId: item.id,
    symbol: item.symbol,
    condition: 'SCRIPT',
    price: event.price,
    at: Date.now(),
    note: message,
    line: `${item.scriptTitle} · ${item.conditionLabel}`,
  };
  const alertHistory = pushHistory(chart.alertHistory, entry);
  save(HISTORY_KEY, alertHistory);
  useChartStore.setState({ alertHistory });
}

export const useScriptAlerts = create<ScriptAlertState>((set, get) => ({
  items: parseScriptAlerts(read(KEY)),

  add: (item) => {
    const items = [item, ...get().items];
    save(KEY, items);
    set({ items });
  },

  remove: (id) => {
    const items = get().items.filter((a) => a.id !== id);
    save(KEY, items);
    set({ items });
  },

  rearm: (id) => {
    const items = get().items.map((a) => {
      if (a.id !== id) return a;
      const source = getScriptAlertSources().find((s) => s.script === a.script && s.symbol === a.symbol);
      return { ...a, active: true, trigger_count: 0, lastBarTime: source?.lastBarTime ?? a.lastBarTime };
    });
    save(KEY, items);
    set({ items });
  },

  settle: () => {
    const before = get().items;
    if (before.length === 0) return;
    const { items, fired } = evaluateScriptAlerts(before, getScriptAlertSources(), Date.now());
    if (items !== before) {
      save(KEY, items);
      set({ items });
    }
    for (const f of fired) announce(f);
  },
}));
