// Static pass over the syntax tree: scopes and slots, name resolution (with the renames of older
// versions), argument binding, script metadata (title, inputs, number of plots). A name that is not
// Pine is reported here with its line, so `x = globalThis.process` never reaches the interpreter.

import * as A from './ast';
import { constantValue, FnSpec, isConstant, isNamespace, lookupFn, lookupVar, SERIES_NAMES } from './builtins';
import type { DrawingLimits } from './drawings';
import { PineSyntaxError } from './lexer';
import { parse } from './parser';
import type { PineInputDef } from './pineTypes';
import { detectVersion, LEGACY_ARG_ORDER, PARAM_ALIASES, PineVer, renameBare, stripBom, versionRules, VersionRules } from './versions';

export interface CompiledScript {
  version: PineVer;
  rules: VersionRules;
  program: A.Program;
  kind: 'indicator' | 'strategy' | 'library';
  title: string;
  shortTitle: string;
  overlay: boolean;
  inputs: PineInputDef[];
  globalSlots: number;
  types: Map<string, A.TypeDef>;
  enums: Map<string, A.EnumDef>;
  methods: Map<string, A.FuncDef[]>;
  meta: ScriptMeta;
  warnings: string[];
  /** true when the script calls strategy.* order functions */
  usesStrategy: boolean;
}

export interface ScriptMeta {
  plots: number;
  fills: number;
  shapes: number;
  hlines: number;
  candles: number;
  bgcolors: number;
  barcolors: number;
  /** title and call-site number of every plot() */
  plotInfo: Array<{ site: number; title: string }>;
  /** some output asks to be drawn on the main chart (force_overlay) */
  forceOverlay: boolean;
  /** indicator(max_labels_count=..., ...) when given as plain numbers */
  drawingLimits: Partial<DrawingLimits>;
  /** the script calls alert() somewhere */
  callsAlert: boolean;
}

interface Frame { nslots: number; isGlobal: boolean }
interface VarInfo { name: string; slot: number; frame: Frame; intLike?: boolean; /** its value, while it is a constant known before the script runs */ lit?: any }

class Scope {
  vars = new Map<string, VarInfo>();
  constructor(public parent: Scope | null, public frame: Frame) {}
  lookup(name: string): VarInfo | undefined {
    for (let s: Scope | null = this; s; s = s.parent) {
      const v = s.vars.get(name);
      if (v) return v;
    }
    return undefined;
  }
}

/** calls that place orders: only a strategy may make them */
const ORDER_FUNCS = new Set(['strategy.entry', 'strategy.order', 'strategy.exit', 'strategy.close', 'strategy.close_all', 'strategy.cancel', 'strategy.cancel_all']);
/** the limit on request.* calls in one script */
const MAX_REQUEST_CALLS = 40;
const SITE_FUNCS = new Set(['plot', 'plotshape', 'plotchar', 'plotarrow', 'plotcandle', 'plotbar', 'hline', 'fill', 'bgcolor', 'barcolor']);
const DECL_FUNCS = new Set(['indicator', 'strategy', 'library']);
/** built-ins that give the same value for the same arguments, so a constant argument list gives a constant */
const PURE_CALLS = /^(color\.(new|rgb)|math\.(abs|acos|asin|atan|avg|ceil|cos|exp|floor|log|log10|max|min|pow|round|sign|sin|sqrt|tan|todegrees|toradians))$/;
/** constructors of drawing objects; they take force_overlay like the plot family does */
const DRAWING_NEW = new Set(['label.new', 'line.new', 'box.new', 'table.new', 'polyline.new']);
const LIMIT_PARAMS: Array<[string, keyof DrawingLimits]> = [['max_labels_count', 'labels'], ['max_lines_count', 'lines'], ['max_boxes_count', 'boxes'], ['max_polylines_count', 'polylines']];

function flatten(e: A.Expr): string[] | null {
  if (e.type === 'Ident') return [e.name];
  if (e.type === 'Member') {
    const base = flatten(e.object);
    return base ? [...base, e.prop] : null;
  }
  return null;
}

