import type { Lang } from "../lang.js";
import { DEFAULT_LANG } from "../lang.js";
import type { VortexError } from "../errors/vortex-error.js";
import { createError, type ErrorSite } from "../errors/locate.js";
import { describeResolveProblem, type ResolveProblem } from "../errors/resolve-messages.js";
import { suggest } from "../errors/suggest.js";
import { KEYWORDS } from "../lexer/keywords.js";
import type { Span } from "../lexer/tokens.js";
import {
  acceptExpr,
  acceptStmt,
  type AssignExpression,
  type BinaryExpression,
  type BlockStatement,
  type BreakStatement,
  type CallExpression,
  type ConstDeclaration,
  type ContinueStatement,
  type ExportDeclaration,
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
  type Param,
  type Program,
  type ReturnStatement,
  type Stmt,
  type StmtVisitor,
  type StringLiteral,
  type UnaryExpression,
  type VarDeclaration,
  type WhileStatement,
} from "../parser/ast.js";
import { globalNames } from "../stdlib/index.js";
import {
  findStdlibModule,
  isFileSpecifier,
  moduleMemberNames,
  stdlibModuleNames,
} from "../stdlib/modules.js";

/**
 * Resolver contract
 * -----------------
 * Responsibility: static semantic analysis that runs after parsing and before execution
 *   (docs/spec.md §5.2). It never evaluates anything and never changes the AST.
 * Input/output: a `Program` (plus its source text, used only to keep underlines on one line)
 *   in; every semantic error found out. It reports all errors, not only the first.
 * Errors (`ResolveError`): duplicate declaration in a scope, assignment to a constant /
 *   function / import / built-in, undeclared identifier (with a "did you mean" hint), use
 *   before declaration, `retornar` outside a function, `parar`/`continuar` outside a loop,
 *   `importar` outside the top level, namespace import whose derived name is not an identifier.
 * Dependencies: lexer keyword table, AST, error helpers and the names of the global natives.
 * Invariants: the result is sorted by source position and has no two errors with the same
 *   code at the same position; analysis never throws for any well-formed AST.
 *
 * Scoping model (docs/spec.md §5.1 and D-24): at the start of every block (or function) all of
 * its direct declarations are *hoisted* as "not yet declared"; walking the statements in order
 * marks each one as declared. A use of a not-yet-declared name is an error unless the use sits
 * inside a function that is deeper than the scope that owns the name (mutual recursion between
 * functions, D-03); in that case the runtime checks initialization (temporal dead zone).
 */

export interface ResolveOptions {
  /** Name used in diagnostics. Defaults to `<input>`. */
  readonly file?: string;
  /** Language of error messages. Defaults to Portuguese. */
  readonly lang?: Lang;
  /** Names of the built-in globals. Defaults to the standard library's globals. */
  readonly builtins?: Iterable<string>;
}

type BindingKind = "var" | "const" | "function" | "param" | "loop" | "import" | "builtin";

interface Binding {
  readonly kind: BindingKind;
  declared: boolean;
  readonly line: number;
}

interface Scope {
  readonly names: Map<string, Binding>;
  readonly parent: Scope | undefined;
  /** Number of enclosing function bodies (0 at the top level). */
  readonly functionDepth: number;
}

const NAMESPACE_NAME = /^[\p{L}_][\p{L}\p{M}\p{Nd}_]*$/u;
const WORD_AT_START = /^[\p{L}\p{M}\p{Nd}_]+/u;

/** Name a namespace import gets when there is no `como`: last path segment without extension. */
export function deriveNamespaceName(specifier: string): string {
  const segment = specifier.split("/").pop() ?? "";
  const dot = segment.lastIndexOf(".");
  return (dot > 0 ? segment.slice(0, dot) : segment).normalize("NFC");
}

class Resolver implements ExprVisitor<void>, StmtVisitor<void> {
  private readonly errors: VortexError[] = [];
  private readonly reported = new Set<string>();
  private readonly programScope: Scope;
  private scope: Scope;
  private loopDepth = 0;
  /** Loops that enclose the innermost function (to hint that functions do not inherit them). */
  private outerLoopDepth = 0;

