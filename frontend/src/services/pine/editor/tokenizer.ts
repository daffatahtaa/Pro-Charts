// Colouring of Pine source: a CodeMirror stream parser, which reads one line at a time. A token is
// named after the highlight tag it gets (see theme.ts for how the tags look).
import { StreamLanguage, StringStream, type StreamParser } from '@codemirror/language';
import { KEYWORD_SET, QUALIFIERS, TYPE_SET, nameInfo } from './names';

interface LineState {
  /** the dotted name read so far when it can continue ("ta" after `ta`), else "" */
  chain: string;
  /** the token before was a dot */
  dot: boolean;
}

const TWO_CHAR_OPERATORS = new Set([':=', '=>', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=']);
const ONE_CHAR_OPERATORS = '+-*/%<>=?:';
const NUMBER = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
const COLOR = /^#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6})(?![0-9a-zA-Z_])/;

/** the first character after the current position that is not a space, or "" */
function nextSignificant(stream: StringStream): string {
  return /\S/.exec(stream.string.slice(stream.pos))?.[0] ?? '';
}

/** a word of the code: keyword, type, literal, built-in or a name of the script */
function wordToken(stream: StringStream, state: LineState, word: string, afterDot: boolean): string | null {
  const chain = state.chain;
  state.chain = '';
  const full = chain ? `${chain}.${word}` : word;
  const next = nextSignificant(stream);

  // ta.sma(...): `ta` is a namespace when a `.` follows it directly; so is `strategy.closedtrades`
  if (stream.string[stream.pos] === '.' && QUALIFIERS.has(full)) {
    state.chain = full;
    return 'namespace';
  }
  const known = nameInfo(full);
  if (chain) {
    if (next === '(' || known?.kind === 'function') return 'variableName.function';
    if (known) return known.kind === 'constant' ? 'variableName.constant' : 'variableName.standard';
    return 'propertyName'; // a field of something that is not a built-in namespace
  }
  if (afterDot) return next === '(' ? 'variableName.function' : 'propertyName'; // pos.type, arr.push(1): never a keyword
  if (KEYWORD_SET.has(word)) return 'keyword';
  if (word === 'true' || word === 'false') return 'atom';
  if (next === '(') return 'variableName.function'; // a call, or the head of `f(x) =>`
  if (TYPE_SET.has(word)) return 'typeName';
  if (word === 'na') return 'atom';
  if (known) return 'variableName.standard'; // close, bar_index, ...
  return null;
}

export const pineParser: StreamParser<LineState> = {
  name: 'pine',
  startState: () => ({ chain: '', dot: false }),
  blankLine: (state) => {
    state.chain = '';
    state.dot = false;
  },
  token(stream, state) {
    if (stream.sol()) {
      state.chain = '';
      state.dot = false;
    }
    if (stream.eatSpace()) return null;
    const ch = stream.peek() as string;
    const afterDot = state.dot;
    state.dot = false;

    if (stream.match('//')) {
      const annotation = stream.peek() === '@'; // //@version=6
      stream.skipToEnd();
      return annotation ? 'meta' : 'comment';
    }
    if (ch === '"' || ch === "'") {
      stream.next();
      let escaped = false;
      for (let c = stream.next(); c !== undefined; c = stream.next()) {
        if (!escaped && c === ch) break;
        escaped = !escaped && c === '\\';
      }
      state.chain = '';
      return 'string';
    }
    if (ch === '#') {
      state.chain = '';
      if (stream.match(COLOR)) return 'color';
      stream.next();
      return null;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(stream.string[stream.pos + 1] ?? ''))) {
      stream.match(NUMBER);
      state.chain = '';
      return 'number';
    }
    if (/[A-Za-z_]/.test(ch)) {
      stream.match(/^[A-Za-z_]\w*/);
      return wordToken(stream, state, stream.current(), afterDot);
    }

    if (ch === '.') state.dot = true;
    else state.chain = ''; // only a dot keeps `ta.` alive for the name after it
    const two = stream.string.slice(stream.pos, stream.pos + 2);
    if (TWO_CHAR_OPERATORS.has(two)) {
      stream.pos += 2;
      return 'operator';
    }
    stream.next();
    return ONE_CHAR_OPERATORS.includes(ch) ? 'operator' : null;
  },
  languageData: {
    commentTokens: { line: '//' },
    closeBrackets: { brackets: ['(', '[', '"', "'"] },
  },
};

export const pineLanguage = StreamLanguage.define(pineParser);

/** The tokens of one line as [text, token name]; blanks are left out. For tests and tooling. */
export function tokenizeLine(line: string): Array<[string, string | null]> {
  const state = pineParser.startState!(4);
  const stream = new StringStream(line, 4, 4);
  const tokens: Array<[string, string | null]> = [];
  while (!stream.eol()) {
    stream.start = stream.pos;
    const name = pineParser.token(stream, state);
    if (stream.pos === stream.start) throw new Error('the tokenizer did not advance');
    if (stream.current().trim()) tokens.push([stream.current(), name]);
  }
  return tokens;
}