class Checker {
  readonly rules: VersionRules;
  warnings: string[] = [];
  inputs: PineInputDef[] = [];
  funcs = new Map<string, A.FuncDef>();
  methods = new Map<string, A.FuncDef[]>();
  types = new Map<string, A.TypeDef>();
  enums = new Map<string, A.EnumDef>();
  imports = new Set<string>();
  private requestCalls = 0;
  meta: ScriptMeta = { plots: 0, fills: 0, shapes: 0, hlines: 0, candles: 0, bgcolors: 0, barcolors: 0, plotInfo: [], forceOverlay: false, drawingLimits: {}, callsAlert: false };
  kind: CompiledScript['kind'] = 'indicator';
  title = 'Script';
  shortTitle = '';
  overlay = false;
  usesStrategy = false;
  private siteCounter = 0;
  private globalFrame: Frame = { nslots: 0, isGlobal: true };
  private frame: Frame = this.globalFrame;
  private scope = new Scope(null, this.globalFrame);
  private curDeclName: string | undefined;
  private warned = new Set<string>();

  constructor(readonly version: PineVer, readonly program: A.Program) {
    this.rules = versionRules(version);
  }

  get globalSlots(): number {
    return this.globalFrame.nslots;
  }

  private err(msg: string, n: { line: number; col: number }): never {
    throw new PineSyntaxError(msg, n.line, n.col);
  }
  private warn(msg: string): void {
    if (!this.warned.has(msg)) {
      this.warned.add(msg);
      this.warnings.push(msg);
    }
  }

  run(): void {
    for (const s of this.program.body) this.stmt(s);
  }

  // ----------------------------------------------------------------- scopes

  private declare(name: string, intLike = false): VarInfo {
    const existing = this.scope.vars.get(name);
    if (existing) return existing;
    const info: VarInfo = { name, slot: this.frame.nslots++, frame: this.frame, intLike };
    this.scope.vars.set(name, info);
    return info;
  }
  private push(): void {
    this.scope = new Scope(this.scope, this.frame);
  }
  private pop(): void {
    this.scope = this.scope.parent!;
  }
  private block(body: A.Stmt[]): void {
    this.push();
    for (const s of body) this.stmt(s);
    this.pop();
  }
  private hiddenSlot(): { g: boolean; slot: number } {
    return { g: this.frame.isGlobal, slot: this.frame.nslots++ };
  }

  // ------------------------------------------------------------ statements

  private stmt(s: A.Stmt): void {
    switch (s.type) {
      case 'VarDecl': {
        let info = this.scope.vars.get(s.name);
        if (!info && this.rules.selfReference) info = this.declare(s.name);
        this.curDeclName = s.init.type === 'Call' ? s.name : undefined;
        this.expr(s.init);
        this.curDeclName = undefined;
        if (!info) info = this.declare(s.name);
        info.lit = this.literal(s.init);
        if (s.init.type === 'Num' && s.init.isInt) info.intLike = true;
        if (s.init.type === 'Call' && s.init.res?.inputType && /^(int|integer)$/.test(s.init.res.inputType)) info.intLike = true;
        s.res = { g: info.frame.isGlobal, slot: info.slot };
        return;
      }
      case 'TupleDecl': {
        this.expr(s.init);
        const slots = s.names.map((n) => (n === '_' ? -1 : this.declare(n).slot));
        s.res = { g: this.frame.isGlobal, slots };
        return;
      }
      case 'Assign': {
        this.expr(s.value);
        if (s.target.type === 'Ident') {
          const info = this.scope.lookup(s.target.name);
          if (!info) this.err(`Undeclared identifier '${s.target.name}'`, s.target);
          if (info.frame.isGlobal && !this.frame.isGlobal) this.err(`Cannot modify the global variable '${info.name}' inside a function`, s.target);
          info.lit = undefined;
          s.res = { field: false, g: info.frame.isGlobal, slot: info.slot };
        } else {
          this.expr((s.target as A.Member).object);
          s.res = { field: true };
        }
        return;
      }
      case 'ExprStmt':
        this.expr(s.expr);
        return;
      case 'FuncDef':
        this.funcDef(s);
        return;
      case 'TypeDef': {
        this.types.set(s.name, s);
        for (const f of s.fields) if (f.default) this.expr(f.default);
        return;
      }
      case 'EnumDef':
        this.enums.set(s.name, s);
        for (const m of s.members) if (m.title) this.expr(m.title);
        return;
      case 'Import':
        this.imports.add(s.alias);
        this.warn(`import "${s.path}": the library is not downloaded; paste its code into this script to use ${s.alias}.*`);
        return;
      case 'Break':
      case 'Continue':
        return;
    }
  }