  constructor(
    private readonly site: ErrorSite,
    builtins: Iterable<string>,
  ) {
    const root: Scope = { names: new Map(), parent: undefined, functionDepth: 0 };
    for (const name of builtins) {
      root.names.set(name.normalize("NFC"), { kind: "builtin", declared: true, line: 0 });
    }
    this.programScope = { names: new Map(), parent: root, functionDepth: 0 };
    this.scope = this.programScope;
  }

  run(program: Program): readonly VortexError[] {
    this.resolveStatements(program.body);
    return [...this.errors].sort(
      (a, b) => a.line - b.line || a.column - b.column || a.code.localeCompare(b.code),
    );
  }

  // ---- reporting ---------------------------------------------------------------------

  private report(problem: ResolveProblem, span: Span): void {
    const key = `${problem.code}@${span.start}`;
    if (this.reported.has(key)) {
      return;
    }
    this.reported.add(key);
    const description = describeResolveProblem(problem, this.site.lang);
    this.errors.push(createError(this.site, "ResolveError", problem.code, description, span));
  }

  /** Span of the first word at `span.start` (the keyword of `retornar x`, `importar "m"`). */
  private keywordSpan(span: Span): Span {
    const word = WORD_AT_START.exec(this.site.source.slice(span.start))?.[0] ?? "";
    return { ...span, end: span.start + Math.max(1, word.length) };
  }

  // ---- scopes ------------------------------------------------------------------------

  private pushScope(functionBoundary = false): void {
    this.scope = {
      names: new Map(),
      parent: this.scope,
      functionDepth: this.scope.functionDepth + (functionBoundary ? 1 : 0),
    };
  }

  private popScope(): void {
    const parent = this.scope.parent;
    if (parent === undefined) {
      throw new Error("resolver invariant violated: popped the root scope");
    }
    this.scope = parent;
  }

  private declare(identifier: Identifier, kind: BindingKind, declared: boolean): void {
    const previous = this.scope.names.get(identifier.name);
    if (previous !== undefined) {
      this.report(
        { code: "duplicate_declaration", name: identifier.name, previousLine: previous.line },
        identifier.span,
      );
      return;
    }
    this.scope.names.set(identifier.name, { kind, declared, line: identifier.span.line });
  }

  private markDeclared(identifier: Identifier): void {
    const binding = this.scope.names.get(identifier.name);
    if (binding !== undefined) {
      binding.declared = true;
    }
  }

  /** Declares (as "not yet declared") every name the statements introduce directly in this scope. */
  private hoist(statements: readonly Stmt[]): void {
    for (const statement of statements) {
      const declaration =
        statement.kind === "ExportDeclaration" ? statement.declaration : statement;
      switch (declaration.kind) {
        case "VarDeclaration":
          this.declare(declaration.name, "var", false);
          break;
        case "ConstDeclaration":
          this.declare(declaration.name, "const", false);
          break;
        case "FunctionDeclaration":
          this.declare(declaration.name, "function", false);
          break;
        case "Import":
          if (this.scope === this.programScope) {
            for (const identifier of this.importedIdentifiers(declaration)) {
              this.declare(identifier, "import", false);
            }
          }
          break;
        case "Block":
        case "Break":
        case "Continue":
        case "ExpressionStatement":
        case "For":
        case "If":
        case "Return":
        case "While":
          break;
      }
    }
  }

  /** Identifiers an import statement binds (a namespace without `como` binds a derived name). */
  private importedIdentifiers(statement: ImportStatement): Identifier[] {
    const { binding } = statement;
    if (binding.kind === "named") {
      return [...binding.names];
    }
    if (binding.alias !== undefined) {
      return [binding.alias];
    }
    const derived = deriveNamespaceName(statement.specifier);
    if (!NAMESPACE_NAME.test(derived) || KEYWORDS.has(derived)) {
      this.report(
        { code: "invalid_namespace_name", specifier: statement.specifier, derived },
        statement.specifierSpan,
      );
      return [];
    }
    return [{ kind: "Identifier", name: derived, span: statement.specifierSpan }];
  }

  private resolveStatements(statements: readonly Stmt[]): void {
    this.hoist(statements);
    for (const statement of statements) {
      acceptStmt(statement, this);
    }
  }

  private visibleNames(): string[] {
    const names: string[] = [];
    for (let scope: Scope | undefined = this.scope; scope !== undefined; scope = scope.parent) {
      names.push(...scope.names.keys());
    }
    return names;
  }

