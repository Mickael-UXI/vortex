import type { Lang } from "../lang.js";
import { VortexError, type CallFrame } from "../errors/vortex-error.js";
import { createError, type ErrorSite } from "../errors/locate.js";
import { describeRuntimeProblem, type RuntimeProblem } from "../errors/runtime-messages.js";
import type { Span } from "../lexer/tokens.js";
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
} from "../parser/ast.js";
import { Environment } from "./environment.js";
import { resolveLimits, utf8Length, type Limits } from "./limits.js";
import type { Output } from "./output.js";
import {
  ANONYMOUS,
  functionLabel,
  isTruthy,
  moduleDisplayName,
  stringify,
  typeOf,
  valuesEqual,
  type ListValue,
  type MapValue,
  type ModuleValue,
  type NativeContext,
  type NativeFunction,
  type UserFunctionValue,
  type Value,
} from "./values.js";
import { deriveNamespaceName } from "../analysis/resolver.js";
import { suggest } from "../errors/suggest.js";
import type { LoadedModule, ModuleGraph } from "../modules/loader.js";
import { globalBindings } from "../stdlib/index.js";
import {
  createModuleValue,
  findStdlibModule,
  isFileSpecifier,
  type StdlibModule,
} from "../stdlib/modules.js";

/**
 * Interpreter contract
 * --------------------
 * Responsibility: execute a resolved `Program` by walking its AST (docs/spec.md §4, §5).
 * Input/output: a `Program`; output goes only through the injected `Output`. Returns the
 *   number of steps executed or throws a `VortexError` (`RuntimeError`).
 * Errors (`RuntimeError`): invalid operand types, division by zero, non-finite results, invalid
 *   indexes, calling a non-function, wrong arity, iterating a non-iterable, exceeded limits.
 *   Errors raised while user functions are running carry a `callStack` (innermost call first).
 * Dependencies: AST, values, environment, limits and the global natives. No DOM, no Node.
 * Invariants: number values are always finite and never `-0`; the interpreter never reads the
 *   AST's language (operators are canonical); every step is counted against `maxSteps`; the
 *   number of active user-function calls never exceeds `maxCallDepth`; the call stack is
 *   restored on every exit path (normal return or error).
 * Functions (docs/spec.md §5.4): a declaration creates a {@link UserFunctionValue} closing over the
 *   current environment; a call creates a fresh scope shared by the parameters and the body.
 *   Defaults are evaluated at call time, left to right, in that scope.
 * Natives and callbacks (D-44): `NativeContext.call` lets a native function (`mapear`, ...) call a
 *   Vortex function; the call counts as a step, respects `maxCallDepth` and is attributed to the
 *   place where the native function was called.
 * Modules: `importar "nome"` binds a standard library module (D-41). Importing a user file
 *   (`./x`, `../x`, `/x`) uses the {@link ModuleGraph} that `run()` built beforehand (the
 *   interpreter itself stays synchronous): the module runs once, on its first `importar`, in a
 *   scope of its own whose parent is the global scope; the namespace is a snapshot of its
 *   exports taken when it finished (D-50). Steps, call depth, output and size limits are shared
 *   by all modules of a run (D-48). Errors are located in the file where they happen: the active
 *   `site` switches to the function's own file during a call and to the module's file while it
 *   runs, and a `callStack` frame names its file when it differs from the error's (D-47).
 *   Without a graph a file import is a `module_not_loaded` RuntimeError (direct use only).
 * Host-provided sources (D-43): the random source and the clock are injected; invalid values from
 *   them are host bugs and throw a plain `TypeError`, not a `VortexError`.
 *
 * Control flow (`parar`, `continuar`, `retornar`) is returned as a {@link Completion} from
 * statement execution rather than thrown, so loops and blocks can propagate it explicitly.
 */

