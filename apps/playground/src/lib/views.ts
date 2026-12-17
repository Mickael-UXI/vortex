import {
  parse,
  printProgram,
  tokenize,
  type Lang,
  type Token,
  type VortexError,
} from "@vortex-lang/core";
import { MAX_VIEW_ROWS } from "./config.js";

/**
 * Data of the Tokens and AST views (docs/spec.md D-67).
 *
 * Responsibility: run the lexer or the parser on the active file and describe the result for
 *   display. Never throws: lexical and syntax errors are returned next to whatever was produced.
 * Invariants: at most {@link MAX_VIEW_ROWS} rows/lines are returned (`truncated` says if more
 *   existed).
 */

export interface TokenRow {
  readonly type: string;
  readonly lexeme: string;
  readonly line: number;
  readonly column: number;
}

export interface TokensView {
  readonly rows: readonly TokenRow[];
  readonly total: number;
  readonly truncated: boolean;
  readonly errors: readonly VortexError[];
}

export interface AstView {
  /** The printed tree (S-expressions), possibly cut at {@link MAX_VIEW_ROWS} lines. */
  readonly text: string;
  readonly truncated: boolean;
  readonly errors: readonly VortexError[];
}

function rowOf(token: Token): TokenRow {
  return {
    type: token.type,
    lexeme: token.type === "EOF" ? "" : token.lexeme,
    line: token.span.line,
    column: token.span.column,
  };
}

export function describeTokens(source: string, lang: Lang, file: string): TokensView {
  const { tokens, errors } = tokenize(source, { lang, file });
  return {
    rows: tokens.slice(0, MAX_VIEW_ROWS).map(rowOf),
    total: tokens.length,
    truncated: tokens.length > MAX_VIEW_ROWS,
    errors,
  };
}

export function describeAst(source: string, lang: Lang, file: string): AstView {
  const { program, errors } = parse(source, { lang, file });
  const lines = printProgram(program).split("\n");
  const truncated = lines.length > MAX_VIEW_ROWS;
  return {
    text: (truncated ? lines.slice(0, MAX_VIEW_ROWS) : lines).join("\n"),
    truncated,
    errors,
  };
}