  /** Finds the binding for a use of `identifier`, reporting undeclared names and early uses. */
  private lookup(identifier: Identifier): Binding | undefined {
    for (let scope: Scope | undefined = this.scope; scope !== undefined; scope = scope.parent) {
      const binding = scope.names.get(identifier.name);
      if (binding === undefined) {
        continue;
      }
      if (!binding.declared && scope.functionDepth === this.scope.functionDepth) {
        this.report(
          { code: "use_before_declaration", name: identifier.name, declaredLine: binding.line },
          identifier.span,
        );
      }
      return binding;
    }
    this.report(
      {
        code: "undeclared_variable",
        name: identifier.name,
        suggestion: suggest(identifier.name, this.visibleNames()),
      },
      identifier.span,
    );
    return undefined;
  }

  private resolveFunction(params: readonly Param[], body: BlockStatement): void {
    const savedLoopDepth = this.loopDepth;
    const savedOuterLoopDepth = this.outerLoopDepth;
    this.outerLoopDepth = savedLoopDepth + savedOuterLoopDepth;
    this.loopDepth = 0;
    this.pushScope(true);
    for (const param of params) {
      this.declare(param.name, "param", false);
    }
    for (const param of params) {
      if (param.defaultValue !== undefined) {
        acceptExpr(param.defaultValue, this);
      }
      this.markDeclared(param.name);
    }
    this.resolveStatements(body.body);
    this.popScope();
    this.loopDepth = savedLoopDepth;
    this.outerLoopDepth = savedOuterLoopDepth;
  }

  // ---- statements --------------------------------------------------------------------

  visitVarDeclaration(node: VarDeclaration): void {
    if (node.initializer !== undefined) {
      acceptExpr(node.initializer, this);
    }
    this.markDeclared(node.name);
  }

  visitConstDeclaration(node: ConstDeclaration): void {
    acceptExpr(node.initializer, this);
    this.markDeclared(node.name);
  }

  visitFunctionDeclaration(node: FunctionDeclaration): void {
    this.markDeclared(node.name);
    this.resolveFunction(node.params, node.body);
  }

  visitExportDeclaration(node: ExportDeclaration): void {
    acceptStmt(node.declaration, this);
  }

  visitBlock(node: BlockStatement): void {
    this.pushScope();
    this.resolveStatements(node.body);
    this.popScope();
  }

  visitIf(node: IfStatement): void {
    acceptExpr(node.condition, this);
    this.visitBlock(node.thenBranch);
    if (node.elseBranch !== undefined) {
      acceptStmt(node.elseBranch, this);
    }
  }

  visitWhile(node: WhileStatement): void {
    acceptExpr(node.condition, this);
    this.loopDepth++;
    this.visitBlock(node.body);
    this.loopDepth--;
  }

  visitFor(node: ForStatement): void {
    acceptExpr(node.iterable, this);
    this.pushScope();
    this.declare(node.variable, "loop", true);
    this.loopDepth++;
    this.visitBlock(node.body);
    this.loopDepth--;
    this.popScope();
  }

  visitReturn(node: ReturnStatement): void {
    if (this.scope.functionDepth === 0) {
      this.report({ code: "return_outside_function" }, this.keywordSpan(node.span));
    }
    if (node.value !== undefined) {
      acceptExpr(node.value, this);
    }
  }

  visitBreak(node: BreakStatement): void {
    this.checkLoopControl("break_outside_loop", node.span);
  }

  visitContinue(node: ContinueStatement): void {
    this.checkLoopControl("continue_outside_loop", node.span);
  }

  private checkLoopControl(code: "break_outside_loop" | "continue_outside_loop", span: Span): void {
    if (this.loopDepth === 0) {
      this.report(
        { code, insideFunctionInLoop: this.scope.functionDepth > 0 && this.outerLoopDepth > 0 },
        span,
      );
    }
  }

  visitImport(node: ImportStatement): void {
    if (this.scope !== this.programScope) {
      this.report({ code: "import_not_top_level" }, this.keywordSpan(node.span));
      return;
    }
    this.checkStandardLibraryImport(node);
    for (const identifier of this.importedIdentifiers(node)) {
      this.markDeclared(identifier);
    }
  }