export interface InterpreterOptions {
  readonly file: string;
  /** The program text; used only to keep error underlines on one line. */
  readonly source: string;
  readonly lang: Lang;
  readonly output: Output;
  readonly limits?: Partial<Limits>;
  /** The loaded user modules (`modules/loader.ts`); needed to execute file imports. */
  readonly modules?: ModuleGraph;
  /** Source of `matematica.aleatorio()`: numbers in `[0, 1)`. Defaults to `Math.random`. */
  readonly random?: () => number;
  /** Source of `tempo.agora()`: milliseconds since the Unix epoch. Defaults to `Date.now`. */
  readonly clock?: () => number;
}

type Completion =
  | { readonly kind: "break" }
  | { readonly kind: "continue" }
  | { readonly kind: "return"; readonly value: Value };

const BREAK: Completion = { kind: "break" };
const CONTINUE: Completion = { kind: "continue" };

type Completed = Completion | undefined;

function declarationOf(
  statement: Stmt,
): VarDeclaration | ConstDeclaration | FunctionDeclaration | ImportStatement | undefined {
  const inner = statement.kind === "ExportDeclaration" ? statement.declaration : statement;
  switch (inner.kind) {
    case "VarDeclaration":
    case "ConstDeclaration":
    case "FunctionDeclaration":
    case "Import":
      return inner;
    case "Block":
    case "Break":
    case "Continue":
    case "ExpressionStatement":
    case "For":
    case "If":
    case "Return":
    case "While":
      return undefined;
  }
}

/** An active user-function call; `file` is where the call happens. */
interface ActiveCall {
  readonly fn: string;
  readonly line: number;
  readonly column: number;
  /** The caller's place, restored when the call ends (its `file` is where the call happens). */
  readonly site: ErrorSite;
  /** The caller's environment, restored when the call ends. */
  readonly env: Environment;
}

export class Interpreter implements ExprVisitor<Value>, StmtVisitor<Completed> {
  /** Where code is running now: the entry file, a module, or the file of the active function. */
  private site: ErrorSite;
  private readonly graph: ModuleGraph | undefined;
  /** User modules already executed (canonical path → namespace), so each runs once. */
  private readonly userModules = new Map<string, ModuleValue>();
  private readonly limits: Limits;
  private readonly output: Output;
  private readonly globals = new Environment();
  private env: Environment;
  private stepCount = 0;
  private outputBytes = 0;
  /** Span of the call in progress, so natives fail at the call site. */
  private callSpan: Span | undefined;
  /** Active user-function calls, outermost first. */
  private readonly frames: ActiveCall[] = [];

  private readonly nativeContext: NativeContext;
  private readonly randomSource: () => number;
  private readonly clock: () => number;
  /** Standard library namespaces already created, so importing a module twice shares it. */
  private readonly modules = new Map<StdlibModule, ModuleValue>();

  constructor(options: InterpreterOptions) {
    this.site = { file: options.file, source: options.source, lang: options.lang };
    this.limits = resolveLimits(options.limits);
    this.graph = options.modules;
    this.output = options.output;
    this.randomSource = options.random ?? Math.random;
    this.clock = options.clock ?? Date.now;
    for (const [name, value] of globalBindings()) {
      this.globals.define(name, value, false);
    }
    this.env = new Environment(this.globals);
    this.nativeContext = {
      lang: options.lang,
      write: (text) => {
        this.writeOutput(text);
      },
      fail: (problem) => {
        throw this.error(problem, this.callSpan ?? NO_SPAN);
      },
      checkSize: (size) => {
        this.checkSize(size, this.callSpan ?? NO_SPAN);
      },
      call: (callee, args) => this.callValue(callee, args, this.callSpan ?? NO_SPAN),
      random: () => this.nextRandom(),
      now: () => this.currentTime(),
    };
  }

  /** Steps executed so far. */
  get steps(): number {
    return this.stepCount;
  }

  /** Runs a whole program. Throws `VortexError` on the first runtime error. */
  execute(program: Program): void {
    this.executeStatements(program.body, this.env);
  }

  // ---- helpers -----------------------------------------------------------------------

  private get lang(): Lang {
    return this.site.lang;
  }

