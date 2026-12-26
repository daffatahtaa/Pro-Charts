// Pine Script parser: tokens -> syntax tree. One grammar for every language version; the checker
// and the interpreter apply the version differences.

import * as A from './ast';
import { PineSyntaxError, Token, tokenize } from './lexer';

const NOT_AN_IDENT = new Set(['else', 'var', 'varip', 'break', 'continue']);
const CONTROL_WORDS = new Set(['if', 'for', 'while', 'switch', 'true', 'false']);
const QUALIFIERS = new Set(['series', 'simple', 'const', 'input']);
const BIN_PREC: Record<string, number> = {
  or: 1, and: 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6,
};
const ASSIGN_OPS = new Set([':=', '+=', '-=', '*=', '/=', '%=']);

function describe(t: Token): string {
  if (t.type === 'nl') return 'end of line';
  if (t.type === 'eof') return 'end of script';
  if (t.type === 'indent') return 'indentation';
  if (t.type === 'dedent') return 'end of block';
  return `'${t.value}'`;
}

export function parse(source: string): A.Program {
  const p = new Parser(tokenize(source));
  return p.parseProgram();
}

class Parser {
  private pos = 0;
  private nextId = 1;
  constructor(private toks: Token[]) {}

  private peek(o = 0): Token {
    return this.toks[Math.min(this.pos + o, this.toks.length - 1)];
  }
  private next(): Token {
    const t = this.toks[this.pos];
    if (this.pos < this.toks.length - 1) this.pos++;
    return t;
  }
  private isOp(v: string, o = 0): boolean {
    const t = this.peek(o);
    return t.type === 'op' && t.value === v;
  }
  private isId(v?: string, o = 0): boolean {
    const t = this.peek(o);
    return t.type === 'id' && (v === undefined || t.value === v);
  }
  private err(msg: string, t: Token = this.peek()): never {
    throw new PineSyntaxError(msg, t.line, t.col);
  }
  private expectOp(v: string): Token {
    if (!this.isOp(v)) this.err(`Expected '${v}' but found ${describe(this.peek())}`);
    return this.next();
  }
  private expectIdent(what = 'a name'): Token {
    const t = this.peek();
    if (t.type !== 'id' || NOT_AN_IDENT.has(t.value)) this.err(`Expected ${what} but found ${describe(t)}`);
    return this.next();
  }
  private mk<T extends object>(t: { line: number; col: number }, props: T): T & A.NodeBase {
    return { id: this.nextId++, line: t.line, col: t.col, ...props };
  }

  parseProgram(): A.Program {
    const body: A.Stmt[] = [];
    while (this.peek().type !== 'eof') {
      if (this.peek().type === 'nl') {
        this.next();
        continue;
      }
      body.push(this.parseStatement());
    }
    return { body, nodeCount: this.nextId };
  }

  // ---------------------------------------------------------------- blocks

  private endStmt(): void {
    const prev = this.toks[this.pos - 1];
    if (prev && prev.type === 'dedent') return;
    const t = this.peek();
    if (t.type === 'nl') {
      this.next();
      return;
    }
    if (this.isOp(',')) {
      this.next();
      return;
    }
    if (t.type === 'dedent' || t.type === 'eof') return;
    this.err(`Unexpected ${describe(t)}`);
  }

  private parseBlock(): A.Stmt[] {
    if (this.peek().type !== 'nl') this.err(`Expected an indented block on the next line but found ${describe(this.peek())}`);
    this.next();
    if (this.peek().type !== 'indent') this.err('Expected an indented block');
    this.next();
    const body: A.Stmt[] = [];
    while (this.peek().type !== 'dedent' && this.peek().type !== 'eof') {
      if (this.peek().type === 'nl') {
        this.next();
        continue;
      }
      body.push(this.parseStatement());
    }
    if (this.peek().type === 'dedent') this.next();
    return body;
  }

  /** body after `=>`: an indented block, or one expression on the same line */
  private parseArrowBody(): A.Stmt[] {
    if (this.peek().type === 'nl') return this.parseBlock();
    const t = this.peek();
    const e = this.parseExpr();
    return [this.mk(t, { type: 'ExprStmt' as const, expr: e })];
  }

  // ------------------------------------------------------------ statements

