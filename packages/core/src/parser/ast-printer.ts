import {
  acceptExpr,
  acceptStmt,
  type AssignExpression,
  type BinaryExpression,
  type BlockStatement,
  type BooleanLiteral,
  type CallExpression,
  type ConstDeclaration,
  type ExportDeclaration,
  type Expr,
  type ExprVisitor,
  type ExpressionStatement,
  type ForStatement,
  type FunctionDeclaration,
  type FunctionExpression,
  type Identifier,
  type IfStatement,
  type ImportStatement,
  type IndexExpression,
  type ListLiteral,
  type LogicalExpression,
  type MapLiteral,
  type MemberExpression,
  type NumberLiteral,
  type Program,
  type ReturnStatement,
  type Stmt,
  type StmtVisitor,
  type StringLiteral,
  type UnaryExpression,
  type VarDeclaration,
  type WhileStatement,
} from "./ast.js";

/** Longest single-line rendering of a list form before it is broken across lines. */
const MAX_LINE_WIDTH = 72;

/**
 * Debug printer: renders an AST as indented S-expressions. Expressions are printed on one line,
 * statements span several lines. The output is stable and is covered by tests, so it can be
 * used in the playground's AST panel and in error reports.
 *
 * Example: `variável x = 1 + 2 * 3` prints `(var x (+ 1 (* 2 3)))`.
 */
export class AstPrinter implements ExprVisitor<string>, StmtVisitor<string> {
  /** Prints a whole program, one top-level statement per line group. */
  printProgram(program: Program): string {
    return this.list(
      "program",
      program.body.map((stmt) => this.printStmt(stmt)),
    );
  }

  printStmt(stmt: Stmt): string {
    return acceptStmt(stmt, this);
  }

  printExpr(expr: Expr): string {
    return acceptExpr(expr, this);
  }

  // ---- helpers -------------------------------------------------------------------------

  /**
   * `(head child child ...)`. Stays on one line when no child is multi-line and the result fits
   * in {@link MAX_LINE_WIDTH} characters; otherwise each child goes on its own indented line.
   */
  private list(head: string, children: readonly string[]): string {
    if (children.length === 0) {
      return `(${head})`;
    }
    if (head !== "program" && children.every((child) => !child.includes("\n"))) {
      const flat = `(${head} ${children.join(" ")})`;
      if (flat.length <= MAX_LINE_WIDTH) {
        return flat;
      }
    }
    const indented = children.map((child) =>
      child
        .split("\n")
        .map((line) => `  ${line}`)
        .join("\n"),
    );
    return `(${head}\n${indented.join("\n")})`;
  }

  // ---- expressions ---------------------------------------------------------------------

  visitNumberLiteral(node: NumberLiteral): string {
    return String(node.value);
  }

  visitStringLiteral(node: StringLiteral): string {
    const hasInterpolation = node.parts.some((part) => part.kind === "interpolation");
    const parts = node.parts.map((part) =>
      part.kind === "text" ? JSON.stringify(part.value) : `{${this.printExpr(part.expression)}}`,
    );
    if (!hasInterpolation) {
      return parts.length === 0 ? '""' : (parts[0] ?? '""');
    }
    return `(str ${parts.join(" ")})`;
  }

  visitBooleanLiteral(node: BooleanLiteral): string {
    return node.value ? "true" : "false";
  }

  visitNullLiteral(): string {
    return "null";
  }

  visitIdentifier(node: Identifier): string {
    return node.name;
  }

  visitListLiteral(node: ListLiteral): string {
    return this.list(
      "list",
      node.elements.map((element) => this.printExpr(element)),
    );
  }

  visitMapLiteral(node: MapLiteral): string {
    return this.list(
      "map",
      node.entries.flatMap((entry) => [this.printExpr(entry.key), this.printExpr(entry.value)]),
    );
  }

  visitUnary(node: UnaryExpression): string {
    return `(${node.operator} ${this.printExpr(node.operand)})`;
  }