  private funcDef(s: A.FuncDef): void {
    const saveFrame = this.frame;
    const saveScope = this.scope;
    this.frame = { nslots: 0, isGlobal: false };
    this.scope = new Scope(saveScope, this.frame);
    // a parameter is taken for an integer where rsi(a, b) has to tell a length from a series
    const paramSlots = s.params.map((p) => this.declare(p.name, true).slot);
    for (const p of s.params) if (p.default) this.expr(p.default);
    for (const b of s.body) this.stmt(b);
    s.res = { nslots: this.frame.nslots, paramSlots };
    this.frame = saveFrame;
    this.scope = saveScope;
    if (s.isMethod) {
      const list = this.methods.get(s.name) ?? [];
      list.push(s);
      this.methods.set(s.name, list);
    } else {
      this.funcs.set(s.name, s);
    }
  }

  // ----------------------------------------------------------- expressions

  private expr(e: A.Expr): void {
    switch (e.type) {
      case 'Num':
      case 'Str':
      case 'Bool':
      case 'Color':
        return;
      case 'Ident':
        this.ident(e);
        return;
      case 'Unary':
        this.expr(e.arg);
        return;
      case 'Binary':
        this.expr(e.left);
        this.expr(e.right);
        if (e.op === '/' && this.rules.intDivTruncate && this.constInt(e.left) !== undefined && this.constInt(e.right) !== undefined) e.res = { trunc: true };
        return;
      case 'Ternary':
        this.expr(e.cond);
        this.expr(e.then);
        this.expr(e.else);
        return;
      case 'Tuple':
        e.items.forEach((i) => this.expr(i));
        return;
      case 'Index':
        this.index(e);
        return;
      case 'Member':
        this.member(e);
        return;
      case 'Call':
        this.call(e);
        return;
      case 'If':
        for (const b of e.branches) {
          this.expr(b.cond);
          this.block(b.body);
        }
        if (e.else) this.block(e.else);
        return;
      case 'Switch':
        if (e.subject) this.expr(e.subject);
        for (const c of e.cases) {
          if (c.test) this.expr(c.test);
          this.block(c.body);
        }
        return;
      case 'For': {
        this.expr(e.from);
        this.expr(e.to);
        if (e.by) this.expr(e.by);
        this.push();
        const info = this.declare(e.varName, true);
        e.res = { g: this.frame.isGlobal, slot: info.slot };
        for (const s of e.body) this.stmt(s);
        this.pop();
        return;
      }
      case 'ForIn': {
        this.expr(e.iter);
        this.push();
        const v = this.declare(e.varName);
        const i = e.indexName ? this.declare(e.indexName, true) : undefined;
        e.res = { g: this.frame.isGlobal, slot: v.slot, indexSlot: i?.slot };
        for (const s of e.body) this.stmt(s);
        this.pop();
        return;
      }
      case 'While':
        this.expr(e.cond);
        this.block(e.body);
        return;
    }
  }