  private parseStatement(): A.Stmt {
    const t = this.peek();
    if (t.type === 'indent') this.err('Unexpected indentation');
    if (t.type === 'id') {
      switch (t.value) {
        case 'break':
          this.next();
          this.endStmt();
          return this.mk(t, { type: 'Break' as const });
        case 'continue':
          this.next();
          this.endStmt();
          return this.mk(t, { type: 'Continue' as const });
        case 'import':
          if (this.peek(1).type === 'id') return this.parseImport();
          break;
        case 'export': {
          const nx = this.peek(1);
          if (nx.type === 'id') {
            this.next();
            return this.parseDefinition(true);
          }
          break;
        }
        case 'type':
        case 'enum':
        case 'method':
          if (this.isDefinitionStart()) return this.parseDefinition(false);
          break;
        case 'var':
        case 'varip':
          return this.parseDeclaration();
      }
      if (this.looksLikeFuncDef()) return this.parseFuncDef(false, false);
    }
    if (this.isOp('[') && this.looksLikeTupleDecl()) return this.parseTupleDecl();
    const typed = this.tryTypedDecl('');
    if (typed) return typed;
    return this.parseExprOrAssign();
  }

  private isDefinitionStart(): boolean {
    const t = this.peek();
    if (t.value === 'method') return this.peek(1).type === 'id' && this.isOp('(', 2);
    return this.peek(1).type === 'id' && this.peek(2).type === 'nl';
  }

  private parseDefinition(exported: boolean): A.Stmt {
    const t = this.peek();
    if (t.value === 'type' && this.isDefinitionStart()) return this.parseTypeDef(exported);
    if (t.value === 'enum' && this.isDefinitionStart()) return this.parseEnumDef(exported);
    if (t.value === 'method' && this.isDefinitionStart()) return this.parseFuncDef(true, exported);
    if (this.looksLikeFuncDef()) return this.parseFuncDef(false, exported);
    this.err(`Cannot export ${describe(t)}`);
  }

  private parseImport(): A.Stmt {
    const t = this.next();
    let path = '';
    while (this.peek().type !== 'nl' && this.peek().type !== 'eof' && !this.isId('as')) path += this.next().value;
    let alias = path.split('/').slice(-2, -1)[0] || path;
    if (this.isId('as')) {
      this.next();
      alias = this.expectIdent('an alias').value;
    }
    this.endStmt();
    return this.mk(t, { type: 'Import' as const, path, alias });
  }

  private parseTypeDef(exported: boolean): A.Stmt {
    const t = this.next();
    const name = this.expectIdent('a type name').value;
    if (this.peek().type !== 'nl') this.err('Expected a new line after the type name');
    this.next();
    if (this.peek().type !== 'indent') this.err('A type needs at least one indented field');
    this.next();
    const fields: A.TypeDef['fields'] = [];
    while (this.peek().type !== 'dedent' && this.peek().type !== 'eof') {
      if (this.peek().type === 'nl') {
        this.next();
        continue;
      }
      const typeStr = this.tryParseType();
      if (!typeStr) this.err('Expected a field type');
      const fname = this.expectIdent('a field name').value;
      let def: A.Expr | undefined;
      if (this.isOp('=')) {
        this.next();
        def = this.parseExpr();
      }
      fields.push({ name: fname, typeStr, default: def });
      this.endStmt();
    }
    if (this.peek().type === 'dedent') this.next();
    return this.mk(t, { type: 'TypeDef' as const, name, fields, exported });
  }

  private parseEnumDef(exported: boolean): A.Stmt {
    const t = this.next();
    const name = this.expectIdent('an enum name').value;
    this.next(); // nl
    if (this.peek().type !== 'indent') this.err('An enum needs at least one indented member');
    this.next();
    const members: A.EnumDef['members'] = [];
    while (this.peek().type !== 'dedent' && this.peek().type !== 'eof') {
      if (this.peek().type === 'nl') {
        this.next();
        continue;
      }
      const m = this.expectIdent('a member name').value;
      let title: A.Expr | undefined;
      if (this.isOp('=')) {
        this.next();
        title = this.parseExpr();
      }
      members.push({ name: m, title });
      this.endStmt();
    }
    if (this.peek().type === 'dedent') this.next();
    return this.mk(t, { type: 'EnumDef' as const, name, members, exported });
  }

  private looksLikeFuncDef(): boolean {
    if (this.peek().type !== 'id' || NOT_AN_IDENT.has(this.peek().value) || !this.isOp('(', 1)) return false;
    let depth = 0;
    for (let k = 1; ; k++) {
      const t = this.peek(k);
      if (t.type === 'eof' || t.type === 'nl') return false;
      if (t.type === 'op' && t.value === '(') depth++;
      else if (t.type === 'op' && t.value === ')') {
        depth--;
        if (depth === 0) return this.isOp('=>', k + 1);
      }
    }
  }

