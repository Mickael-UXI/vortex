import type { Span } from "../lexer/tokens.js";

/**
 * AST contract
 * ------------
 * Responsibility: describe the syntactic structure of a Vortex program. Pure data plus two
 *   exhaustive dispatch helpers (`acceptExpr`, `acceptStmt`); no behaviour lives here.
 * Language independence: operators are canonical English tokens (`"and"`, `"not"`, `"=="`), so
 *   neither the resolver nor the interpreter ever knows which language the program was written in.
 * Invariants: every node has a `kind` (discriminant) and a `span`; `span.start <= span.end`;
 *   a child's span lies inside its parent's span (except `Program`, which covers the whole file).
 *   Nodes are immutable (`readonly`) and contain no cycles.
 */

export type { Span };

interface NodeBase<K extends string> {
  readonly kind: K;
  readonly span: Span;
}

// ---- expressions -----------------------------------------------------------------------

export interface NumberLiteral extends NodeBase<"NumberLiteral"> {
  readonly value: number;
}

/** Literal text between interpolations, with escapes already decoded. */
export interface StringTextPart {
  readonly kind: "text";
  readonly value: string;
  readonly span: Span;
}

/** `{ expression }` inside a string. `span` includes both braces. */
export interface StringInterpolationPart {
  readonly kind: "interpolation";
  readonly expression: Expr;
  readonly span: Span;
}

export type StringPart = StringTextPart | StringInterpolationPart;

export interface StringLiteral extends NodeBase<"StringLiteral"> {
  /** Empty for `""`; never contains empty text parts. */
  readonly parts: readonly StringPart[];
}

export interface BooleanLiteral extends NodeBase<"BooleanLiteral"> {
  readonly value: boolean;
}

export type NullLiteral = NodeBase<"NullLiteral">;

export interface Identifier extends NodeBase<"Identifier"> {
  /** NFC-normalised name. */
  readonly name: string;
}

export interface ListLiteral extends NodeBase<"ListLiteral"> {
  readonly elements: readonly Expr[];
}

export interface MapEntry {
  /** Map keys are always string literals (docs/spec.md §3.1). */
  readonly key: StringLiteral;
  readonly value: Expr;
  readonly span: Span;
}

export interface MapLiteral extends NodeBase<"MapLiteral"> {
  readonly entries: readonly MapEntry[];
}

export type UnaryOperator = "-" | "not";

export interface UnaryExpression extends NodeBase<"Unary"> {
  readonly operator: UnaryOperator;
  readonly operand: Expr;
}

export type BinaryOperator = "+" | "-" | "*" | "/" | "%" | "==" | "!=" | "<" | "<=" | ">" | ">=";

export interface BinaryExpression extends NodeBase<"Binary"> {
  readonly operator: BinaryOperator;
  readonly left: Expr;
  readonly right: Expr;
}

export type LogicalOperator = "and" | "or";

/** Short-circuiting operators get their own node so the interpreter cannot evaluate both sides by mistake. */
export interface LogicalExpression extends NodeBase<"Logical"> {
  readonly operator: LogicalOperator;
  readonly left: Expr;
  readonly right: Expr;
}

export type AssignTarget = Identifier | IndexExpression | MemberExpression;

export interface AssignExpression extends NodeBase<"Assign"> {
  readonly target: AssignTarget;
  readonly value: Expr;
}

export interface CallExpression extends NodeBase<"Call"> {
  readonly callee: Expr;
  readonly args: readonly Expr[];
  /** Span of the `(`..`)` part; used for call-stack positions and arity errors. */
  readonly argsSpan: Span;
}

export interface IndexExpression extends NodeBase<"Index"> {
  readonly object: Expr;
  readonly index: Expr;
}

export interface MemberExpression extends NodeBase<"Member"> {
  readonly object: Expr;
  readonly property: Identifier;
}

/**
 * An anonymous function used as a value: `função(x) { retornar x * 2 }` (docs/spec.md, D-40).
 * Same parameters (with defaults), body and closure rules as {@link FunctionDeclaration}, but
 * it has no name and does not bind one.
 */
export interface FunctionExpression extends NodeBase<"FunctionExpression"> {
  readonly params: readonly Param[];
  readonly body: BlockStatement;
}

export type Expr =
  | NumberLiteral
  | StringLiteral
  | BooleanLiteral
  | NullLiteral
  | Identifier
  | ListLiteral
  | MapLiteral
  | UnaryExpression
  | BinaryExpression
  | LogicalExpression
  | AssignExpression
  | CallExpression
  | IndexExpression
  | MemberExpression
  | FunctionExpression;

// ---- statements ------------------------------------------------------------------------

export interface VarDeclaration extends NodeBase<"VarDeclaration"> {
  readonly name: Identifier;
  readonly initializer: Expr | undefined;
}

export interface ConstDeclaration extends NodeBase<"ConstDeclaration"> {
  readonly name: Identifier;
  readonly initializer: Expr;
}

export interface Param {
  readonly name: Identifier;
  readonly defaultValue: Expr | undefined;
  readonly span: Span;
}

export interface FunctionDeclaration extends NodeBase<"FunctionDeclaration"> {
  readonly name: Identifier;
  readonly params: readonly Param[];
  readonly body: BlockStatement;
}

export type ExportableDeclaration = VarDeclaration | ConstDeclaration | FunctionDeclaration;

export interface ExportDeclaration extends NodeBase<"ExportDeclaration"> {
  readonly declaration: ExportableDeclaration;
}

export interface BlockStatement extends NodeBase<"Block"> {
  readonly body: readonly Stmt[];
}

export interface IfStatement extends NodeBase<"If"> {
  readonly condition: Expr;
  readonly thenBranch: BlockStatement;
  /** A block for `senão { }` or another `IfStatement` for `senão se`. */
  readonly elseBranch: BlockStatement | IfStatement | undefined;
}

