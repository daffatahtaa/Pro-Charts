// The names of Pine v6 as the editor needs them, for completion and for colouring. They come from
// the generated reference tables (../v6Names.ts), so a regenerated table needs no change here.
import { V6_CONSTANTS, V6_FUNCTIONS, V6_VARIABLES } from '../v6Names';

export type NameKind = 'function' | 'variable' | 'constant';

export interface PineName {
  /** the name as written in a script: "ta.sma", "close" */
  name: string;
  kind: NameKind;
  /** parameter names of a function, in call order */
  params: string[];
}

/** a member of a namespace, or a name of the top level */
export interface Member {
  label: string;
  kind: NameKind | 'namespace';
  params: string[];
}

export const KEYWORDS = [
  'if', 'else', 'for', 'to', 'by', 'in', 'while', 'switch', 'break', 'continue', 'var', 'varip',
  'import', 'export', 'method', 'type', 'enum', 'and', 'or', 'not', 'as',
];
export const LITERALS = ['true', 'false', 'na'];
export const TYPE_WORDS = ['int', 'float', 'bool', 'string', 'color', 'array', 'map', 'matrix', 'series', 'simple', 'const'];

export const KEYWORD_SET: ReadonlySet<string> = new Set(KEYWORDS);
export const TYPE_SET: ReadonlySet<string> = new Set(TYPE_WORDS);

/** "array.new<type>" is written array.new<float>(...): the type argument is no part of the name */
const bare = (name: string) => name.replace(/<.*$/, '');

/** "id:array<int/float>|val?:series int/float" -> ["id", "val"] */
function paramNames(spec: string): string[] {
  if (!spec) return [];
  return spec.split('|').map((p) => {
    const colon = p.indexOf(':');
    return (colon < 0 ? p : p.slice(0, colon)).replace(/\?$/, '');
  });
}

const table = new Map<string, PineName>();
for (const [name, spec] of Object.entries(V6_FUNCTIONS)) {
  table.set(bare(name), { name: bare(name), kind: 'function', params: paramNames(spec) });
}
for (const name of V6_CONSTANTS) if (!table.has(name)) table.set(name, { name, kind: 'constant', params: [] });
for (const name of V6_VARIABLES) if (!table.has(name)) table.set(name, { name, kind: 'variable', params: [] });

/** every built-in name once; a name that is both a function and a variable (na) is a function */
export const PINE_NAMES: readonly PineName[] = [...table.values()];

/** looks a full name up: "ta.sma" */
export const nameInfo = (name: string): PineName | undefined => table.get(name);

/** every dotted prefix of a name: "ta", "strategy", "strategy.closedtrades" */
export const QUALIFIERS: ReadonlySet<string> = new Set(
  PINE_NAMES.flatMap(({ name }) => {
    const parts = name.split('.');
    return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('.'));
  })
);

const membersCache = new Map<string, Member[]>();

/**
 * What can follow `qualifier + "."`: the names directly below it and, where the names go deeper, the
 * sub-namespace. With an empty qualifier these are the names of the top level.
 */
export function membersOf(qualifier: string): Member[] {
  const cached = membersCache.get(qualifier);
  if (cached) return cached;
  const prefix = qualifier ? `${qualifier}.` : '';
  const found = new Map<string, Member>();
  for (const n of PINE_NAMES) {
    if (!n.name.startsWith(prefix)) continue;
    const rest = n.name.slice(prefix.length);
    const dot = rest.indexOf('.');
    if (dot < 0) found.set(rest, { label: rest, kind: n.kind, params: n.params });
    else if (!found.has(rest.slice(0, dot))) found.set(rest.slice(0, dot), { label: rest.slice(0, dot), kind: 'namespace', params: [] });
  }
  const members = [...found.values()];
  membersCache.set(qualifier, members);
  return members;
}

/** "(source, length)"; a long list is cut so that the completion popup stays narrow */
export function signature(params: readonly string[], max = 5): string {
  return `(${params.slice(0, max).join(', ')}${params.length > max ? ', ...' : ''})`;
}
