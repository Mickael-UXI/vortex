/**
 * Public entry point of `@vortex-lang/core`.
 *
 * Implemented so far: language metadata (Phase 0), the lexer (Phase 1), the parser with its AST
 * and printer (Phase 2), the resolver, base interpreter and `check()`/`run()` (Phase 3) and user
 * functions with closures and call stacks (Phase 4), the polished error renderer (Phase 5), the
 * standard library (Phase 6) and user modules with `ModuleResolver` (Phase 7). The sandbox
 * arrives in Phase 8.
 */

import { DEFAULT_LANG } from "./lang.js";
import type { Lang } from "./lang.js";
import type { VortexError } from "./errors/vortex-error.js";
import { parse } from "./parser/parser.js";
import { resolveProgram } from "./analysis/resolver.js";
import { runProgram } from "./interpreter/interpreter.js";
import { loadModuleGraph } from "./modules/loader.js";
import type { ModuleResolver } from "./modules/resolver.js";
import type { Limits } from "./interpreter/limits.js";
import type { Output } from "./interpreter/output.js";

export { DEFAULT_LANG, isLang } from "./lang.js";
export type { Lang } from "./lang.js";

export { VortexError } from "./errors/vortex-error.js";
export type { CallFrame, ErrorKind, VortexErrorInit } from "./errors/vortex-error.js";

export { KEYWORDS, KEYWORD_TABLE } from "./lexer/keywords.js";
export { tokenize } from "./lexer/lexer.js";
export type { TokenizeOptions, TokenizeResult } from "./lexer/lexer.js";
export type {
  ExpressionPart,
  IdentifierToken,
  KeywordType,
  NumberToken,
  PunctuationType,
  SimpleToken,
  SimpleTokenType,
  Span,
  StringPart,
  StringToken,
  TextPart,
  Token,
  TokenType,
} from "./lexer/tokens.js";

export { parse, parseTokens } from "./parser/parser.js";
export type { ParseOptions, ParseResult } from "./parser/parser.js";
export { AstPrinter, printProgram } from "./parser/ast-printer.js";
export { acceptExpr, acceptStmt } from "./parser/ast.js";
export type {
  AssignExpression,
  AssignTarget,
  BinaryExpression,
  BinaryOperator,
  BlockStatement,
  BooleanLiteral,
  BreakStatement,
  CallExpression,
  ConstDeclaration,
  ContinueStatement,
  ExportableDeclaration,
  ExportDeclaration,
  Expr,
  ExprVisitor,
  ExpressionStatement,
  ForStatement,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  IfStatement,
  ImportStatement,
  IndexExpression,
  ListLiteral,
  LogicalExpression,
  LogicalOperator,
  MapEntry,
  MapLiteral,
  MemberExpression,
  NamedImport,
  NamespaceImport,
  Node,
  NullLiteral,
  NumberLiteral,
  Param,
  Program,
  ReturnStatement,
  Stmt,
  StmtVisitor,
  StringInterpolationPart,
  StringLiteral,
  StringPart as AstStringPart,
  StringTextPart,
  UnaryExpression,
  UnaryOperator,
  VarDeclaration,
  WhileStatement,
} from "./parser/ast.js";

export { resolveProgram, deriveNamespaceName } from "./analysis/resolver.js";
export type { ResolveOptions } from "./analysis/resolver.js";
export { Interpreter, runProgram } from "./interpreter/interpreter.js";
export type { ExecutionResult, InterpreterOptions } from "./interpreter/interpreter.js";
export { DEFAULT_LIMITS, resolveLimits, utf8Length } from "./interpreter/limits.js";
export type { Limits } from "./interpreter/limits.js";
export { createBufferOutput } from "./interpreter/output.js";
export type { BufferOutput, Output } from "./interpreter/output.js";
export { Environment } from "./interpreter/environment.js";
export type { Binding } from "./interpreter/environment.js";
export {
  isTruthy,
  functionLabel,
  nativeDisplayName,
  ANONYMOUS,
  moduleDisplayName,
  nativeValue,
  quoteText,
  stringify,
  typeOf,
  valuesEqual,
} from "./interpreter/values.js";
export type {
  ListValue,
  MapValue,
  ModuleValue,
  NativeContext,
  NativeFunction,
  NativeFunctionValue,
  UserFunctionValue,
  Value,
  ValueType,
} from "./interpreter/values.js";
export { GLOBAL_FUNCTIONS, globalNames, parseNumberText } from "./stdlib/index.js";
export { levenshtein, suggest } from "./errors/suggest.js";
export {
  STDLIB_MODULES,
  createModuleValue,
  findStdlibModule,
  isFileSpecifier,
  moduleMemberNames,
  stdlibModuleNames,
} from "./stdlib/modules.js";
export type { StdlibModule } from "./stdlib/modules.js";
export { formatError, formatErrors, MAX_EXCERPT_WIDTH } from "./errors/format.js";
export type { FormatOptions, SourceInput } from "./errors/format.js";
export {
  createMemoryResolver,
  joinModulePath,
  moduleFileCandidates,
  normalizeModulePath,
} from "./modules/resolver.js";
export type { ModuleResolver, ResolvedModule } from "./modules/resolver.js";
export { loadModuleGraph } from "./modules/loader.js";
export type { LoadedModule, LoadOptions, LoadResult, ModuleGraph } from "./modules/loader.js";