  private looksLikeTupleDecl(): boolean {
    let depth = 0;
    for (let k = 0; ; k++) {
      const t = this.peek(k);
      if (t.type === 'eof' || t.type === 'nl') return false;
      if (t.type === 'op' && t.value === '[') depth++;
      else if (t.type === 'op' && t.value === ']') {
        depth--;
        if (depth === 0) return this.isOp('=', k + 1);
      }
    }
  }

  private parseFuncDef(isMethod: boolean, exported: boolean): A.Stmt {
    const start = this.peek();
    if (isMethod) this.next();
    const name = this.expectIdent('a function name').value;
    this.expectOp('(');
    const params: A.Param[] = [];
    while (!this.isOp(')')) {
      const save = this.pos;
      let typeStr = this.tryParseType();
      if (typeStr !== undefined && this.peek().type !== 'id') {
        // it was the parameter name itself
        this.pos = save;
        typeStr = undefined;
      }
      const pname = this.expectIdent('a parameter name').value;
      let def: A.Expr | undefined;
      if (this.isOp('=')) {
        this.next();
        def = this.parseExpr();
      }
      params.push({ name: pname, typeStr, default: def });
      if (this.isOp(',')) this.next();
      else break;
    }
    this.expectOp(')');
    this.expectOp('=>');
    const body = this.parseArrowBody();
    this.endStmt();
    return this.mk(start, { type: 'FuncDef' as const, name, params, body, isMethod, exported });
  }

  /** `var`/`varip` declaration, with an optional type */
  private parseDeclaration(): A.Stmt {
    const kw = this.next();
    const mode = kw.value as 'var' | 'varip';
    const typed = this.tryTypedDecl(mode);
    if (typed) return typed;
    if (this.isOp('[')) this.err("'var' cannot be used with a tuple");
    const name = this.expectIdent('a variable name');
    if (!this.isOp('=')) this.err(`Expected '=' after '${name.value}' but found ${describe(this.peek())}`);
    this.next();
    const init = this.parseExpr();
    this.endStmt();
    return this.mk(kw, { type: 'VarDecl' as const, name: name.value, init, mode });
  }

  private tryTypedDecl(mode: '' | 'var' | 'varip'): A.Stmt | null {
    const save = this.pos;
    const t = this.peek();
    const typeStr = this.tryParseType();
    if (typeStr !== undefined && this.peek().type === 'id' && !NOT_AN_IDENT.has(this.peek().value) && this.isOp('=', 1)) {
      const name = this.next().value;
      this.next();
      const init = this.parseExpr();
      this.endStmt();
      return this.mk(t, { type: 'VarDecl' as const, name, init, mode, typeStr });
    }
    this.pos = save;
    return null;
  }

  /** Parses `[qualifier] name[.name][<args>][[]]`; undefined (position restored) when it is not a type. */
  private tryParseType(): string | undefined {
    const save = this.pos;
    while (this.peek().type === 'id' && QUALIFIERS.has(this.peek().value) && this.peek(1).type === 'id') this.next();
    const t = this.peek();
    if (t.type !== 'id' || NOT_AN_IDENT.has(t.value) || CONTROL_WORDS.has(t.value)) {
      this.pos = save;
      return undefined;
    }
    let name = this.next().value;
    while (this.isOp('.') && this.peek(1).type === 'id') {
      this.next();
      name += '.' + this.next().value;
    }
    if (this.isOp('<')) {
      this.next();
      const args: string[] = [];
      for (;;) {
        const a = this.tryParseType();
        if (a === undefined) {
          this.pos = save;
          return undefined;
        }
        args.push(a);
        if (this.isOp(',')) {
          this.next();
          continue;
        }
        break;
      }
      if (!this.isOp('>')) {
        this.pos = save;
        return undefined;
      }
      this.next();
      name += `<${args.join(',')}>`;
    }
    if (this.isOp('[') && this.isOp(']', 1)) {
      this.next();
      this.next();
      name += '[]';
    }
    return name;
  }

  private parseTupleDecl(): A.Stmt {
    const t = this.expectOp('[');
    const names: string[] = [];
    while (!this.isOp(']')) {
      names.push(this.expectIdent('a name').value);
      if (this.isOp(',')) this.next();
      else break;
    }
    this.expectOp(']');
    this.expectOp('=');
    const init = this.parseExpr();
    this.endStmt();
    return this.mk(t, { type: 'TupleDecl' as const, names, init });
  }

