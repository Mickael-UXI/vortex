import {
  AstPrinter,
  check,
  createBufferOutput,
  parse,
  printProgram,
  run,
  tokenize,
  type CheckOptions,
  type ParseOptions,
  type Program,
  type RunOptions,
  type Token,
  type TokenizeOptions,
  type TokenType,
  type VortexError,
} from "../src/index.js";

/** Tokenizes and fails the test immediately if the lexer reported errors. */
export function lexOk(source: string): readonly Token[] {
  const result = tokenize(source);
  if (result.errors.length > 0) {
    throw new Error(`unexpected lex errors: ${result.errors.map((e) => e.message).join("; ")}`);
  }
  return result.tokens;
}

/** Token types of a clean tokenization, without the trailing EOF. */
export function typesOf(source: string): TokenType[] {
  return lexOk(source)
    .map((token) => token.type)
    .filter((type) => type !== "EOF");
}

/** Token types including NEWLINE, without the trailing EOF, for any options. */
export function typesWith(source: string, options: TokenizeOptions = {}): TokenType[] {
  return tokenize(source, options)
    .tokens.map((token) => token.type)
    .filter((type) => type !== "EOF");
}

/** Parses and fails the test immediately if the lexer or the parser reported errors. */
export function parseOk(source: string, options: ParseOptions = {}): Program {
  const result = parse(source, options);
  if (result.errors.length > 0) {
    throw new Error(`unexpected errors: ${result.errors.map((e) => e.message).join("; ")}`);
  }
  return result.program;
}

/** All errors reported for `source` (lexer errors or parser errors). */
export function errorsOf(source: string, options: ParseOptions = {}): readonly VortexError[] {
  return parse(source, options).errors;
}

/** Whole program printed as S-expressions. */
export function sexp(source: string): string {
  return printProgram(parseOk(source));
}

/** Prints the single expression statement that `source` consists of. */
export function expr(source: string): string {
  const { body } = parseOk(source);
  const [only] = body;
  if (body.length !== 1 || only?.kind !== "ExpressionStatement") {
    const kinds = body.map((s) => s.kind).join();
    throw new Error(`expected a single expression statement, got ${kinds}`);
  }
  return new AstPrinter().printExpr(only.expression);
}

/** Prints the single top-level statement that `source` consists of. */
export function stmt(source: string): string {
  const { body } = parseOk(source);
  const [only] = body;
  if (body.length !== 1 || only === undefined) {
    throw new Error(`expected a single statement, got ${body.length}`);
  }
  return new AstPrinter().printStmt(only);
}

/** Outcome of running a program with a buffer as output. */
export interface Ran {
  readonly ok: boolean;
  readonly errors: readonly VortexError[];
  readonly steps: number;
  readonly output: string;
}

/** Runs `source` with a buffer `Output` and returns everything that happened. */
export async function runVx(source: string, options: Partial<RunOptions> = {}): Promise<Ran> {
  const output = createBufferOutput();
  const result = await run(source, { file: "test.vx", ...options, output });
  return { ...result, output: output.text() };
}

/** Output of a program that must run without errors (fails the test otherwise). */
export async function outputOf(source: string, options: Partial<RunOptions> = {}): Promise<string> {
  const ran = await runVx(source, options);
  if (!ran.ok) {
    throw new Error(
      `unexpected errors: ${ran.errors.map((e) => `${e.code}: ${e.message}`).join("; ")}`,
    );
  }
  return ran.output;
}

/** The single error a program must produce when run (fails the test if there is not exactly one). */
export async function runError(
  source: string,
  options: Partial<RunOptions> = {},
): Promise<VortexError> {
  const ran = await runVx(source, options);
  const [only] = ran.errors;
  if (ran.errors.length !== 1 || only === undefined) {
    throw new Error(`expected exactly one error, got ${ran.errors.length}`);
  }
  return only;
}

/** Every semantic/syntax error `check` reports, as `code@line:column` strings. */
export function checkCodes(source: string, options: CheckOptions = {}): string[] {
  return check(source, options).errors.map((e) => `${e.code}@${e.line}:${e.column}`);
}