  private constInt(e: A.Expr): number | undefined {
    if (e.type === 'Num') return e.isInt ? e.value : undefined;
    if (e.type === 'Ident') {
      const info = this.scope.lookup(e.name);
      return info?.intLike && typeof info.lit === 'number' ? info.lit : undefined;
    }
    if (e.type === 'Unary' && e.op === '-') {
      const v = this.constInt(e.arg);
      return v === undefined ? undefined : -v;
    }
    if (e.type === 'Binary' && (e.op === '+' || e.op === '-' || e.op === '*')) {
      const a = this.constInt(e.left);
      const b = this.constInt(e.right);
      if (a === undefined || b === undefined) return undefined;
      return e.op === '+' ? a + b : e.op === '-' ? a - b : a * b;
    }
    return undefined;
  }

  private ident(e: A.Ident): void {
    const info = this.scope.lookup(e.name);
    if (info) {
      e.res = { k: 'var', g: info.frame.isGlobal, slot: info.slot };
      return;
    }
    if (this.enums.has(e.name) || this.types.has(e.name)) {
      e.res = { k: 'ns', name: e.name };
      return;
    }
    const renamed = renameBare(e.name, this.version, false);
    const name = renamed ?? e.name;
    if (name === 'na') {
      e.res = { k: 'const', value: NaN };
      return;
    }
    const v = lookupVar(name);
    if (v) {
      this.useBuiltin(v.name, v.unsupported, e);
      e.res = { k: 'bvar', name: v.name, series: SERIES_NAMES.has(v.name), stateful: v.stateful };
      return;
    }
    if (isConstant(name)) {
      e.res = { k: 'const', value: constantValue(name, this.rules.palette) };
      return;
    }
    if (isNamespace(name)) {
      e.res = { k: 'ns', name };
      return;
    }
    this.err(`Undeclared identifier '${e.name}'`, e);
  }

  private useBuiltin(name: string, unsupported: string | undefined, at: { line: number }): void {
    if (unsupported) this.warn(`'${name}' is ${unsupported}; it returns na (line ${at.line})`);
    if (name.startsWith('strategy.') && name !== 'strategy.initial_capital') this.usesStrategy = true;
  }

  private member(e: A.Member): void {
    const path = flatten(e);
    if (path && !this.scope.lookup(path[0])) {
      const root = path[0];
      if (this.enums.has(root) && path.length === 2) {
        const en = this.enums.get(root)!;
        if (!en.members.some((m) => m.name === path[1])) this.err(`'${path[1]}' is not a member of enum ${root}`, e);
        e.res = { k: 'enumval', enumName: root, member: path[1] };
        return;
      }
      const full = path.join('.');
      const v = lookupVar(full);
      if (v) {
        this.useBuiltin(v.name, v.unsupported, e);
        e.res = { k: 'bvar', name: v.name, series: SERIES_NAMES.has(v.name), stateful: v.stateful };
        return;
      }
      if (isConstant(full)) {
        e.res = { k: 'const', value: constantValue(full, this.rules.palette) };
        return;
      }
      if (this.imports.has(root)) this.err(`'${root}' is an imported library that is not available`, e);
      this.err(`Undeclared identifier '${full}'`, e);
    }
    this.expr(e.object);
    e.res = { k: 'field' };
  }

  private index(e: A.Index): void {
    this.expr(e.index);
    const base = e.object;
    this.expr(base);
    if (base.type === 'Ident' && base.res?.k === 'var') {
      e.res = { mode: 'slot', g: base.res.g, slot: base.res.slot };
    } else if ((base.type === 'Ident' || base.type === 'Member') && base.res?.k === 'bvar' && base.res.series) {
      e.res = { mode: 'series', name: base.res.name };
    } else {
      const h = this.hiddenSlot();
      e.res = { mode: 'hidden', g: h.g, slot: h.slot };
    }
  }

  // ----------------------------------------------------------------- calls