export interface WhileStatement extends NodeBase<"While"> {
  readonly condition: Expr;
  readonly body: BlockStatement;
}

export interface ForStatement extends NodeBase<"For"> {
  readonly variable: Identifier;
  readonly iterable: Expr;
  readonly body: BlockStatement;
}

export interface ReturnStatement extends NodeBase<"Return"> {
  readonly value: Expr | undefined;
}

export type BreakStatement = NodeBase<"Break">;
export type ContinueStatement = NodeBase<"Continue">;

export interface NamespaceImport {
  readonly kind: "namespace";
  /** `importar "x" como alias`; `undefined` when the namespace name is derived from the path. */
  readonly alias: Identifier | undefined;
}

export interface NamedImport {
  readonly kind: "named";
  readonly names: readonly Identifier[];
}

export interface ImportStatement extends NodeBase<"Import"> {
  /** The module specifier text, without interpolation. */
  readonly specifier: string;
  readonly specifierSpan: Span;
  readonly binding: NamespaceImport | NamedImport;
}

export interface ExpressionStatement extends NodeBase<"ExpressionStatement"> {
  readonly expression: Expr;
}

export type Stmt =
  | VarDeclaration
  | ConstDeclaration
  | FunctionDeclaration
  | ExportDeclaration
  | BlockStatement
  | IfStatement
  | WhileStatement
  | ForStatement
  | ReturnStatement
  | BreakStatement
  | ContinueStatement
  | ImportStatement
  | ExpressionStatement;

export interface Program extends NodeBase<"Program"> {
  readonly body: readonly Stmt[];
}

export type Node = Expr | Stmt | Program;

// ---- visitors --------------------------------------------------------------------------

export interface ExprVisitor<R> {
  visitNumberLiteral(node: NumberLiteral): R;
  visitStringLiteral(node: StringLiteral): R;
  visitBooleanLiteral(node: BooleanLiteral): R;
  visitNullLiteral(node: NullLiteral): R;
  visitIdentifier(node: Identifier): R;
  visitListLiteral(node: ListLiteral): R;
  visitMapLiteral(node: MapLiteral): R;
  visitUnary(node: UnaryExpression): R;
  visitBinary(node: BinaryExpression): R;
  visitLogical(node: LogicalExpression): R;
  visitAssign(node: AssignExpression): R;
  visitCall(node: CallExpression): R;
  visitIndex(node: IndexExpression): R;
  visitMember(node: MemberExpression): R;
  visitFunctionExpression(node: FunctionExpression): R;
}

export interface StmtVisitor<R> {
  visitVarDeclaration(node: VarDeclaration): R;
  visitConstDeclaration(node: ConstDeclaration): R;
  visitFunctionDeclaration(node: FunctionDeclaration): R;
  visitExportDeclaration(node: ExportDeclaration): R;
  visitBlock(node: BlockStatement): R;
  visitIf(node: IfStatement): R;
  visitWhile(node: WhileStatement): R;
  visitFor(node: ForStatement): R;
  visitReturn(node: ReturnStatement): R;
  visitBreak(node: BreakStatement): R;
  visitContinue(node: ContinueStatement): R;
  visitImport(node: ImportStatement): R;
  visitExpressionStatement(node: ExpressionStatement): R;
}

/** Dispatches `expr` to the matching visitor method. Exhaustive: adding a node breaks the build. */
export function acceptExpr<R>(expr: Expr, visitor: ExprVisitor<R>): R {
  switch (expr.kind) {
    case "NumberLiteral":
      return visitor.visitNumberLiteral(expr);
    case "StringLiteral":
      return visitor.visitStringLiteral(expr);
    case "BooleanLiteral":
      return visitor.visitBooleanLiteral(expr);
    case "NullLiteral":
      return visitor.visitNullLiteral(expr);
    case "Identifier":
      return visitor.visitIdentifier(expr);
    case "ListLiteral":
      return visitor.visitListLiteral(expr);
    case "MapLiteral":
      return visitor.visitMapLiteral(expr);
    case "Unary":
      return visitor.visitUnary(expr);
    case "Binary":
      return visitor.visitBinary(expr);
    case "Logical":
      return visitor.visitLogical(expr);
    case "Assign":
      return visitor.visitAssign(expr);
    case "Call":
      return visitor.visitCall(expr);
    case "Index":
      return visitor.visitIndex(expr);
    case "Member":
      return visitor.visitMember(expr);
    case "FunctionExpression":
      return visitor.visitFunctionExpression(expr);
  }
}

/** Dispatches `stmt` to the matching visitor method. Exhaustive like {@link acceptExpr}. */
export function acceptStmt<R>(stmt: Stmt, visitor: StmtVisitor<R>): R {
  switch (stmt.kind) {
    case "VarDeclaration":
      return visitor.visitVarDeclaration(stmt);
    case "ConstDeclaration":
      return visitor.visitConstDeclaration(stmt);
    case "FunctionDeclaration":
      return visitor.visitFunctionDeclaration(stmt);
    case "ExportDeclaration":
      return visitor.visitExportDeclaration(stmt);
    case "Block":
      return visitor.visitBlock(stmt);
    case "If":
      return visitor.visitIf(stmt);
    case "While":
      return visitor.visitWhile(stmt);
    case "For":
      return visitor.visitFor(stmt);
    case "Return":
      return visitor.visitReturn(stmt);
    case "Break":
      return visitor.visitBreak(stmt);
    case "Continue":
      return visitor.visitContinue(stmt);
    case "Import":
      return visitor.visitImport(stmt);
    case "ExpressionStatement":
      return visitor.visitExpressionStatement(stmt);
  }
}
