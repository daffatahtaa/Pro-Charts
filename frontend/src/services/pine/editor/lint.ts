// Turning what the engine says about a script into marks in the editor and lines of the problem list.
// The engine reports a problem as one string, "Line 7: Undeclared identifier 'x'" (line counted from 1).
import type { PineValidation } from '../../pineEngine';

export interface Issue {
  line?: number;
  message: string;
}

/** "Line 7: msg" -> { line: 7, message: "msg" }; a text of any other shape has no line */
export function parseIssue(text: string): Issue {
  const m = /^Line (\d+): ([\s\S]*)$/.exec(text);
  return m ? { line: Number(m[1]), message: m[2] } : { message: text };
}

/**
 * The code of line `line` (from 1) of `text` as a range, without the blanks around it. A line past
 * the end counts as the last one, since "unexpected end of input" is reported there. Null for a
 * number that is no line.
 */
export function lineRange(text: string, line: number): { from: number; to: number } | null {
  if (!Number.isInteger(line) || line < 1) return null;
  const lines = text.split('\n');
  const index = Math.min(line, lines.length) - 1;
  let start = 0;
  for (let i = 0; i < index; i++) start += lines[i].length + 1;
  const content = lines[index];
  const from = start + (content.length - content.trimStart().length);
  return { from, to: from + content.trim().length };
}

export interface Mark {
  from: number;
  to: number;
  message: string;
}

/** The mark for an error text of the engine, or null when the text names no line. */
export function errorMark(error: string | undefined, text: string): Mark | null {
  if (!error) return null;
  const { line, message } = parseIssue(error);
  const range = line === undefined ? null : lineRange(text, line);
  return range && { ...range, message };
}

export interface LogEntry {
  kind: 'error' | 'notice';
  /** what kind of error: "Syntax error" or "Runtime error" */
  title?: string;
  line?: number;
  text: string;
}

/** The lines of the problem list: the error first, then the notices. Empty when nothing is wrong. */
export function logEntries(result: Pick<PineValidation, 'ok' | 'error' | 'phase' | 'warnings'>): LogEntry[] {
  const entries: LogEntry[] = [];
  if (!result.ok) {
    const { line, message } = parseIssue(result.error || 'The script could not be read.');
    entries.push({ kind: 'error', title: result.phase === 'runtime' ? 'Runtime error' : 'Syntax error', line, text: message });
  }
  for (const warning of result.warnings) {
    const { line, message } = parseIssue(warning);
    entries.push({ kind: 'notice', line, text: message });
  }
  return entries;
}