  private error(problem: RuntimeProblem, span: Span, site: ErrorSite = this.site): VortexError {
    const description = describeRuntimeProblem(problem, this.lang);
    const callStack = this.frames.length === 0 ? undefined : this.callStackFor(site.file);
    return createError(site, "RuntimeError", problem.code, description, span, callStack);
  }

  /** The active calls, innermost first; a frame names its file only if it is not `errorFile`. */
  private callStackFor(errorFile: string): CallFrame[] {
    return [...this.frames]
      .reverse()
      .map((frame) =>
        frame.site.file === errorFile
          ? { fn: frame.fn, line: frame.line, column: frame.column }
          : { fn: frame.fn, line: frame.line, column: frame.column, file: frame.site.file },
      );
  }

  private tick(span: Span): void {
    this.stepCount++;
    if (this.stepCount > this.limits.maxSteps) {
      throw this.error({ code: "limit_steps", max: this.limits.maxSteps }, span);
    }
  }

  private checkSize(size: number, span: Span): void {
    if (size > this.limits.maxCollectionSize) {
      throw this.error({ code: "limit_collection", max: this.limits.maxCollectionSize }, span);
    }
  }

  private writeOutput(text: string): void {
    this.outputBytes += utf8Length(text);
    if (this.outputBytes > this.limits.maxOutputBytes) {
      throw this.error(
        { code: "limit_output", max: this.limits.maxOutputBytes },
        this.callSpan ?? NO_SPAN,
      );
    }
    this.output.write(text);
  }

  /** Normalises -0 and rejects results that are not finite numbers (docs/spec.md §4.2). */
  private finite(result: number, span: Span): number {
    if (!Number.isFinite(result)) {
      throw this.error({ code: "number_out_of_range" }, span);
    }
    return result === 0 ? 0 : result;
  }

  /** The injected random source; anything but a number in `[0, 1)` is a bug of the host. */
  private nextRandom(): number {
    const value = this.randomSource();
    if (!Number.isFinite(value) || value < 0 || value >= 1) {
      throw new TypeError(`The random source must return a number in [0, 1), got ${String(value)}`);
    }
    return value === 0 ? 0 : value;
  }

  /** The injected clock; anything but a finite number is a bug of the host. */
  private currentTime(): number {
    const value = this.clock();
    if (!Number.isFinite(value)) {
      throw new TypeError(`The clock must return a finite number, got ${String(value)}`);
    }
    return value === 0 ? 0 : value;
  }

  // ---- statements --------------------------------------------------------------------

  private executeStatements(statements: readonly Stmt[], env: Environment): Completed {
    const previous = this.env;
    this.env = env;
    try {
      for (const statement of statements) {
        const declaration = declarationOf(statement);
        if (declaration !== undefined) {
          this.hoistDeclaration(declaration, env);
        }
      }
      for (const statement of statements) {
        this.tick(statement.span);
        const completion = acceptStmt(statement, this);
        if (completion !== undefined) {
          return completion;
        }
      }
      return undefined;
    } finally {
      this.env = previous;
    }
  }

  private hoistDeclaration(
    declaration: VarDeclaration | ConstDeclaration | FunctionDeclaration | ImportStatement,
    env: Environment,
  ): void {
    switch (declaration.kind) {
      case "VarDeclaration":
        env.hoist(declaration.name.name, true);
        break;
      case "ConstDeclaration":
      case "FunctionDeclaration":
        env.hoist(declaration.name.name, false);
        break;
      case "Import":
        for (const name of importedNames(declaration)) {
          env.hoist(name, false);
        }
        break;
    }
  }

  visitVarDeclaration(node: VarDeclaration): Completed {
    const value = node.initializer === undefined ? null : acceptExpr(node.initializer, this);
    this.env.define(node.name.name, value, true);
    return undefined;
  }

  visitConstDeclaration(node: ConstDeclaration): Completed {
    this.env.define(node.name.name, acceptExpr(node.initializer, this), false);
    return undefined;
  }

  visitFunctionDeclaration(node: FunctionDeclaration): Completed {
    const fn: UserFunctionValue = {
      kind: "function",
      name: node.name.name,
      params: node.params,
      body: node.body,
      closure: this.env,
      origin: this.site,
      minArity: node.params.filter((param) => param.defaultValue === undefined).length,
    };
    this.env.define(node.name.name, fn, false);
    return undefined;
  }

