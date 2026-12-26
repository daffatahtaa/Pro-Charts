import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { getScriptAlertSources, subscribeScriptAlertSources, ANY_CALL } from '../services/pine/scriptAlerts';
import { unlockAudio } from '../services/sound';
import { useScriptAlerts } from '../store/scriptAlerts';
import { useChartStore } from '../store/useChartStore';
import { newScriptAlert } from '../utils/scriptAlerts';
import { RotateCcw, Trash2, Volume2, VolumeX } from './icons';

interface Choice {
  key: string;
  script: string;
  scriptTitle: string;
  condition: string;
  label: string;
  lastBarTime: number;
}

/** what the scripts on the open symbol raise: every alertcondition() they declare, and their alert() calls */
function useChoices(): Choice[] {
  const sources = useSyncExternalStore(subscribeScriptAlertSources, getScriptAlertSources);
  const symbol = useChartStore((s) => s.symbol);
  return useMemo(() => {
    const out: Choice[] = [];
    for (const s of sources) {
      if (s.symbol !== symbol) continue;
      for (const c of s.alerts.conditions) {
        out.push({ key: `${s.script}|${c.title}`, script: s.script, scriptTitle: s.title, condition: c.title, label: `${s.title} · ${c.title}`, lastBarTime: s.lastBarTime });
      }
      if (s.alerts.anyCall) {
        out.push({ key: `${s.script}|${ANY_CALL}`, script: s.script, scriptTitle: s.title, condition: ANY_CALL, label: `${s.title} · alert() calls`, lastBarTime: s.lastBarTime });
      }
    }
    return out;
  }, [sources, symbol]);
}

/** Create an alert on a condition one of the scripts on the chart declares. */
export const ScriptAlertForm: React.FC = () => {
  const symbol = useChartStore((s) => s.symbol);
  const add = useScriptAlerts((s) => s.add);
  const choices = useChoices();
  const [key, setKey] = useState('');
  const [mode, setMode] = useState<'bar' | 'close'>('bar');
  const [note, setNote] = useState('');
  const [sound, setSound] = useState(true);
  const [repeat, setRepeat] = useState(0);
  const choice = choices.find((c) => c.key === key) ?? choices[0];

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!choice) return;
    unlockAudio();
    add(newScriptAlert({
      script: choice.script, scriptTitle: choice.scriptTitle, condition: choice.condition,
      conditionLabel: choice.condition === ANY_CALL ? 'alert() calls' : choice.condition,
      symbol, note, mode, sound, repeat, lastBarTime: choice.lastBarTime, now: Date.now(),
    }));
    setNote('');
  };

  return (
    <form onSubmit={create} className="p-3 border-b border-line space-y-2 bg-panel/40" aria-label="New script alert">
      <div className="text-[11px] font-semibold text-fg">New Script Alert on {symbol}</div>
      {choices.length === 0 ? (
        <div className="text-[11px] text-muted">
          No script on this chart raises an alert yet. Add a Pine script that calls alertcondition() or alert(), and its conditions appear here.
        </div>
      ) : (
        <>
          <select
            aria-label="Script condition"
            value={choice?.key ?? ''}
            onChange={(e) => setKey(e.target.value)}
            className="w-full px-1.5 py-1 rounded bg-panel border border-line text-[11.5px] text-fg outline-none"
          >
            {choices.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <div className="flex gap-1.5">
            <select
              aria-label="When to fire"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'bar' | 'close')}
              className="flex-1 px-1.5 py-1 rounded bg-panel border border-line text-[11px] text-fg outline-none"
            >
              <option value="bar">Once per bar</option>
              <option value="close">Once per bar close</option>
            </select>
            <select
              aria-label="Repeat limit"
              value={repeat}
              onChange={(e) => setRepeat(Number(e.target.value))}
              title="Switch off after this many firings (0 = no limit)"
              className="px-1.5 py-1 rounded bg-panel border border-line text-[11px] text-fg outline-none"
            >
              <option value={1}>1× (Once)</option>
              <option value={3}>3×</option>
              <option value={10}>10×</option>
              <option value={0}>∞ Unlimited</option>
            </select>
          </div>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (shown when the script sends no message)"
            className="w-full px-2 py-1 rounded bg-panel border border-line text-[11.5px] text-fg placeholder-muted outline-none focus:border-accent"
          />
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label className="flex items-center gap-1.5 text-fg cursor-pointer">
              <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} className="accent-warn" />
              {sound ? <Volume2 className="w-3.5 h-3.5 text-warn" /> : <VolumeX className="w-3.5 h-3.5 text-muted" />}
              <span>Sound</span>
            </label>
            <button type="submit" className="px-3 py-1.5 rounded bg-warn hover:bg-warn-hover text-panel font-semibold text-[11.5px] transition-colors">
              + Create Script Alert
            </button>
          </div>
        </>
      )}
    </form>
  );
};

/** The script alerts that were set: which script and condition, how often they fired, and whether they are on. */
export const ScriptAlertList: React.FC = () => {
  const items = useScriptAlerts((s) => s.items);
  const remove = useScriptAlerts((s) => s.remove);
  const rearm = useScriptAlerts((s) => s.rearm);
  const current = useChartStore((s) => s.symbol);
  const setSymbol = useChartStore((s) => s.setSymbol);
  if (items.length === 0) return null;
  return (
    <ul aria-label="Script alerts" className="divide-y divide-line/40 border-b border-line">
      {items.map((a) => (
        <li
          key={a.id}
          onClick={() => { if (a.symbol !== current) setSymbol(a.symbol); }}
          className={`px-3 py-2 flex items-center justify-between gap-2 hover:bg-line/60 cursor-pointer ${a.active ? '' : 'opacity-65'}`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[12px] font-semibold text-fg">{a.symbol}</span>
              <span className="px-1 py-0.5 rounded bg-accent/15 text-accent text-[9.5px] font-semibold">SCRIPT</span>
              <span className={`px-1 py-0.5 rounded text-[9.5px] font-semibold ${a.active ? 'bg-up/20 text-up' : 'bg-muted/20 text-muted'}`}>
                {a.active ? 'ACTIVE' : 'DEACTIVATED'}
              </span>
              <span className="px-1 py-0.5 rounded bg-panel border border-line font-mono-num text-[9.5px] text-soft" title="Triggered count / Repeat limit">
                {a.repeat_limit === 0 ? `${a.trigger_count}/∞` : `${a.trigger_count}/${a.repeat_limit}`}
              </span>
              {!a.sound_enabled && <VolumeX className="w-3 h-3 text-muted" aria-label="Muted" />}
            </div>
            <div className="text-[10.5px] text-muted truncate">
              {a.scriptTitle} · {a.conditionLabel}{a.mode === 'close' ? ' · on bar close' : ''}{a.note ? ` · ${a.note}` : ''}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!a.active && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); unlockAudio(); rearm(a.id); }}
                className="px-1.5 py-0.5 rounded bg-warn/20 hover:bg-warn/35 text-warn text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer"
                title="Re-activate Alert"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reactivate</span>
              </button>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); remove(a.id); }}
              className="p-1 rounded text-muted hover:text-down cursor-pointer"
              title="Delete Alert"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
};