/** Options shared by {@link check} and {@link run}. */
export interface CheckOptions {
  /** Name used in diagnostics. Defaults to `<input>`. */
  readonly file?: string;
  /** Language of messages. Defaults to Portuguese. */
  readonly lang?: Lang;
}

/** Result of {@link check}. */
export interface CheckResult {
  /** `true` when `errors` is empty. */
  readonly ok: boolean;
  /** Lexical, syntax and semantic errors, in the order they were found. */
  readonly errors: readonly VortexError[];
}

/** Options for {@link checkModules}. */
export interface CheckModulesOptions extends CheckOptions {
  /**
   * Finds the user modules (`./x`, `../x`, `/x`). Without it every file import is a
   * `modules_unavailable` error. The core never reads files itself (D-49).
   */
  readonly resolver?: ModuleResolver;
}

/** Result of {@link checkModules}. */
export interface CheckModulesResult extends CheckResult {
  /** Source text of every file that was read, entry included (key: canonical path). */
  readonly sources: ReadonlyMap<string, string>;
}

/** Options for {@link run}. */
export interface RunOptions extends CheckModulesOptions {
  /** Where `mostrar` writes. Injected by the host; the core never touches `console`. */
  readonly output: Output;
  /** Overrides for the default execution limits. */
  readonly limits?: Partial<Limits>;
  /**
   * Source of `aleatorio()`: returns numbers in `[0, 1)`. Defaults to `Math.random`; tests inject
   * a deterministic one (D-43).
   */
  readonly random?: () => number;
  /** Source of `agora()`: milliseconds since the Unix epoch. Defaults to `Date.now` (D-43). */
  readonly clock?: () => number;
}

/** Result of {@link run}. */
export interface RunResult extends CheckModulesResult {
  /** `true` when the program was valid and ran to completion. */
  readonly ok: boolean;
  /** Lexical, syntax, semantic or runtime errors; a run reports at most one runtime error. */
  readonly errors: readonly VortexError[];
  /** Steps executed (0 when the program did not start). */
  readonly steps: number;
}

/**
 * Statically checks `source` without running it: lexer, parser and resolver. Never throws.
 * Semantic analysis only runs when there are no lexical or syntax errors. It is synchronous and
 * looks at ONE file: imports of user files are not followed (use {@link checkModules}).
 */
export function check(source: string, options: CheckOptions = {}): CheckResult {
  const parsed = parse(source, options);
  if (parsed.errors.length > 0) {
    return { ok: false, errors: parsed.errors };
  }
  const errors = resolveProgram(parsed.program, source, options);
  return { ok: errors.length === 0, errors };
}

/**
 * Like {@link check}, but follows the imports of user files through `options.resolver` and checks
 * every module that is reached (syntax, semantics, existence, cycles, named imports) without
 * running anything. Errors carry the file they belong to; `sources` has the text of each file so
 * `formatErrors(errors, sources)` can excerpt them. Rejects only if the host's resolver fails.
 */
export async function checkModules(
  source: string,
  options: CheckModulesOptions = {},
): Promise<CheckModulesResult> {
  const loaded = await loadModuleGraph(source, {
    file: options.file ?? "<input>",
    lang: options.lang ?? DEFAULT_LANG,
    resolver: options.resolver,
  });
  return { ok: loaded.errors.length === 0, errors: loaded.errors, sources: loaded.sources };
}

/**
 * Loads (through `options.resolver`), checks and runs `source`. Everything is read and analysed
 * before anything executes, so a program with errors in any file produces no output (D-45).
 * Resolves with the errors instead of rejecting for problems in the Vortex program; it only
 * rejects for host mistakes (invalid `limits`, a failing `ModuleResolver`, a bad random source).
 */
export async function run(source: string, options: RunOptions): Promise<RunResult> {
  const file = options.file ?? "<input>";
  const lang = options.lang ?? DEFAULT_LANG;
  const loaded = await loadModuleGraph(source, { file, lang, resolver: options.resolver });
  const { graph, sources } = loaded;
  const entry = graph?.modules.get(file);
  if (graph === undefined || entry === undefined) {
    return { ok: false, errors: loaded.errors, steps: 0, sources };
  }
  const result = runProgram(entry.program, {
    file,
    source,
    lang,
    output: options.output,
    modules: graph,
    ...(options.limits === undefined ? {} : { limits: options.limits }),
    ...(options.random === undefined ? {} : { random: options.random }),
    ...(options.clock === undefined ? {} : { clock: options.clock }),
  });
  return { ok: result.errors.length === 0, errors: result.errors, steps: result.steps, sources };
}

/** Human-readable language name. */
export const LANGUAGE_NAME = "Vortex";

/** Source file extension, including the leading dot. */
export const FILE_EXTENSION = ".vx";

/** Version of the core package. Kept in sync with `package.json` by a test. */
export const VERSION = "0.0.0";