  visitFunctionExpression(node: FunctionExpression): Value {
    const fn: UserFunctionValue = {
      kind: "function",
      name: ANONYMOUS,
      params: node.params,
      body: node.body,
      closure: this.env,
      origin: this.site,
      minArity: node.params.filter((param) => param.defaultValue === undefined).length,
    };
    return fn;
  }

  visitExportDeclaration(node: ExportDeclaration): Completed {
    return acceptStmt(node.declaration, this);
  }

  visitImport(node: ImportStatement): Completed {
    const namespace = isFileSpecifier(node.specifier)
      ? this.userModuleOf(node)
      : this.standardModuleOf(node);
    const { binding } = node;
    if (binding.kind === "namespace") {
      this.env.define(binding.alias?.name ?? deriveNamespaceName(node.specifier), namespace, false);
      return undefined;
    }
    for (const name of binding.names) {
      const member = namespace.members.get(name.name);
      if (member === undefined) {
        throw this.unknownMember(namespace, name.name, name.span);
      }
      this.env.define(name.name, member, false);
    }
    return undefined;
  }

  private standardModuleOf(node: ImportStatement): ModuleValue {
    const module = findStdlibModule(node.specifier);
    if (module === undefined) {
      // An unknown simple name cannot get here through `run()`: the resolver rejects it first.
      throw this.error(
        { code: "module_not_loaded", specifier: node.specifier },
        node.specifierSpan,
      );
    }
    return this.namespaceOf(module);
  }

  /** The namespace of the user module `node` imports, running the module if it is the first import. */
  private userModuleOf(node: ImportStatement): ModuleValue {
    const target = this.graph?.modules.get(this.site.file)?.imports.get(node.specifier);
    const loaded = target === undefined ? undefined : this.graph?.modules.get(target);
    if (loaded === undefined) {
      throw this.error(
        { code: "module_not_loaded", specifier: node.specifier },
        node.specifierSpan,
      );
    }
    return this.userModules.get(loaded.path) ?? this.executeModule(loaded);
  }

  /**
   * Runs a user module in a scope whose parent is the global scope (the importer's names are
   * invisible to it) and snapshots its exports (D-50). The site switches to the module's file so
   * errors point at its own lines; steps and limits are the run's (D-48).
   */
  private executeModule(module: LoadedModule): ModuleValue {
    const scope = new Environment(this.globals);
    const callerSite = this.site;
    this.site = { file: module.path, source: module.source, lang: callerSite.lang };
    try {
      this.executeStatements(module.program.body, scope);
    } finally {
      this.site = callerSite;
    }
    const members = new Map<string, Value>();
    for (const name of module.exports) {
      members.set(name, scope.lookup(name)?.value ?? null);
    }
    const namespace: ModuleValue = {
      kind: "module",
      name: module.path,
      alias: module.path,
      members,
    };
    this.userModules.set(module.path, namespace);
    return namespace;
  }

  private namespaceOf(module: StdlibModule): ModuleValue {
    let namespace = this.modules.get(module);
    if (namespace === undefined) {
      namespace = createModuleValue(module);
      this.modules.set(module, namespace);
    }
    return namespace;
  }

  private unknownMember(namespace: ModuleValue, name: string, span: Span): VortexError {
    return this.error(
      {
        code: "unknown_member",
        module: moduleDisplayName(namespace, this.lang),
        name,
        suggestion: suggest(name, namespace.members.keys()),
      },
      span,
    );
  }

  visitBlock(node: BlockStatement): Completed {
    return this.executeStatements(node.body, new Environment(this.env));
  }

  visitIf(node: IfStatement): Completed {
    if (isTruthy(acceptExpr(node.condition, this))) {
      return this.visitBlock(node.thenBranch);
    }
    if (node.elseBranch !== undefined) {
      return acceptStmt(node.elseBranch, this);
    }
    return undefined;
  }

