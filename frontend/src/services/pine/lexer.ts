// Pine Script lexer. Turns source text into tokens, including the structural tokens
// (newline, indent, dedent) that the parser uses to find blocks.
//
// Line rules (same as the language):
//  - a physical line inside ( ) or [ ] never ends the statement;
//  - a line that follows a line ending in an operator or comma continues it;
//  - a line indented by a number of spaces that is not a multiple of four, and deeper than the
//    current block, is a wrapped line. Tabs count as four columns.

export type TokType = 'num' | 'str' | 'color' | 'id' | 'op' | 'nl' | 'indent' | 'dedent' | 'eof';

export interface Token {
  type: TokType;
  value: string;
  line: number;
  col: number;
  /** numeric value of a `num` token */
  num?: number;
  /** true when a `num` token had no decimal point or exponent */
  isInt?: boolean;
}

export class PineSyntaxError extends Error {
  line: number;
  col: number;
  constructor(message: string, line: number, col = 1) {
    super(`Line ${line}: ${message}`);
    this.name = 'PineSyntaxError';
    this.line = line;
    this.col = col;
  }
}

const OPS2 = new Set(['==', '!=', '<=', '>=', ':=', '+=', '-=', '*=', '/=', '%=', '=>']);
const OPS1 = new Set(['+', '-', '*', '/', '%', '<', '>', '=', '?', ':', '(', ')', '[', ']', ',', '.']);
const WORD_OPS = new Set(['and', 'or', 'not']);
// Tokens after which the next physical line continues the same statement.
const DANGLING = new Set([
  '+', '-', '*', '/', '%', '<', '>', '<=', '>=', '==', '!=', '=', ':=', '+=', '-=', '*=', '/=', '%=',
  '?', ':', ',', 'and', 'or', 'not', '.',
]);

const isDigit = (c: string) => c >= '0' && c <= '9';
const isIdStart = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
const isIdPart = (c: string) => isIdStart(c) || isDigit(c);
const isHex = (c: string) => isDigit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');