  /**
   * A simple-name specifier must be a standard library module and a named import must list
   * members that module has (docs/spec.md §6). Specifiers that name files are checked by the
   * module loader (`modules/loader.ts`), not here.
   */
  private checkStandardLibraryImport(node: ImportStatement): void {
    if (isFileSpecifier(node.specifier)) {
      return;
    }
    const module = findStdlibModule(node.specifier);
    if (module === undefined) {
      const available = stdlibModuleNames(this.site.lang);
      this.report(
        {
          code: "unknown_module",
          specifier: node.specifier,
          suggestion: suggest(node.specifier, [
            ...stdlibModuleNames("pt"),
            ...stdlibModuleNames("en"),
          ]),
          available,
        },
        node.specifierSpan,
      );
      return;
    }
    if (node.binding.kind !== "named") {
      return;
    }
    const members = moduleMemberNames(module);
    for (const name of node.binding.names) {
      if (!members.includes(name.name)) {
        this.report(
          {
            code: "unknown_export",
            module: node.specifier,
            name: name.name,
            suggestion: suggest(name.name, members),
            notExported: false,
          },
          name.span,
        );
      }
    }
  }

  visitExpressionStatement(node: ExpressionStatement): void {
    acceptExpr(node.expression, this);
  }

  // ---- expressions -------------------------------------------------------------------

  visitNumberLiteral(): void {
    // Nothing to resolve.
  }

  visitStringLiteral(node: StringLiteral): void {
    for (const part of node.parts) {
      if (part.kind === "interpolation") {
        acceptExpr(part.expression, this);
      }
    }
  }

  visitBooleanLiteral(): void {
    // Nothing to resolve.
  }

  visitNullLiteral(): void {
    // Nothing to resolve.
  }

  visitIdentifier(node: Identifier): void {
    this.lookup(node);
  }

  visitListLiteral(node: ListLiteral): void {
    for (const element of node.elements) {
      acceptExpr(element, this);
    }
  }

  visitMapLiteral(node: MapLiteral): void {
    for (const entry of node.entries) {
      this.visitStringLiteral(entry.key);
      acceptExpr(entry.value, this);
    }
  }

  visitUnary(node: UnaryExpression): void {
    acceptExpr(node.operand, this);
  }

  visitBinary(node: BinaryExpression): void {
    acceptExpr(node.left, this);
    acceptExpr(node.right, this);
  }

  visitLogical(node: LogicalExpression): void {
    acceptExpr(node.left, this);
    acceptExpr(node.right, this);
  }

  visitAssign(node: AssignExpression): void {
    if (node.target.kind === "Identifier") {
      this.checkAssignable(node.target);
    } else {
      acceptExpr(node.target, this);
    }
    acceptExpr(node.value, this);
  }

  private checkAssignable(target: Identifier): void {
    const binding = this.lookup(target);
    if (binding === undefined) {
      return;
    }
    switch (binding.kind) {
      case "const":
        this.report({ code: "assign_to_constant", name: target.name }, target.span);
        break;
      case "function":
      case "import":
      case "builtin":
        this.report(
          { code: "assign_to_immutable", name: target.name, what: binding.kind },
          target.span,
        );
        break;
      case "var":
      case "param":
      case "loop":
        break;
    }
  }

  visitCall(node: CallExpression): void {
    acceptExpr(node.callee, this);
    for (const arg of node.args) {
      acceptExpr(arg, this);
    }
  }

  visitIndex(node: IndexExpression): void {
    acceptExpr(node.object, this);
    acceptExpr(node.index, this);
  }

  visitFunctionExpression(node: FunctionExpression): void {
    this.resolveFunction(node.params, node.body);
  }

  visitMember(node: MemberExpression): void {
    // The property name is not a variable reference: only the object is resolved.
    acceptExpr(node.object, this);
  }
}

/** Analyses `program` and returns every semantic error found (empty when the program is valid). */
export function resolveProgram(
  program: Program,
  source: string,
  options: ResolveOptions = {},
): readonly VortexError[] {
  const site: ErrorSite = {
    file: options.file ?? "<input>",
    source,
    lang: options.lang ?? DEFAULT_LANG,
  };
  return new Resolver(site, options.builtins ?? globalNames()).run(program);
}