  private bind(spec: { name: string; params: string[]; variadic?: boolean }, args: A.Arg[], at: A.Call, legacy: boolean): number[] {
    const map: number[] = [];
    let pos = 0;
    const order = legacy ? LEGACY_ARG_ORDER[spec.name] : undefined;
    const alias = PARAM_ALIASES[spec.name];
    for (const a of args) {
      if (spec.variadic) {
        if (a.name) this.err(`${spec.name}() does not take named arguments`, at);
        map.push(pos++);
        continue;
      }
      let idx: number;
      if (a.name) {
        const name = alias?.[a.name] ?? a.name;
        idx = spec.params.indexOf(name);
        if (idx < 0) this.err(`Unknown argument '${a.name}' in the call to ${spec.name}()`, at);
      } else if (order) {
        idx = spec.params.indexOf(order[pos++] ?? '');
        if (idx < 0) this.err(`Too many arguments in the call to ${spec.name}()`, at);
      } else {
        idx = pos++;
        if (idx >= spec.params.length) this.err(`Too many arguments in the call to ${spec.name}()`, at);
      }
      map.push(idx);
    }
    return map;
  }

  private call(e: A.Call): void {
    const callee = e.callee;
    const path = flatten(callee);

    // user-defined function
    if (callee.type === 'Ident' && !this.scope.lookup(callee.name)) {
      const uf = this.funcs.get(callee.name);
      if (uf) return this.userCall(e, uf);
    }
    if (callee.type === 'Member' && path && !this.scope.lookup(path[0])) {
      if (path.length === 2 && this.types.has(path[0]) && path[1] === 'new') return this.typeNew(e, this.types.get(path[0])!);
      if (path.length === 2 && this.imports.has(path[0]) && this.funcs.has(path[1])) return this.userCall(e, this.funcs.get(path[1])!);
    }

    // built-in function by name
    let fname: string | undefined;
    if (callee.type === 'Ident') {
      if (this.scope.lookup(callee.name)) this.err(`'${callee.name}' is a variable, not a function`, e);
      if (callee.name === 'offset' && this.version <= 4 && e.args.length === 2 && !e.args[0].name) {
        // offset(x, n) is x[n]
        const arg0 = e.args[0].value;
        const arg1 = e.args[1].value;
        const idx = e as unknown as A.Index;
        Object.assign(idx, { type: 'Index', object: arg0, index: arg1 });
        delete (e as any).callee;
        delete (e as any).args;
        return this.index(idx);
      }
      fname = renameBare(callee.name, this.version, true) ?? callee.name;
    } else if (path && !this.scope.lookup(path[0])) {
      fname = path.join('.');
    }
    if (fname !== undefined) {
      const spec = lookupFn(fname);
      if (!spec) this.err(`Could not find function or function reference '${path ? path.join('.') : fname}'`, e);
      return this.builtinCall(e, spec);
    }

    // method call on a value
    if (callee.type === 'Member') {
      this.expr(callee.object);
      e.args.forEach((a) => this.expr(a.value));
      e.res = { k: 'method', name: callee.prop, named: e.args.some((a) => a.name) };
      return;
    }
    this.expr(callee); // an unknown name inside reports itself first
    this.err('This expression cannot be called', e);
  }

