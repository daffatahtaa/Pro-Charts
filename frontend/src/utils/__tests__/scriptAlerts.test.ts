import { describe, expect, it } from 'vitest';
import { ANY_CALL, type AlertEventOut, type ScriptAlertSource } from '../../services/pine/scriptAlerts';
import { evaluateScriptAlerts, newScriptAlert, parseScriptAlerts, type ScriptAlertItem } from '../scriptAlerts';

const T = 1_700_000_000_000;
const P = 60_000;

const event = (time: number, over: Partial<AlertEventOut> = {}): AlertEventOut => ({ title: 'Up', message: 'went up', bar: 9, time, price: 1.25, freq: 'bar', ...over });
const source = (events: AlertEventOut[], over: Partial<ScriptAlertSource> = {}): ScriptAlertSource => ({
  script: 'PINE_A', title: 'Trend', symbol: 'EURUSD', alerts: { conditions: [{ title: 'Up', message: '' }], events, anyCall: false }, periodMs: P, lastBarTime: T + P, ...over,
});
const item = (over: Partial<ScriptAlertItem> = {}): ScriptAlertItem => ({
  ...newScriptAlert({ script: 'PINE_A', scriptTitle: 'Trend', condition: 'Up', conditionLabel: 'Up', symbol: 'EURUSD', note: '', mode: 'bar', sound: true, repeat: 1, lastBarTime: T, now: T }),
  id: 'sa1', ...over,
});

describe('newScriptAlert', () => {
  it('starts armed at the bar the script is on, with no firing behind it', () => {
    const a = newScriptAlert({ script: 'PINE_A', scriptTitle: 'Trend', condition: 'Up', conditionLabel: 'Up', symbol: 'EURUSD', note: ' n ', mode: 'close', sound: false, repeat: 3, lastBarTime: T, now: T + 5 });
    expect(a).toMatchObject({ active: true, trigger_count: 0, lastBarTime: T, note: 'n', mode: 'close', sound_enabled: false, repeat_limit: 3, created_at: T + 5 });
    expect(a.id).toMatch(/^script_alert_/);
  });
});

describe('evaluateScriptAlerts', () => {
  it('fires on an event newer than the bar it was armed at, and counts it', () => {
    const r = evaluateScriptAlerts([item({ repeat_limit: 0 })], [source([event(T + P)])], T + P + 1000);
    expect(r.fired).toHaveLength(1);
    expect(r.fired[0].event.time).toBe(T + P);
    expect(r.items[0]).toMatchObject({ trigger_count: 1, active: true, lastBarTime: T + P });
  });

  it('switches off after its last repeat', () => {
    const r = evaluateScriptAlerts([item({ repeat_limit: 1 })], [source([event(T + P)])], T + P + 1000);
    expect(r.items[0]).toMatchObject({ trigger_count: 1, active: false });
  });

  it('fires once per bar even when a later run reports the same event again', () => {
    const first = evaluateScriptAlerts([item({ repeat_limit: 0 })], [source([event(T + P)])], T + P + 1000);
    const again = evaluateScriptAlerts(first.items, [source([event(T + P)])], T + P + 2000);
    expect(again.fired).toEqual([]);
    expect(again.items).toBe(first.items);
  });

  it('can fire for two bars that arrived together, oldest first, and stops at the repeat limit', () => {
    const r = evaluateScriptAlerts([item({ repeat_limit: 2 })], [source([event(T + 2 * P), event(T + P), event(T + 3 * P)])], T + 3 * P + 1000);
    expect(r.fired.map((f) => f.event.time)).toEqual([T + P, T + 2 * P]);
    expect(r.items[0].active).toBe(false);
  });

  it('only follows its own script and symbol', () => {
    expect(evaluateScriptAlerts([item()], [source([event(T + P)], { script: 'PINE_B' })], T + P + 1).fired).toEqual([]);
    expect(evaluateScriptAlerts([item()], [source([event(T + P)], { symbol: 'GBPUSD' })], T + P + 1).fired).toEqual([]);
  });

  it('leaves a switched-off alert alone', () => {
    const r = evaluateScriptAlerts([item({ active: false })], [source([event(T + P)])], T + P + 1);
    expect(r.fired).toEqual([]);
  });

  it('answers alert() calls with the any-call alert', () => {
    const any = item({ condition: ANY_CALL });
    const r = evaluateScriptAlerts([any], [source([event(T + P, { title: ANY_CALL, message: 'hello' })])], T + P + 1);
    expect(r.fired[0].event.message).toBe('hello');
  });

  it('waits for the bar to close for a once-per-close alert', () => {
    const closing = item({ mode: 'close' });
    expect(evaluateScriptAlerts([closing], [source([event(T + P)])], T + P + 1000).fired).toEqual([]);
    expect(evaluateScriptAlerts([closing], [source([event(T + P)])], T + 2 * P + 1000).fired).toHaveLength(1);
  });
});

describe('parseScriptAlerts', () => {
  it('reads what was saved and drops what is not an alert', () => {
    const saved = JSON.stringify([item(), { id: 1 }, null, 'x']);
    expect(parseScriptAlerts(saved)).toEqual([item()]);
  });
  it('gives an empty list for nothing or damage', () => {
    expect(parseScriptAlerts(null)).toEqual([]);
    expect(parseScriptAlerts('{{')).toEqual([]);
    expect(parseScriptAlerts('{"a":1}')).toEqual([]);
  });
});
