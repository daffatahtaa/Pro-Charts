// Syntax tree of a Pine script. Every node has a unique id (used to key per-call-site state),
// and the line and column it starts at.

export interface NodeBase {
  id: number;
  line: number;
  col: number;
  /** filled in by the checker: how the interpreter resolves this node */
  res?: any;
}

export interface NumLit extends NodeBase { type: 'Num'; value: number; isInt: boolean }
export interface StrLit extends NodeBase { type: 'Str'; value: string }
export interface BoolLit extends NodeBase { type: 'Bool'; value: boolean }
export interface ColorLit extends NodeBase { type: 'Color'; value: string }
export interface Ident extends NodeBase { type: 'Ident'; name: string }
export interface Unary extends NodeBase { type: 'Unary'; op: '-' | '+' | 'not'; arg: Expr }
export interface Binary extends NodeBase { type: 'Binary'; op: string; left: Expr; right: Expr }
export interface Ternary extends NodeBase { type: 'Ternary'; cond: Expr; then: Expr; else: Expr }
export interface Index extends NodeBase { type: 'Index'; object: Expr; index: Expr }
export interface Member extends NodeBase { type: 'Member'; object: Expr; prop: string }
export interface Arg { name?: string; value: Expr }
export interface Call extends NodeBase { type: 'Call'; callee: Expr; args: Arg[]; typeArgs?: string[] }
export interface TupleExpr extends NodeBase { type: 'Tuple'; items: Expr[] }
export interface IfExpr extends NodeBase {
  type: 'If';
  branches: Array<{ cond: Expr; body: Stmt[] }>;
  else?: Stmt[];
}
export interface SwitchExpr extends NodeBase {
  type: 'Switch';
  subject?: Expr;
  cases: Array<{ test?: Expr; body: Stmt[] }>;
}
export interface ForExpr extends NodeBase {
  type: 'For';
  varName: string;
  from: Expr;
  to: Expr;
  by?: Expr;
  body: Stmt[];
}
export interface ForInExpr extends NodeBase {
  type: 'ForIn';
  indexName?: string;
  varName: string;
  iter: Expr;
  body: Stmt[];
}
export interface WhileExpr extends NodeBase { type: 'While'; cond: Expr; body: Stmt[] }

export type Expr =
  | NumLit | StrLit | BoolLit | ColorLit | Ident | Unary | Binary | Ternary | Index | Member
  | Call | TupleExpr | IfExpr | SwitchExpr | ForExpr | ForInExpr | WhileExpr;

export interface Param { name: string; typeStr?: string; default?: Expr }

export interface VarDecl extends NodeBase {
  type: 'VarDecl';
  name: string;
  init: Expr;
  mode: '' | 'var' | 'varip';
  typeStr?: string;
}
export interface TupleDecl extends NodeBase { type: 'TupleDecl'; names: string[]; init: Expr }
export interface Assign extends NodeBase {
  type: 'Assign';
  target: Expr; // Ident or Member
  op: ':=' | '+=' | '-=' | '*=' | '/=' | '%=' | '=';
  value: Expr;
}
export interface ExprStmt extends NodeBase { type: 'ExprStmt'; expr: Expr }
export interface FuncDef extends NodeBase {
  type: 'FuncDef';
  name: string;
  params: Param[];
  body: Stmt[];
  isMethod: boolean;
  exported: boolean;
}
export interface TypeDef extends NodeBase {
  type: 'TypeDef';
  name: string;
  fields: Array<{ name: string; typeStr: string; default?: Expr }>;
  exported: boolean;
}
export interface EnumDef extends NodeBase {
  type: 'EnumDef';
  name: string;
  members: Array<{ name: string; title?: Expr }>;
  exported: boolean;
}
export interface ImportStmt extends NodeBase { type: 'Import'; path: string; alias: string }
export interface BreakStmt extends NodeBase { type: 'Break' }
export interface ContinueStmt extends NodeBase { type: 'Continue' }

export type Stmt =
  | VarDecl | TupleDecl | Assign | ExprStmt | FuncDef | TypeDef | EnumDef | ImportStmt | BreakStmt | ContinueStmt;

export interface Program {
  body: Stmt[];
  nodeCount: number;
}