  visitWhile(node: WhileStatement): Completed {
    while (isTruthy(acceptExpr(node.condition, this))) {
      this.tick(node.span);
      const completion = this.visitBlock(node.body);
      if (completion?.kind === "break") {
        break;
      }
      if (completion?.kind === "return") {
        return completion;
      }
    }
    return undefined;
  }

  visitFor(node: ForStatement): Completed {
    const iterable = acceptExpr(node.iterable, this);
    for (const item of this.iterationItems(iterable, node.iterable.span)) {
      this.tick(node.span);
      const iteration = new Environment(this.env);
      iteration.define(node.variable.name, item, true);
      const previous = this.env;
      this.env = iteration;
      let completion: Completed;
      try {
        completion = this.visitBlock(node.body);
      } finally {
        this.env = previous;
      }
      if (completion?.kind === "break") {
        break;
      }
      if (completion?.kind === "return") {
        return completion;
      }
    }
    return undefined;
  }

  /** The values a `para` loop visits, snapshotted so mutating the collection is safe. */
  private iterationItems(iterable: Value, span: Span): Value[] {
    if (typeof iterable === "string") {
      return Array.from({ length: iterable.length }, (_, index) => iterable.charAt(index));
    }
    if (iterable !== null && typeof iterable === "object") {
      if (iterable.kind === "list") {
        return [...iterable.items];
      }
      if (iterable.kind === "map") {
        return [...iterable.entries.keys()];
      }
    }
    throw this.error({ code: "not_iterable", type: typeOf(iterable) }, span);
  }

  visitReturn(node: ReturnStatement): Completed {
    const value = node.value === undefined ? null : acceptExpr(node.value, this);
    return { kind: "return", value };
  }

  visitBreak(): Completed {
    return BREAK;
  }

  visitContinue(): Completed {
    return CONTINUE;
  }

  visitExpressionStatement(node: ExpressionStatement): Completed {
    acceptExpr(node.expression, this);
    return undefined;
  }

  // ---- expressions -------------------------------------------------------------------

  visitNumberLiteral(node: NumberLiteral): Value {
    return node.value;
  }

  visitStringLiteral(node: StringLiteral): Value {
    let text = "";
    for (const part of node.parts) {
      text +=
        part.kind === "text" ? part.value : stringify(acceptExpr(part.expression, this), this.lang);
      this.checkSize(text.length, node.span);
    }
    return text;
  }

  visitBooleanLiteral(node: BooleanLiteral): Value {
    return node.value;
  }

  visitNullLiteral(): Value {
    return null;
  }

  visitIdentifier(node: Identifier): Value {
    const binding = this.env.lookup(node.name);
    if (binding === undefined) {
      throw this.error({ code: "undefined_variable", name: node.name }, node.span);
    }
    if (!binding.initialized) {
      throw this.error({ code: "uninitialized_variable", name: node.name }, node.span);
    }
    return binding.value;
  }

  visitListLiteral(node: ListLiteral): Value {
    this.checkSize(node.elements.length, node.span);
    const list: ListValue = { kind: "list", items: node.elements.map((e) => acceptExpr(e, this)) };
    return list;
  }

  visitMapLiteral(node: MapLiteral): Value {
    const entries = new Map<string, Value>();
    for (const entry of node.entries) {
      const key = this.visitStringLiteral(entry.key) as string;
      entries.set(key, acceptExpr(entry.value, this));
    }
    const map: MapValue = { kind: "map", entries };
    return map;
  }

  visitUnary(node: UnaryExpression): Value {
    const operand = acceptExpr(node.operand, this);
    if (node.operator === "not") {
      return !isTruthy(operand);
    }
    if (typeof operand !== "number") {
      throw this.error(
        { code: "invalid_operand", operator: "-", operand: typeOf(operand) },
        node.span,
      );
    }
    return this.finite(-operand, node.span);
  }

  visitLogical(node: LogicalExpression): Value {
    const left = acceptExpr(node.left, this);
    const decided = node.operator === "or" ? isTruthy(left) : !isTruthy(left);
    return decided ? left : acceptExpr(node.right, this);
  }

