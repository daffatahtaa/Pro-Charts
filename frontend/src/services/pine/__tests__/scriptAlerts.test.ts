import { afterEach, describe, expect, it } from 'vitest';
import {
  ANY_CALL, AlertEventOut, dueEvents, fillPlaceholders, getScriptAlertSources, PlaceholderFacts, setScriptAlertSource,
  subscribeScriptAlertSources,
} from '../scriptAlerts';
import { CTX, makeBars, runPine } from './helpers';

const bars = makeBars(40);
const head = '//@version=6\nindicator("t", overlay=true)\n';

describe('alertcondition', () => {
  it('declares every condition with its title and message, once', () => {
    const { result } = runPine(head + 'alertcondition(close > open, "Up bar", "Bar closed up")\nalertcondition(close < open, title="Down bar", message="Bar closed down")', bars);
    expect(result.alerts.conditions).toEqual([
      { title: 'Up bar', message: 'Bar closed up' },
      { title: 'Down bar', message: 'Bar closed down' },
    ]);
  });

  it('names a condition that has no title by its position', () => {
    const { result } = runPine(head + 'alertcondition(close > open)\nalertcondition(close < open, "named")', bars);
    expect(result.alerts.conditions.map((c) => c.title)).toEqual(['Condition 1', 'named']);
  });

  it('reports an event for a true condition on the last two bars only', () => {
    const { result } = runPine(head + 'alertcondition(true, "always", "msg")', bars);
    expect(result.alerts.events.map((e) => e.bar)).toEqual([38, 39]);
    expect(result.alerts.events[1]).toMatchObject({ title: 'always', time: bars[39].time, price: bars[39].close, message: 'msg' });
  });

  it('does not report a condition that is false or na', () => {
    const { result } = runPine(head + 'alertcondition(false, "never")\nalertcondition(na, "unknown")', bars);
    expect(result.alerts.events).toEqual([]);
    expect(result.alerts.conditions).toHaveLength(2);
  });

  it('fills the placeholders of the message with the facts of the bar and the plots', () => {
    const { result } = runPine(head + 'alertcondition(true, "c", "{{ticker}} {{interval}} close {{close}} sma {{plot(\\"Mean\\")}} first {{plot_0}} unknown {{nothing}}")\nplot(ta.sma(close, 3), "Mean")', bars);
    const e = result.alerts.events.at(-1)!;
    const sma = result.plots[0].values[39];
    const text = (n: number) => String(Number(n.toFixed(10)));
    expect(e.message).toBe(`EURUSD 60 close ${text(bars[39].close)} sma ${text(sma)} first ${text(sma)} unknown {{nothing}}`);
  });
});

describe('alert()', () => {
  const live = { ...CTX, live: true };
  it('speaks only when the last bar is still forming', () => {
    const code = head + 'if barstate.islast\n    alert("hello", alert.freq_once_per_bar_close)';
    expect(runPine(code, bars).result.alerts.events).toEqual([]);
    const { result } = runPine(code, bars, {}, live);
    expect(result.alerts.events).toEqual([{ title: ANY_CALL, message: 'hello', bar: 39, time: bars[39].time, price: bars[39].close, freq: 'close' }]);
  });

  it('keeps the frequency it asked for and knows the script can call it', () => {
    const { result } = runPine(head + 'alert("x", alert.freq_all)\nplot(close)', bars, {}, live);
    expect(result.alerts.events.every((e) => e.freq === 'all')).toBe(true);
    expect(result.alerts.anyCall).toBe(true);
    expect(runPine(head + 'plot(close)', bars).result.alerts.anyCall).toBe(false);
  });

  it('turns a number into text', () => {
    const { result } = runPine(head + 'alert(1.5)', bars, {}, live);
    expect(result.alerts.events[0].message).toBe('1.5');
  });
});

describe('a script that only sets alerts', () => {
  it('is not called empty: the chart note says it sets alerts', () => {
    const { result } = runPine(head + 'alertcondition(close > open, "Up")', bars);
    expect(result.explain.join(' ')).toMatch(/alert/i);
  });
});