  private builtinCall(e: A.Call, spec0: FnSpec): void {
    let spec = spec0;
    const name = spec.name;
    if (name === 'fill' && (e.args.some((a) => a.name && /^(top_value|bottom_value|top_color|bottom_color)$/.test(a.name)) || (e.args.length >= 6 && !e.args.some((a) => a.name)))) {
      spec = lookupFn('fill.gradient')!;
    }
    if (spec.unsupported) this.useBuiltin(name, spec.unsupported, e);
    else if (name.startsWith('strategy.') && name !== 'strategy') this.usesStrategy = true;
    const legacy = this.version <= 4 && Boolean(LEGACY_ARG_ORDER[name]);
    const map = this.bind(spec, e.args, e, legacy);
    const res: Record<string, any> = { k: 'builtin', spec, map, nparams: Math.max(spec.params.length, map.length) };
    e.res = res;

    if (DECL_FUNCS.has(name)) this.declaration(e, spec);
    if (SITE_FUNCS.has(spec.name) || spec.name === 'fill.gradient') {
      res.site = ++this.siteCounter;
      const m = this.meta;
      const forced = this.argFor(e, spec, map, 'force_overlay');
      if (forced && this.literal(forced) !== false) m.forceOverlay = true;
      if (spec.name === 'plot') {
        m.plots++;
        const t = this.literal(this.argFor(e, spec, map, 'title'));
        m.plotInfo.push({ site: res.site, title: typeof t === 'string' ? t : `Plot ${m.plots}` });
      }
      else if (spec.name === 'hline') m.hlines++;
      else if (spec.name === 'fill' || spec.name === 'fill.gradient') m.fills++;
      else if (spec.name === 'bgcolor') m.bgcolors++;
      else if (spec.name === 'barcolor') m.barcolors++;
      else if (spec.name === 'plotcandle' || spec.name === 'plotbar') m.candles++;
      else m.shapes++;
    }
    if (spec.name === 'alert') this.meta.callsAlert = true;
    if (ORDER_FUNCS.has(spec.name) && this.kind !== 'strategy') this.err(`${spec.name}() can only be used in a script declared with strategy(), not ${this.kind}()`, e);
    if (spec.name.startsWith('request.') || spec.name === 'security') {
      if (++this.requestCalls > MAX_REQUEST_CALLS) this.err(`A script may make at most ${MAX_REQUEST_CALLS} request.* calls`, e);
    }
    if (DRAWING_NEW.has(spec.name)) {
      const forced = this.argFor(e, spec, map, 'force_overlay');
      if (forced && this.literal(forced) !== false) this.meta.forceOverlay = true;
    }
    const isInput = name === 'input' || name.startsWith('input.');
    if (isInput) {
      // the default is read from its argument, which has to know what its names mean
      for (const a of e.args) this.expr(a.value);
      this.inputCall(e, spec, map);
    }
    if (name === 'ta.rsi' && this.rules.rsiRatioForm && e.args.length === 2 && !e.args[1].name) {
      if (!this.lengthLike(e.args[1].value)) res.rsiRatio = true;
    }
    if (!isInput) for (const a of e.args) this.expr(a.value);
  }

  /** whether an argument of rsi(a, b) is a length (a number the script fixes) and not a series: a literal, an integer variable or a calculation with them */
  private lengthLike(e: A.Expr): boolean {
    switch (e.type) {
      case 'Num': return true;
      case 'Ident': return Boolean(this.scope.lookup(e.name)?.intLike);
      case 'Unary': return this.lengthLike(e.arg);
      case 'Binary': return this.lengthLike(e.left) && this.lengthLike(e.right);
      case 'Ternary': return this.lengthLike(e.then) && this.lengthLike(e.else);
      default: return false;
    }
  }

  private userCall(e: A.Call, def: A.FuncDef): void {
    const map = this.bind({ name: def.name, params: def.params.map((p) => p.name) }, e.args, e, false);
    e.args.forEach((a) => this.expr(a.value));
    e.res = { k: 'user', def, map };
  }

  private typeNew(e: A.Call, def: A.TypeDef): void {
    const map = this.bind({ name: `${def.name}.new`, params: def.fields.map((f) => f.name) }, e.args, e, false);
    e.args.forEach((a) => this.expr(a.value));
    e.res = { k: 'typenew', def, map };
  }

  // ------------------------------------------------------- script metadata