  visitBinary(node: BinaryExpression): Value {
    const left = acceptExpr(node.left, this);
    const right = acceptExpr(node.right, this);
    const { operator, span } = node;
    switch (operator) {
      case "==":
        return valuesEqual(left, right);
      case "!=":
        return !valuesEqual(left, right);
      case "+":
        if (typeof left === "string" && typeof right === "string") {
          this.checkSize(left.length + right.length, span);
          return left + right;
        }
        break;
      case "<":
      case "<=":
      case ">":
      case ">=":
        if (
          (typeof left === "number" && typeof right === "number") ||
          (typeof left === "string" && typeof right === "string")
        ) {
          return compare(operator, left, right);
        }
        throw this.operandsError(operator, left, right, span);
      case "-":
      case "*":
      case "/":
      case "%":
        break;
    }
    if (typeof left !== "number" || typeof right !== "number") {
      throw this.operandsError(operator, left, right, span);
    }
    return this.finite(this.arithmetic(operator, left, right, span), span);
  }

  private arithmetic(operator: string, left: number, right: number, span: Span): number {
    switch (operator) {
      case "+":
        return left + right;
      case "-":
        return left - right;
      case "*":
        return left * right;
      case "/":
      case "%":
        if (right === 0) {
          throw this.error({ code: "division_by_zero", operator }, span);
        }
        return operator === "/" ? left / right : left % right;
      default:
        throw new Error(`interpreter invariant violated: unknown operator ${operator}`);
    }
  }

  private operandsError(operator: string, left: Value, right: Value, span: Span): VortexError {
    return this.error(
      { code: "invalid_operands", operator, left: typeOf(left), right: typeOf(right) },
      span,
    );
  }

  visitAssign(node: AssignExpression): Value {
    const { target } = node;
    switch (target.kind) {
      case "Identifier": {
        const value = acceptExpr(node.value, this);
        this.assignVariable(target, value);
        return value;
      }
      case "Index": {
        const container = acceptExpr(target.object, this);
        const index = acceptExpr(target.index, this);
        const value = acceptExpr(node.value, this);
        this.assignIndex(container, index, value, target);
        return value;
      }
      case "Member": {
        const container = acceptExpr(target.object, this);
        const value = acceptExpr(node.value, this);
        if (container !== null && typeof container === "object" && container.kind === "module") {
          throw this.error(
            { code: "namespace_readonly", module: moduleDisplayName(container, this.lang) },
            target.span,
          );
        }
        if (container === null || typeof container !== "object" || container.kind !== "map") {
          throw this.error({ code: "member_unsupported", type: typeOf(container) }, target.span);
        }
        container.entries.set(target.property.name, value);
        return value;
      }
    }
  }

  private assignVariable(target: Identifier, value: Value): void {
    const binding = this.env.lookup(target.name);
    if (binding === undefined) {
      throw this.error({ code: "undefined_variable", name: target.name }, target.span);
    }
    if (!binding.initialized) {
      throw this.error({ code: "uninitialized_variable", name: target.name }, target.span);
    }
    if (!binding.mutable) {
      throw this.error({ code: "assign_to_constant", name: target.name }, target.span);
    }
    binding.value = value;
  }

  private assignIndex(container: Value, index: Value, value: Value, node: IndexExpression): void {
    if (typeof container === "string") {
      throw this.error({ code: "text_assignment" }, node.span);
    }
    if (container !== null && typeof container === "object") {
      if (container.kind === "list") {
        container.items[this.listIndex(container.items.length, index, "list", node.index.span)] =
          value;
        return;
      }
      if (container.kind === "map") {
        container.entries.set(this.mapKey(index, node.index.span), value);
        return;
      }
    }
    throw this.error({ code: "not_indexable", type: typeOf(container) }, node.span);
  }