describe('fillPlaceholders', () => {
  const facts: PlaceholderFacts = {
    open: 1, high: 2, low: 0.5, close: 1.5, volume: 10, time: Date.UTC(2024, 0, 5, 13, 7, 9), ticker: 'EURUSD', exchange: 'FX', interval: '15',
    timezone: 'UTC', now: Date.UTC(2024, 0, 5, 14), mintick: 0.01, plot: (k) => (k === 'x' ? 7.25 : NaN),
  };
  it('names each fact', () => {
    expect(fillPlaceholders('{{ticker}}@{{exchange}} {{interval}} {{open}}/{{high}}/{{low}}/{{close}} v{{volume}}', facts)).toBe('EURUSD@FX 15 1/2/0.5/1.5 v10');
    expect(fillPlaceholders('{{time}} | {{timenow}}', facts)).toBe('2024-01-05T13:07:09Z | 2024-01-05T14:00:00Z');
    expect(fillPlaceholders('{{ plot("x") }} {{plot("y")}}', facts)).toBe('7.25 NaN');
  });
  it('leaves text without placeholders and unknown names as they are', () => {
    expect(fillPlaceholders('plain', facts)).toBe('plain');
    expect(fillPlaceholders('{{who}}', facts)).toBe('{{who}}');
  });
});

describe('dueEvents', () => {
  const T = 1_700_000_000_000;
  const P = 60_000;
  const ev = (time: number, over: Partial<AlertEventOut> = {}): AlertEventOut => ({ title: 'Up', message: 'm', bar: 0, time, price: 1, freq: 'bar', ...over });
  const waiting = { condition: 'Up', mode: 'bar' as const, lastBarTime: T };

  it('takes events that are newer than what was dealt with, oldest first, one per bar', () => {
    const due = dueEvents([ev(T + 2 * P), ev(T), ev(T + P), ev(T + P)], waiting, P, T + 2 * P + 5000);
    expect(due.map((e) => e.time)).toEqual([T + P, T + 2 * P]);
  });

  it('takes every call of an alert() that asks for all of them, and one of the others', () => {
    const any = { condition: ANY_CALL, mode: 'bar' as const, lastBarTime: T };
    const calls = (freq: 'all' | 'bar') => [ev(T + P, { title: ANY_CALL, freq, message: 'a' }), ev(T + P, { title: ANY_CALL, freq, message: 'b' }), ev(T + 2 * P, { title: ANY_CALL, freq, message: 'c' })];
    expect(dueEvents(calls('all'), any, P, T + 2 * P + 1000).map((e) => e.message)).toEqual(['a', 'b', 'c']);
    expect(dueEvents(calls('bar'), any, P, T + 2 * P + 1000).map((e) => e.message)).toEqual(['a', 'c']);
  });

  it('follows its own condition only', () => {
    expect(dueEvents([ev(T + P, { title: 'Down' })], waiting, P, T + P + 1)).toEqual([]);
  });

  it('ignores events from before the page opened', () => {
    expect(dueEvents([ev(T + P)], waiting, P, T + 10 * P)).toEqual([]);
  });

  it('holds a once-per-close alert until the bar is over', () => {
    const closing = { ...waiting, mode: 'close' as const };
    expect(dueEvents([ev(T + P)], closing, P, T + P + 1000)).toEqual([]);
    expect(dueEvents([ev(T + P)], closing, P, T + 2 * P + 1000)).toHaveLength(1);
  });

  it('honours the frequency an alert() call asked for', () => {
    const any = { condition: ANY_CALL, mode: 'bar' as const, lastBarTime: T };
    const e = ev(T + P, { title: ANY_CALL, freq: 'close' });
    expect(dueEvents([e], any, P, T + P + 1000)).toEqual([]);
    expect(dueEvents([e], any, P, T + 2 * P)).toHaveLength(1);
    expect(dueEvents([{ ...e, freq: 'bar' }], any, P, T + P + 1000)).toHaveLength(1);
  });
});

describe('the report of each script', () => {
  afterEach(() => {
    setScriptAlertSource('A', null);
    setScriptAlertSource('B', null);
  });
  const src = (script: string, symbol = 'EURUSD') => ({ script, title: script, symbol, alerts: { conditions: [], events: [], anyCall: false }, periodMs: 60000, lastBarTime: 0 });

  it('lists the scripts that reported, and tells listeners only of a change', () => {
    let wakes = 0;
    const off = subscribeScriptAlertSources(() => wakes++);
    setScriptAlertSource('A', src('A'));
    const first = getScriptAlertSources();
    setScriptAlertSource('A', src('A'));
    expect(wakes).toBe(1);
    expect(getScriptAlertSources()).toBe(first);
    setScriptAlertSource('B', src('B'));
    expect(getScriptAlertSources().map((s) => s.script)).toEqual(['A', 'B']);
    setScriptAlertSource('A', null);
    expect(getScriptAlertSources().map((s) => s.script)).toEqual(['B']);
    expect(wakes).toBe(3);
    off();
    setScriptAlertSource('B', null);
    expect(wakes).toBe(3);
  });
});
