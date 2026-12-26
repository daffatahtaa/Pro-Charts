// What the editor offers while typing: built-in names (after `ta.` the members of that namespace),
// keywords and the names the script declares itself. Pure text in, list out; no editor needed.
import { KEYWORDS, KEYWORD_SET, LITERALS, QUALIFIERS, TYPE_SET, TYPE_WORDS, membersOf, signature } from './names';

export interface PineCompletion {
  label: string;
  type: 'function' | 'variable' | 'constant' | 'namespace' | 'keyword' | 'type';
  /** shown after the label: the parameter list of a function */
  detail?: string;
  /** nudges the order among equally good matches */
  boost?: number;
}

export interface PineCompletionResult {
  /** where the word being completed starts */
  from: number;
  options: PineCompletion[];
}

export interface Declared {
  name: string;
  kind: 'variable' | 'function' | 'type';
  params: string[];
}

interface Scanned {
  /** the line without string contents and comment */
  code: string;
  /** the line ends inside a string or a comment */
  open: boolean;
}

/** Blanks out the inside of strings and drops a `//` comment. Pine strings do not span lines. */
function scanLine(line: string): Scanned {
  let code = '';
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === '\\') {
        code += '  ';
        i++;
      } else if (c === quote) {
        quote = '';
        code += c;
      } else code += ' ';
    } else if (c === '"' || c === "'") {
      quote = c;
      code += c;
    } else if (c === '/' && line[i + 1] === '/') {
      return { code, open: true };
    } else code += c;
  }
  return { code, open: quote !== '' };
}

/** the text inside the parenthesis that opens at `open`, and the index after its closing one */
function balanced(code: string, open: number): { inner: string; end: number } | null {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '(' || code[i] === '[') depth++;
    else if (code[i] === ')' || code[i] === ']') {
      depth--;
      if (depth === 0) return { inner: code.slice(open + 1, i), end: i + 1 };
    }
  }
  return null;
}