  visitIndex(node: IndexExpression): Value {
    const container = acceptExpr(node.object, this);
    const index = acceptExpr(node.index, this);
    if (typeof container === "string") {
      return container.charAt(this.listIndex(container.length, index, "text", node.index.span));
    }
    if (container !== null && typeof container === "object") {
      if (container.kind === "list") {
        const position = this.listIndex(container.items.length, index, "list", node.index.span);
        return container.items[position] ?? null;
      }
      if (container.kind === "map") {
        return container.entries.get(this.mapKey(index, node.index.span)) ?? null;
      }
    }
    throw this.error({ code: "not_indexable", type: typeOf(container) }, node.span);
  }

  visitMember(node: MemberExpression): Value {
    const container = acceptExpr(node.object, this);
    if (container !== null && typeof container === "object") {
      if (container.kind === "map") {
        return container.entries.get(node.property.name) ?? null;
      }
      if (container.kind === "module") {
        const member = container.members.get(node.property.name);
        if (member === undefined) {
          throw this.unknownMember(container, node.property.name, node.property.span);
        }
        return member;
      }
    }
    throw this.error({ code: "member_unsupported", type: typeOf(container) }, node.span);
  }

  /** Validates an index for a list/text of `length` items (docs/spec.md §4.4). */
  private listIndex(length: number, index: Value, container: "list" | "text", span: Span): number {
    if (typeof index !== "number") {
      throw this.error({ code: "index_type", container, type: typeOf(index) }, span);
    }
    if (!Number.isInteger(index)) {
      throw this.error({ code: "index_not_integer", index }, span);
    }
    if (index < 0) {
      throw this.error({ code: "index_negative", index }, span);
    }
    if (index >= length) {
      throw this.error({ code: "index_out_of_range", index, length }, span);
    }
    return index;
  }

  private mapKey(index: Value, span: Span): string {
    if (typeof index !== "string") {
      throw this.error({ code: "map_key_not_text", type: typeOf(index) }, span);
    }
    return index;
  }

  visitCall(node: CallExpression): Value {
    const callee = acceptExpr(node.callee, this);
    const args = node.args.map((arg) => acceptExpr(arg, this));
    // Dispatches here instead of through `callValue`: this is the hot path of every recursive
    // program, and one JavaScript frame less per Vortex call is what keeps the default
    // `maxCallDepth` reachable before the host stack runs out.
    if (callee !== null && typeof callee === "object") {
      if (callee.kind === "function") {
        this.tick(node.span);
        return this.callUser(callee, args, node.span, node.argsSpan);
      }
      if (callee.kind === "native") {
        this.tick(node.span);
        return this.callNative(callee.fn, args, node.span, node.argsSpan);
      }
    }
    throw this.error({ code: "not_callable", type: typeOf(callee) }, node.span);
  }

  /**
   * Calls any callable value on behalf of a native function (`NativeContext.call`). `span` is
   * where the call happens (used for the step, the call stack and errors) and `argsSpan` is what
   * an arity error underlines; a native passes its own call site for both. Keep it in step with
   * the dispatch in {@link visitCall}.
   */
  private callValue(
    callee: Value,
    args: readonly Value[],
    span: Span,
    argsSpan: Span = span,
  ): Value {
    if (callee !== null && typeof callee === "object") {
      if (callee.kind === "native") {
        this.tick(span);
        return this.callNative(callee.fn, args, span, argsSpan);
      }
      if (callee.kind === "function") {
        this.tick(span);
        return this.callUser(callee, args, span, argsSpan);
      }
    }
    throw this.error({ code: "not_callable", type: typeOf(callee) }, span);
  }

  private checkArity(name: string, min: number, max: number, received: number, span: Span): void {
    if (received < min || received > max) {
      throw this.error({ code: "wrong_arity", name, min, max, received }, span);
    }
  }