  /** the value of an expression that is known before the script runs: a literal, a constant or an expression made of them */
  private literal(e: A.Expr | undefined): any {
    if (!e) return undefined;
    switch (e.type) {
      case 'Num': return e.value;
      case 'Str': return e.value;
      case 'Bool': return e.value;
      case 'Color': return e.value;
      case 'Unary': {
        const v = this.literal(e.arg);
        if (v === undefined) return undefined;
        if (e.op === 'not') return !v;
        return typeof v === 'number' ? (e.op === '-' ? -v : v) : undefined;
      }
      case 'Binary': {
        const a = this.literal(e.left);
        const b = a === undefined ? undefined : this.literal(e.right);
        return b === undefined ? undefined : this.fold(e.op, a, b, e.res?.trunc === true);
      }
      case 'Ternary': {
        const c = this.literal(e.cond);
        return c === undefined ? undefined : this.literal(c ? e.then : e.else);
      }
      case 'Member': {
        const path = flatten(e);
        if (path && isConstant(path.join('.'))) return constantValue(path.join('.'), this.rules.palette);
        return undefined;
      }
      case 'Ident':
        if (e.res?.k === 'const') return e.res.value === e.res.value ? e.res.value : undefined;
        return this.scope.lookup(e.name)?.lit;
      case 'Call':
        return this.foldCall(e);
      case 'Tuple':
        return e.items.map((i) => this.literal(i));
      default:
        return undefined;
    }
  }

  private fold(op: string, a: any, b: any, trunc: boolean): any {
    const num = (v: number) => (Number.isFinite(v) ? v : undefined);
    switch (op) {
      case '+': return typeof a === 'string' || typeof b === 'string' ? `${a}${b}` : num(Number(a) + Number(b));
      case '-': return num(Number(a) - Number(b));
      case '*': return num(Number(a) * Number(b));
      case '/': return num(trunc ? Math.trunc(Number(a) / Number(b)) : Number(a) / Number(b));
      case '%': {
        const x = Number(a);
        const d = Number(b);
        return num(this.rules.modFloor ? x - d * Math.floor(x / d) : x % d);
      }
      case '==': return a === b;
      case '!=': return a !== b;
      case '<': return a < b;
      case '>': return a > b;
      case '<=': return a <= b;
      case '>=': return a >= b;
      case 'and': return Boolean(a) && Boolean(b);
      case 'or': return Boolean(a) || Boolean(b);
    }
    return undefined;
  }

  /** a call of a built-in that only depends on its arguments (colours and arithmetic) with arguments that are constants */
  private foldCall(e: A.Call): any {
    const r = e.res;
    if (r?.k !== 'builtin' || !r.spec.impl || !PURE_CALLS.test(r.spec.name)) return undefined;
    const argv: any[] = new Array(r.spec.variadic ? e.args.length : r.nparams).fill(undefined);
    for (let i = 0; i < e.args.length; i++) {
      const v = this.literal(e.args[i].value);
      if (v === undefined) return undefined;
      argv[r.map[i]] = v;
    }
    try {
      const v = r.spec.impl(argv, { node: e, spec: r.spec } as any);
      return typeof v === 'number' && !Number.isFinite(v) ? undefined : v;
    } catch {
      return undefined;
    }
  }

  /** the built-in series an expression names (`hl2`), for an input that picks a source */
  private sourceName(e: A.Expr | undefined): string | undefined {
    return e?.type === 'Ident' && e.res?.k === 'bvar' && e.res.series ? e.res.name : undefined;
  }

  /** the argument bound to a parameter, positional or named */
  private argFor(e: A.Call, spec: { params: string[] }, map: number[], param: string): A.Expr | undefined {
    const idx = spec.params.indexOf(param);
    const at = map.indexOf(idx);
    return at >= 0 ? e.args[at].value : undefined;
  }

  private declaration(e: A.Call, spec: FnSpec): void {
    const map = e.res.map as number[];
    const title = this.literal(this.argFor(e, spec, map, 'title'));
    const short = this.literal(this.argFor(e, spec, map, 'shorttitle'));
    const overlay = this.literal(this.argFor(e, spec, map, 'overlay'));
    this.kind = spec.name === 'strategy' ? 'strategy' : spec.name === 'library' ? 'library' : 'indicator';
    if (typeof title === 'string') this.title = title;
    if (typeof short === 'string') this.shortTitle = short;
    this.overlay = overlay === true;
    for (const [param, kind] of LIMIT_PARAMS) {
      const v = this.literal(this.argFor(e, spec, map, param));
      if (typeof v === 'number' && v >= 1) this.meta.drawingLimits[kind] = v;
    }
  }