  private parseExprOrAssign(): A.Stmt {
    const t = this.peek();
    const lhs = this.parseExpr();
    const opTok = this.peek();
    if (opTok.type === 'op' && (opTok.value === '=' || ASSIGN_OPS.has(opTok.value))) {
      this.next();
      const value = this.parseExpr();
      this.endStmt();
      if (opTok.value === '=' && lhs.type === 'Ident') {
        return this.mk(t, { type: 'VarDecl' as const, name: lhs.name, init: value, mode: '' as const });
      }
      if (lhs.type !== 'Ident' && lhs.type !== 'Member') this.err('Invalid assignment target', t);
      return this.mk(t, { type: 'Assign' as const, target: lhs, op: opTok.value as A.Assign['op'], value });
    }
    this.endStmt();
    return this.mk(t, { type: 'ExprStmt' as const, expr: lhs });
  }

  // ----------------------------------------------------------- expressions

  parseExpr(): A.Expr {
    return this.parseTernary();
  }

  private parseTernary(): A.Expr {
    const cond = this.parseBinary(1);
    if (this.isOp('?')) {
      const q = this.next();
      const a = this.parseTernary();
      this.expectOp(':');
      const b = this.parseTernary();
      return this.mk(q, { type: 'Ternary' as const, cond, then: a, else: b });
    }
    return cond;
  }

  private parseBinary(minPrec: number): A.Expr {
    let left = this.parseUnary();
    for (;;) {
      const t = this.peek();
      if (t.type !== 'op') break;
      const prec = BIN_PREC[t.value];
      if (!prec || prec < minPrec) break;
      this.next();
      const right = this.parseBinary(prec + 1);
      left = this.mk(t, { type: 'Binary' as const, op: t.value, left, right });
    }
    return left;
  }

  private parseUnary(): A.Expr {
    const t = this.peek();
    if (t.type === 'op' && (t.value === '-' || t.value === '+' || t.value === 'not')) {
      this.next();
      const arg = this.parseUnary();
      return this.mk(t, { type: 'Unary' as const, op: t.value as '-' | '+' | 'not', arg });
    }
    return this.parsePostfix(this.parsePrimary());
  }

  private parsePostfix(base: A.Expr): A.Expr {
    let e = base;
    for (;;) {
      // an `if`/`for`/... block ends the statement: a `[` or `(` after it starts the next one
      if (this.toks[this.pos - 1].type === 'dedent') break;
      if (this.isOp('[')) {
        this.next();
        const index = this.parseExpr();
        this.expectOp(']');
        e = this.mk(e, { type: 'Index' as const, object: e, index });
      } else if (this.isOp('.') && this.peek(1).type === 'id') {
        this.next();
        const prop = this.next().value;
        e = this.mk(e, { type: 'Member' as const, object: e, prop });
      } else if (this.isOp('(')) {
        const args = this.parseArgs();
        e = this.mk(e, { type: 'Call' as const, callee: e, args });
      } else if (this.isOp('<') && (e.type === 'Ident' || e.type === 'Member')) {
        const typeArgs = this.tryTypeArgsBeforeCall();
        if (!typeArgs) break;
        const args = this.parseArgs();
        e = this.mk(e, { type: 'Call' as const, callee: e, args, typeArgs });
      } else break;
    }
    return e;
  }

  /** `<float>` or `<string, float>` directly before `(`; restores the position when it is a comparison. */
  private tryTypeArgsBeforeCall(): string[] | undefined {
    const save = this.pos;
    this.next();
    const out: string[] = [];
    for (;;) {
      const a = this.tryParseType();
      if (a === undefined) {
        this.pos = save;
        return undefined;
      }
      out.push(a);
      if (this.isOp(',')) {
        this.next();
        continue;
      }
      break;
    }
    if (!this.isOp('>') || !this.isOp('(', 1)) {
      this.pos = save;
      return undefined;
    }
    this.next();
    return out;
  }

  private parseArgs(): A.Arg[] {
    this.expectOp('(');
    const args: A.Arg[] = [];
    while (!this.isOp(')')) {
      if (this.peek().type === 'id' && this.isOp('=', 1)) {
        const name = this.next().value;
        this.next();
        args.push({ name, value: this.parseExpr() });
      } else {
        args.push({ value: this.parseExpr() });
      }
      if (this.isOp(',')) this.next();
      else break;
    }
    this.expectOp(')');
    return args;
  }