  private callUser(
    fn: UserFunctionValue,
    args: readonly Value[],
    span: Span,
    argsSpan: Span,
  ): Value {
    const label = functionLabel(fn.name, this.lang);
    this.checkArity(label, fn.minArity, fn.params.length, args.length, argsSpan);
    if (this.frames.length >= this.limits.maxCallDepth) {
      throw this.error({ code: "limit_call_depth", max: this.limits.maxCallDepth }, span);
    }
    const callerSite = this.site;
    this.frames.push({
      fn: label,
      line: span.line,
      column: span.column,
      site: callerSite,
      env: this.env,
    });
    try {
      this.site = fn.origin;
      const scope = new Environment(fn.closure);
      for (const param of fn.params) {
        scope.hoist(param.name.name, true);
      }
      this.env = scope;
      fn.params.forEach((param, index) => {
        const given = args[index];
        const value =
          given !== undefined
            ? given
            : param.defaultValue === undefined
              ? null
              : acceptExpr(param.defaultValue, this);
        scope.define(param.name.name, value, true);
      });
      const completion = this.executeStatements(fn.body.body, scope);
      return completion?.kind === "return" ? completion.value : null;
    } catch (error) {
      // The JavaScript stack can run out before `maxCallDepth` when each call evaluates deeply
      // nested expressions. Converting it here (while the frame is still on `frames`) keeps the
      // call stack in the error; if building the error overflows again, the next frame up retries.
      // The error belongs to the call site, which is in the caller's file.
      if (error instanceof RangeError) {
        throw this.error({ code: "limit_native_stack" }, span, callerSite);
      }
      throw error;
    } finally {
      this.leaveCall();
    }
  }

  /** Ends the innermost user-function call: restores the caller's environment and place. */
  private leaveCall(): void {
    const frame = this.frames.pop();
    if (frame === undefined) {
      throw new Error("interpreter invariant violated: no active call to leave");
    }
    this.env = frame.env;
    this.site = frame.site;
  }

  private callNative(
    fn: NativeFunction,
    args: readonly Value[],
    span: Span,
    argsSpan: Span,
  ): Value {
    this.checkArity(
      this.lang === "pt" ? fn.name : fn.alias,
      fn.minArity,
      fn.maxArity,
      args.length,
      argsSpan,
    );
    const previous = this.callSpan;
    this.callSpan = span;
    try {
      return fn.call(this.nativeContext, args);
    } finally {
      this.callSpan = previous;
    }
  }

  /** Evaluates one expression; exposed for tests of expression-level behaviour. */
  evaluate(expression: Expr): Value {
    return acceptExpr(expression, this);
  }
}

const NO_SPAN: Span = { start: 0, end: 1, line: 1, column: 1 };

/** Names an import statement binds in the importing scope (also used for hoisting). */
function importedNames(statement: ImportStatement): string[] {
  const { binding } = statement;
  if (binding.kind === "named") {
    return binding.names.map((name) => name.name);
  }
  return [binding.alias?.name ?? deriveNamespaceName(statement.specifier)];
}

function compare(
  operator: "<" | "<=" | ">" | ">=",
  left: number | string,
  right: number | string,
): boolean {
  switch (operator) {
    case "<":
      return left < right;
    case "<=":
      return left <= right;
    case ">":
      return left > right;
    case ">=":
      return left >= right;
  }
}

/** Result of {@link runProgram}. */
export interface ExecutionResult {
  readonly errors: readonly VortexError[];
  readonly steps: number;
}

/**
 * Executes `program` and converts every failure into a located `VortexError`. A JavaScript
 * stack overflow (an absurdly deep expression) becomes a `limit_native_stack` RuntimeError;
 * any other exception is an interpreter bug and is rethrown instead of being hidden.
 */
export function runProgram(program: Program, options: InterpreterOptions): ExecutionResult {
  const interpreter = new Interpreter(options);
  try {
    interpreter.execute(program);
    return { errors: [], steps: interpreter.steps };
  } catch (error) {
    if (error instanceof VortexError) {
      return { errors: [error], steps: interpreter.steps };
    }
    if (error instanceof RangeError) {
      const site: ErrorSite = { file: options.file, source: options.source, lang: options.lang };
      const description = describeRuntimeProblem({ code: "limit_native_stack" }, options.lang);
      return {
        errors: [
          createError(site, "RuntimeError", "limit_native_stack", description, program.span),
        ],
        steps: interpreter.steps,
      };
    }
    throw error;
  }
}