/** splits at the commas that are not inside brackets */
function splitTop(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '(' || c === '[' || c === '<') depth++;
    else if (c === ')' || c === ']' || c === '>') depth--;
    else if (c === ',' && depth === 0) {
      parts.push(list.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(list.slice(from));
  return parts;
}

const IDENT = '[A-Za-z_]\\w*';
const FUNCTION_HEAD = new RegExp(`^\\s*(?:export\\s+)?(?:method\\s+)?(${IDENT})\\s*\\(`);
const TUPLE = new RegExp(`^\\s*\\[([^\\]]*)\\]\\s*(?::=|=(?![=>]))`);
const FOR_LOOP = new RegExp(`^\\s*for\\s+(?:\\[([^\\]]*)\\]|(${IDENT}))\\s*(?:=|in\\b)`);
const TYPE_DECL = new RegExp(`^\\s*(?:export\\s+)?(?:type|enum)\\s+(${IDENT})`);
const IMPORT = new RegExp(`^\\s*import\\s+\\S+\\s+as\\s+(${IDENT})`);
// [var|varip] [const|simple|series] [Type] name =   (the type may be array<float>, chart.point, ...)
const VARIABLE = new RegExp(
  `^\\s*(?:(?:var|varip)\\s+)?(?:(?:const|simple|series)\\s+)?(?:[A-Za-z_][\\w.]*(?:<[^>]*>)?(?:\\[\\])?\\s+)?(${IDENT})\\s*(?::=|=(?![=>]))`
);

/** the last word of "int len = 5" or "series float src": the name of a parameter */
const paramName = (param: string) => /([A-Za-z_]\w*)\s*(?:=.*)?$/.exec(param.trim().replace(/<[^>]*>/g, ''))?.[1];
const isFree = (name: string | undefined): name is string => !!name && !KEYWORD_SET.has(name) && !TYPE_SET.has(name);

/**
 * The names a script declares: variables, tuple parts, loop counters, functions with their
 * parameters, types and library aliases. Scopes are ignored: every name is offered everywhere.
 */
export function declaredNames(text: string): Declared[] {
  const found = new Map<string, Declared>();
  const add = (name: string | undefined, kind: Declared['kind'], params: string[] = []) => {
    if (isFree(name) && !found.has(name)) found.set(name, { name, kind, params });
  };
  let depth = 0; // lines inside an open bracket continue a statement: `title = "x"` there is an argument
  for (const line of text.split('\n')) {
    const { code } = scanLine(line);
    if (depth === 0) {
      let m: RegExpExecArray | null;
      const head = FUNCTION_HEAD.exec(code);
      const call = head ? balanced(code, head[0].length - 1) : null;
      if (head && call && /^\s*=>/.test(code.slice(call.end))) {
        const params = splitTop(call.inner).map(paramName).filter(isFree);
        add(head[1], 'function', params);
        params.forEach((p) => add(p, 'variable'));
      } else if ((m = TYPE_DECL.exec(code))) add(m[1], 'type');
      else if ((m = IMPORT.exec(code))) add(m[1], 'variable');
      else if ((m = FOR_LOOP.exec(code))) (m[1] ?? m[2]).split(',').forEach((n) => add(n.trim(), 'variable'));
      else if ((m = TUPLE.exec(code))) m[1].split(',').forEach((n) => add(n.trim(), 'variable'));
      else if ((m = VARIABLE.exec(code))) add(m[1], 'variable');
    }
    for (const c of code) {
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    }
  }
  return [...found.values()];
}

const asCompletion = (m: { label: string; kind: PineCompletion['type']; params: string[] }): PineCompletion =>
  m.kind === 'function' ? { label: m.label, type: 'function', detail: signature(m.params) } : { label: m.label, type: m.kind };

/**
 * The completions at `pos` of `text`, or null where none make sense: inside a string or a comment,
 * inside a number or a colour, after a member of something that is not a built-in namespace, and
 * (unless `explicit`, Ctrl+Space) where no word has been started.
 */
export function completePine(text: string, pos: number, explicit = false): PineCompletionResult | null {
  const lineStart = pos === 0 ? 0 : text.lastIndexOf('\n', pos - 1) + 1;
  const before = text.slice(lineStart, pos);
  if (scanLine(before).open) return null;

  const tail = before.slice(-120); // a dotted name is short; this keeps the match cheap on a very long line
  const m = /((?:[A-Za-z_]\w*\.)*)([A-Za-z_]\w*)?$/.exec(tail) as RegExpExecArray;
  const qualifier = m[1].slice(0, -1); // `ta.` -> "ta"
  const word = m[2] ?? '';
  const prev = tail[m.index - 1];
  if (prev !== undefined && /[\w#.]/.test(prev)) return null; // 1e5, #ff0000, foo().bar

  const from = pos - word.length;
  if (qualifier) {
    if (!QUALIFIERS.has(qualifier)) return null;
    return { from, options: membersOf(qualifier).map(asCompletion) };
  }
  if (!word && !explicit) return null;

  // first come the script's own names, then keywords and types; a built-in name of the same spelling is dropped
  const options = new Map<string, PineCompletion>();
  const put = (c: PineCompletion) => {
    if (!options.has(c.label)) options.set(c.label, c);
  };
  for (const d of declaredNames(text)) {
    if (d.name === word) continue; // the word being typed is no suggestion for itself
    put({ label: d.name, type: d.kind === 'function' ? 'function' : d.kind === 'type' ? 'type' : 'variable', detail: d.kind === 'function' ? signature(d.params) : undefined, boost: 1 });
  }
  KEYWORDS.forEach((label) => put({ label, type: 'keyword' }));
  LITERALS.forEach((label) => put({ label, type: 'keyword' }));
  TYPE_WORDS.forEach((label) => put({ label, type: 'type' }));
  membersOf('').forEach((member) => put(asCompletion(member)));
  return { from, options: [...options.values()] };
}