  visitBinary(node: BinaryExpression): string {
    return `(${node.operator} ${this.printExpr(node.left)} ${this.printExpr(node.right)})`;
  }

  visitLogical(node: LogicalExpression): string {
    return `(${node.operator} ${this.printExpr(node.left)} ${this.printExpr(node.right)})`;
  }

  visitAssign(node: AssignExpression): string {
    return `(= ${this.printExpr(node.target)} ${this.printExpr(node.value)})`;
  }

  visitCall(node: CallExpression): string {
    return this.list("call", [
      this.printExpr(node.callee),
      ...node.args.map((arg) => this.printExpr(arg)),
    ]);
  }

  visitIndex(node: IndexExpression): string {
    return `(index ${this.printExpr(node.object)} ${this.printExpr(node.index)})`;
  }

  visitMember(node: MemberExpression): string {
    return `(. ${this.printExpr(node.object)} ${node.property.name})`;
  }

  visitFunctionExpression(node: FunctionExpression): string {
    return this.list("fn-expr", [this.paramsText(node.params), this.visitBlock(node.body)]);
  }

  /** `(params a (b = 1))`: required parameters bare, optional ones with their default. */
  private paramsText(paramList: FunctionDeclaration["params"]): string {
    const params = paramList.map((param) =>
      param.defaultValue === undefined
        ? param.name.name
        : `(${param.name.name} = ${this.printExpr(param.defaultValue)})`,
    );
    return `(params${params.map((param) => ` ${param}`).join("")})`;
  }

  // ---- statements ----------------------------------------------------------------------

  visitVarDeclaration(node: VarDeclaration): string {
    const children = [node.name.name];
    if (node.initializer !== undefined) {
      children.push(this.printExpr(node.initializer));
    }
    return this.list("var", children);
  }

  visitConstDeclaration(node: ConstDeclaration): string {
    return this.list("const", [node.name.name, this.printExpr(node.initializer)]);
  }

  visitFunctionDeclaration(node: FunctionDeclaration): string {
    return this.list("fn", [
      node.name.name,
      this.paramsText(node.params),
      this.visitBlock(node.body),
    ]);
  }

  visitExportDeclaration(node: ExportDeclaration): string {
    return this.list("export", [this.printStmt(node.declaration)]);
  }

  visitBlock(node: BlockStatement): string {
    return this.list(
      "block",
      node.body.map((stmt) => this.printStmt(stmt)),
    );
  }

  visitIf(node: IfStatement): string {
    const children = [this.printExpr(node.condition), this.visitBlock(node.thenBranch)];
    if (node.elseBranch !== undefined) {
      children.push(this.printStmt(node.elseBranch));
    }
    return this.list("if", children);
  }

  visitWhile(node: WhileStatement): string {
    return this.list("while", [this.printExpr(node.condition), this.visitBlock(node.body)]);
  }

  visitFor(node: ForStatement): string {
    return this.list("for", [
      node.variable.name,
      this.printExpr(node.iterable),
      this.visitBlock(node.body),
    ]);
  }

  visitReturn(node: ReturnStatement): string {
    return this.list("return", node.value === undefined ? [] : [this.printExpr(node.value)]);
  }

  visitBreak(): string {
    return "(break)";
  }

  visitContinue(): string {
    return "(continue)";
  }

  visitImport(node: ImportStatement): string {
    const specifier = JSON.stringify(node.specifier);
    if (node.binding.kind === "named") {
      return `(import ${specifier} (names${node.binding.names.map((n) => ` ${n.name}`).join("")}))`;
    }
    return node.binding.alias === undefined
      ? `(import ${specifier})`
      : `(import ${specifier} (as ${node.binding.alias.name}))`;
  }

  visitExpressionStatement(node: ExpressionStatement): string {
    return this.printExpr(node.expression);
  }
}

/** Convenience wrapper around {@link AstPrinter#printProgram}. */
export function printProgram(program: Program): string {
  return new AstPrinter().printProgram(program);
}
