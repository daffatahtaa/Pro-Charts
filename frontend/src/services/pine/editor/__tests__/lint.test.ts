import { describe, expect, it, vi } from 'vitest';

vi.mock('klinecharts', () => ({ registerIndicator: () => undefined }));

import { validatePineScript } from '../../../pineEngine';
import { errorMark, lineRange, logEntries, parseIssue } from '../lint';

describe('parseIssue', () => {
  it('splits "Line N: message"', () => {
    expect(parseIssue("Line 7: Undeclared identifier 'x'")).toEqual({ line: 7, message: "Undeclared identifier 'x'" });
    expect(parseIssue('Line 12: two\nlines')).toEqual({ line: 12, message: 'two\nlines' });
  });

  it('gives no line to a text of another shape', () => {
    expect(parseIssue('Could not read the script: boom')).toEqual({ message: 'Could not read the script: boom' });
    expect(parseIssue('line 7: lower case')).toEqual({ message: 'line 7: lower case' });
    expect(parseIssue('At Line 7: late')).toEqual({ message: 'At Line 7: late' });
    expect(parseIssue('Line x: no number')).toEqual({ message: 'Line x: no number' });
    expect(parseIssue('')).toEqual({ message: '' });
  });
});

describe('lineRange', () => {
  const text = 'first\n  second line  \n\nlast';

  it('covers the code of the line, without the blanks around it', () => {
    expect(lineRange(text, 1)).toEqual({ from: 0, to: 5 });
    const second = lineRange(text, 2)!;
    expect(text.slice(second.from, second.to)).toBe('second line');
    const last = lineRange(text, 4)!;
    expect(text.slice(last.from, last.to)).toBe('last');
  });

  it('is empty on a blank line, at its position', () => {
    expect(lineRange(text, 3)).toEqual({ from: 22, to: 22 });
  });

  it('takes a line past the end for the last line', () => {
    expect(lineRange(text, 99)).toEqual(lineRange(text, 4));
    expect(lineRange('', 3)).toEqual({ from: 0, to: 0 });
  });

  it('is null for a number that is no line', () => {
    for (const line of [0, -1, 1.5, NaN]) expect(lineRange(text, line)).toBeNull();
  });
});

describe('errorMark', () => {
  const text = '//@version=6\nindicator("T")\nplot(nope)\n';

  it('marks the line the engine names, with the message without its prefix', () => {
    const mark = errorMark("Line 3: Undeclared identifier 'nope'", text)!;
    expect(text.slice(mark.from, mark.to)).toBe('plot(nope)');
    expect(mark.message).toBe("Undeclared identifier 'nope'");
  });

  it('marks nothing for an error of unknown format, a missing error or a bad line', () => {
    expect(errorMark('Could not read the script: boom', text)).toBeNull();
    expect(errorMark('Line 0: nope', text)).toBeNull();
    expect(errorMark(undefined, text)).toBeNull();
    expect(errorMark('', text)).toBeNull();
  });

  it('marks the last line for an error reported past the end', () => {
    const mark = errorMark('Line 40: Unexpected end of input', 'a = 1\nb = (')!;
    expect('a = 1\nb = ('.slice(mark.from, mark.to)).toBe('b = (');
  });

  it('marks the line of an error that the real engine reports', () => {
    const broken = '//@version=6\nindicator("Broken")\nx = globalThis.process\nplot(close)\n';
    const result = validatePineScript(broken);
    expect(result.ok).toBe(false);
    const mark = errorMark(result.error, broken)!;
    expect(broken.slice(mark.from, mark.to)).toBe('x = globalThis.process');
    expect(mark.message).toMatch(/globalThis/);
    expect(mark.message).not.toMatch(/^Line /);
  });

  it('marks a syntax error of the real engine', () => {
    const broken = '//@version=6\nindicator("Broken")\nx = (1 +\nplot(close)\n';
    const result = validatePineScript(broken);
    expect(result.ok).toBe(false);
    expect(errorMark(result.error, broken)).not.toBeNull();
  });
});

describe('logEntries', () => {
  it('is empty for a script with nothing to say', () => {
    expect(logEntries({ ok: true, warnings: [] })).toEqual([]);
  });

  it('puts the error first, with its line and kind, then the notices', () => {
    expect(
      logEntries({ ok: false, phase: 'parse', error: 'Line 3: bad', warnings: ['no plot', 'Line 5: skipped a directive'] })
    ).toEqual([
      { kind: 'error', title: 'Syntax error', line: 3, text: 'bad' },
      { kind: 'notice', line: undefined, text: 'no plot' },
      { kind: 'notice', line: 5, text: 'skipped a directive' },
    ]);
  });

  it('names a runtime error as such, and copes with an error that has no line', () => {
    expect(logEntries({ ok: false, phase: 'runtime', error: 'Line 9: division by zero', warnings: [] })[0]).toMatchObject({ title: 'Runtime error', line: 9 });
    expect(logEntries({ ok: false, phase: 'parse', error: 'Could not read the script: x', warnings: [] })[0]).toMatchObject({ line: undefined, text: 'Could not read the script: x' });
    expect(logEntries({ ok: false, warnings: [] })[0].text).not.toBe('');
  });

  it('lists the notices of a script that is fine', () => {
    expect(logEntries({ ok: true, warnings: ['draws nothing'] })).toEqual([{ kind: 'notice', line: undefined, text: 'draws nothing' }]);
  });

  it('agrees with the engine on a script that draws nothing', () => {
    const result = validatePineScript('//@version=6\nindicator("Empty")\nx = 1\n');
    expect(result.ok).toBe(true);
    expect(logEntries(result)).toMatchObject([{ kind: 'notice' }]);
  });
});