  private inputCall(e: A.Call, spec: FnSpec, map: number[]): void {
    const name = spec.name;
    const typeName = name === 'input' ? undefined : name.slice('input.'.length);
    const defExpr = this.argFor(e, spec, map, 'defval') ?? e.args[0]?.value;
    const series = this.sourceName(defExpr);
    const folded = this.literal(defExpr);
    let type = typeName;
    if (!type) {
      const t = this.literal(this.argFor(e, spec, map, 'type'));
      if (typeof t === 'string') type = t === 'integer' ? 'int' : t === 'resolution' ? 'timeframe' : t;
      else if (series) type = 'source';
      else if (typeof folded === 'number') type = this.constInt(defExpr!) !== undefined ? 'int' : 'float';
      else if (typeof folded === 'boolean') type = 'bool';
      else if (typeof folded === 'string') type = defExpr!.type === 'Color' || (defExpr!.type !== 'Str' && /^(#[0-9a-f]{6}|rgba?\()/i.test(folded)) ? 'color' : 'string';
      else type = 'float';
    }
    e.res!.inputType = type;
    e.res!.inputIndex = this.inputs.length;

    const kind = (['int', 'float', 'bool', 'string', 'source', 'color'] as const).includes(type as any)
      ? (type as PineInputDef['type'])
      : type === 'price' ? 'float' : type === 'time' ? 'int' : 'string';
    let defaultVal: any = series ?? folded;
    const wanted = kind === 'int' || kind === 'float' ? 'number' : kind === 'bool' ? 'boolean' : 'string';
    if (typeof defaultVal !== wanted) {
      // not known before the run: shown as a neutral value, and the run takes it for "unchanged"
      defaultVal = kind === 'int' || kind === 'float' ? 0 : kind === 'bool' ? false : kind === 'source' ? 'close' : kind === 'color' ? '#2962FF' : '';
      e.res!.inputPlaceholder = defaultVal;
    }
    const titleLit = this.literal(this.argFor(e, spec, map, 'title'));
    const optionsExpr = this.argFor(e, spec, map, 'options');
    const third = e.args[2] && !e.args[2].name && e.args[2].value.type === 'Tuple' ? e.args[2].value : undefined;
    const options = this.literal(optionsExpr ?? third);
    const def: PineInputDef = {
      varName: this.curDeclName ?? (typeof titleLit === 'string' ? titleLit : `input${this.inputs.length + 1}`),
      title: typeof titleLit === 'string' ? titleLit : this.curDeclName ?? `Input ${this.inputs.length + 1}`,
      type: kind,
      defaultVal,
    };
    if (Array.isArray(options)) def.options = options.map(String);
    const mn = this.literal(third ? undefined : this.argFor(e, spec, map, 'minval'));
    const mx = this.literal(third ? undefined : this.argFor(e, spec, map, 'maxval'));
    const st = this.literal(third ? undefined : this.argFor(e, spec, map, 'step'));
    if (typeof mn === 'number') def.minval = mn;
    if (typeof mx === 'number') def.maxval = mx;
    if (typeof st === 'number') def.step = st;
    const g = this.literal(this.argFor(e, spec, map, 'group'));
    if (typeof g === 'string') def.group = g;
    this.inputs.push(def);
  }
}

/** `assumed` is the version of a script that has no `//@version` line */
export function compileScript(source: string, assumed?: PineVer): CompiledScript {
  const text = stripBom(source);
  const version = detectVersion(text, assumed);
  const program = parse(text);
  const ck = new Checker(version, program);
  ck.run();
  return {
    version,
    rules: ck.rules,
    program,
    kind: ck.kind,
    title: ck.title,
    shortTitle: ck.shortTitle,
    overlay: ck.overlay,
    inputs: ck.inputs,
    globalSlots: ck.globalSlots,
    types: ck.types,
    enums: ck.enums,
    methods: ck.methods,
    meta: ck.meta,
    warnings: ck.warnings,
    usesStrategy: ck.usesStrategy,
  };
}