export function tokenize(source: string): Token[] {
  const src = source.replace(/\r\n?/g, '\n');
  const n = src.length;
  const toks: Token[] = [];
  const indents: number[] = [0];
  let i = 0;
  let line = 1;
  let lineStart = 0;
  let depth = 0;
  let atLineStart = true;
  let pendingNl = false;
  let firstLine = true;

  const push = (t: Omit<Token, 'line' | 'col'>, startIdx: number, startLine: number, startLineStart: number) => {
    toks.push({ ...t, line: startLine, col: startIdx - startLineStart + 1 } as Token);
  };

  while (i < n) {
    if (atLineStart) {
      let w = 0;
      let j = i;
      while (j < n && (src[j] === ' ' || src[j] === '\t')) {
        w += src[j] === '\t' ? 4 : 1;
        j++;
      }
      const blank = j >= n || src[j] === '\n' || (src[j] === '/' && src[j + 1] === '/');
      if (blank && depth === 0) {
        while (j < n && src[j] !== '\n') j++;
        i = j + 1;
        line++;
        lineStart = i;
        continue;
      }
      i = j;
      atLineStart = false;
      if (depth === 0 && !blank) {
        if (firstLine) {
          indents[0] = w;
          firstLine = false;
        } else {
          const prev = toks[toks.length - 1];
          const top = indents[indents.length - 1];
          const dangling = prev && (prev.type === 'op' && DANGLING.has(prev.value));
          const wrapped = w % 4 !== 0 && w > top;
          if (dangling || wrapped) {
            pendingNl = false;
          } else {
            if (pendingNl) {
              toks.push({ type: 'nl', value: '\n', line: line - 1, col: 1 });
              pendingNl = false;
            }
            if (w > top) {
              indents.push(w);
              toks.push({ type: 'indent', value: '', line, col: 1 });
            } else {
              while (w < indents[indents.length - 1]) {
                indents.pop();
                toks.push({ type: 'dedent', value: '', line, col: 1 });
              }
              if (w !== indents[indents.length - 1]) {
                throw new PineSyntaxError('Unindent does not match any outer indentation level', line, 1);
              }
            }
          }
        }
      }
      continue;
    }

    const c = src[i];

    if (c === '\n') {
      if (depth === 0 && toks.length > 0) {
        const last = toks[toks.length - 1];
        if (last.type !== 'nl' && last.type !== 'indent' && last.type !== 'dedent') pendingNl = true;
      }
      i++;
      line++;
      lineStart = i;
      atLineStart = true;
      continue;
    }
    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }

    const startIdx = i;
    const startLine = line;
    const startLineStart = lineStart;

    // strings
    if (c === '"' || c === "'") {
      const triple = src.startsWith(c + c + c, i);
      let out = '';
      i += triple ? 3 : 1;
      let closed = false;
      while (i < n) {
        const ch = src[i];
        if (triple ? src.startsWith(c + c + c, i) : ch === c) {
          i += triple ? 3 : 1;
          closed = true;
          break;
        }
        if (ch === '\n') {
          if (!triple) throw new PineSyntaxError('Unterminated string', startLine, startIdx - startLineStart + 1);
          out += ch;
          i++;
          line++;
          lineStart = i;
          continue;
        }
        if (ch === '\\' && i + 1 < n) {
          const e = src[i + 1];
          out += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e;
          i += 2;
          continue;
        }
        out += ch;
        i++;
      }
      if (!closed) throw new PineSyntaxError('Unterminated string', startLine, startIdx - startLineStart + 1);
      push({ type: 'str', value: out }, startIdx, startLine, startLineStart);
      continue;
    }

    // colour literal
    if (c === '#') {
      let j = i + 1;
      while (j < n && isHex(src[j])) j++;
      const len = j - i - 1;
      if (len !== 6 && len !== 8) {
        throw new PineSyntaxError('Invalid colour literal', line, i - lineStart + 1);
      }
      push({ type: 'color', value: src.slice(i, j).toUpperCase() }, startIdx, startLine, startLineStart);
      i = j;
      continue;
    }

    // numbers (a leading "." is a number only when it cannot be member access)
    const prev = toks[toks.length - 1];
    const memberDot = c === '.' && prev && (prev.type === 'id' || prev.value === ')' || prev.value === ']');
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] ?? '') && !memberDot)) {
      let j = i;
      let isInt = true;
      while (j < n && isDigit(src[j])) j++;
      if (src[j] === '.' && !isIdStart(src[j + 1] ?? '')) {
        isInt = false;
        j++;
        while (j < n && isDigit(src[j])) j++;
      }
      if ((src[j] === 'e' || src[j] === 'E') && (isDigit(src[j + 1] ?? '') || ((src[j + 1] === '+' || src[j + 1] === '-') && isDigit(src[j + 2] ?? '')))) {
        isInt = false;
        j += 2;
        while (j < n && isDigit(src[j])) j++;
      }
      const text = src.slice(i, j);
      push({ type: 'num', value: text, num: Number(text), isInt }, startIdx, startLine, startLineStart);
      i = j;
      continue;
    }

    if (isIdStart(c)) {
      let j = i + 1;
      while (j < n && isIdPart(src[j])) j++;
      const word = src.slice(i, j);
      push({ type: WORD_OPS.has(word) ? 'op' : 'id', value: word }, startIdx, startLine, startLineStart);
      i = j;
      continue;
    }

    const two = src.slice(i, i + 2);
    if (OPS2.has(two)) {
      push({ type: 'op', value: two }, startIdx, startLine, startLineStart);
      i += 2;
      continue;
    }
    if (OPS1.has(c)) {
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
      push({ type: 'op', value: c }, startIdx, startLine, startLineStart);
      i++;
      continue;
    }
    throw new PineSyntaxError(`Unexpected character '${c}'`, line, i - lineStart + 1);
  }

  if (depth > 0) {
    const open = toks.filter((t) => t.type === 'op' && (t.value === '(' || t.value === '[')).pop();
    throw new PineSyntaxError('Unclosed bracket', open?.line ?? line, open?.col ?? 1);
  }
  if (toks.length > 0) {
    const last = toks[toks.length - 1];
    if (last.type !== 'nl') toks.push({ type: 'nl', value: '\n', line, col: 1 });
  }
  while (indents.length > 1) {
    indents.pop();
    toks.push({ type: 'dedent', value: '', line, col: 1 });
  }
  toks.push({ type: 'eof', value: '', line, col: 1 });
  return toks;
}