  private parsePrimary(): A.Expr {
    const t = this.peek();
    switch (t.type) {
      case 'num':
        this.next();
        return this.mk(t, { type: 'Num' as const, value: t.num as number, isInt: Boolean(t.isInt) });
      case 'str':
        this.next();
        return this.mk(t, { type: 'Str' as const, value: t.value });
      case 'color':
        this.next();
        return this.mk(t, { type: 'Color' as const, value: t.value });
      case 'id':
        switch (t.value) {
          case 'true':
          case 'false':
            this.next();
            return this.mk(t, { type: 'Bool' as const, value: t.value === 'true' });
          case 'if':
            return this.parseIf();
          case 'switch':
            return this.parseSwitch();
          case 'for':
            return this.parseFor();
          case 'while':
            return this.parseWhile();
        }
        if (NOT_AN_IDENT.has(t.value)) this.err(`Unexpected '${t.value}'`);
        this.next();
        return this.mk(t, { type: 'Ident' as const, name: t.value });
      case 'op':
        if (t.value === '(') {
          this.next();
          const e = this.parseExpr();
          this.expectOp(')');
          return e;
        }
        if (t.value === '[') {
          this.next();
          const items: A.Expr[] = [];
          while (!this.isOp(']')) {
            items.push(this.parseExpr());
            if (this.isOp(',')) this.next();
            else break;
          }
          this.expectOp(']');
          return this.mk(t, { type: 'Tuple' as const, items });
        }
    }
    return this.err(`Unexpected ${describe(t)}`);
  }

  private parseIf(): A.Expr {
    const t = this.next();
    const branches: A.IfExpr['branches'] = [];
    const cond = this.parseExpr();
    branches.push({ cond, body: this.parseBlock() });
    let elseBody: A.Stmt[] | undefined;
    while (this.isId('else')) {
      this.next();
      if (this.isId('if')) {
        this.next();
        const c = this.parseExpr();
        branches.push({ cond: c, body: this.parseBlock() });
        continue;
      }
      elseBody = this.parseBlock();
      break;
    }
    return this.mk(t, { type: 'If' as const, branches, else: elseBody });
  }

  private parseSwitch(): A.Expr {
    const t = this.next();
    let subject: A.Expr | undefined;
    if (this.peek().type !== 'nl') subject = this.parseExpr();
    if (this.peek().type !== 'nl') this.err('Expected a new line after switch');
    this.next();
    if (this.peek().type !== 'indent') this.err('A switch needs indented cases');
    this.next();
    const cases: A.SwitchExpr['cases'] = [];
    while (this.peek().type !== 'dedent' && this.peek().type !== 'eof') {
      if (this.peek().type === 'nl') {
        this.next();
        continue;
      }
      let test: A.Expr | undefined;
      if (!this.isOp('=>')) test = this.parseExpr();
      this.expectOp('=>');
      let body: A.Stmt[];
      if (this.peek().type === 'nl') body = this.parseBlock();
      else {
        const st = this.peek();
        const e = this.parseExpr();
        body = [this.mk(st, { type: 'ExprStmt' as const, expr: e })];
        this.endStmt();
      }
      cases.push({ test, body });
    }
    if (this.peek().type === 'dedent') this.next();
    return this.mk(t, { type: 'Switch' as const, subject, cases });
  }

  private parseFor(): A.Expr {
    const t = this.next();
    if (this.isOp('[')) {
      this.next();
      const indexName = this.expectIdent().value;
      this.expectOp(',');
      const varName = this.expectIdent().value;
      this.expectOp(']');
      if (!this.isId('in')) this.err("Expected 'in'");
      this.next();
      const iter = this.parseExpr();
      return this.mk(t, { type: 'ForIn' as const, indexName, varName, iter, body: this.parseBlock() });
    }
    const varName = this.expectIdent().value;
    if (this.isId('in')) {
      this.next();
      const iter = this.parseExpr();
      return this.mk(t, { type: 'ForIn' as const, varName, iter, body: this.parseBlock() });
    }
    this.expectOp('=');
    const from = this.parseExpr();
    if (!this.isId('to')) this.err("Expected 'to'");
    this.next();
    const to = this.parseExpr();
    let by: A.Expr | undefined;
    if (this.isId('by')) {
      this.next();
      by = this.parseExpr();
    }
    return this.mk(t, { type: 'For' as const, varName, from, to, by, body: this.parseBlock() });
  }

  private parseWhile(): A.Expr {
    const t = this.next();
    const cond = this.parseExpr();
    return this.mk(t, { type: 'While' as const, cond, body: this.parseBlock() });
  }
}
