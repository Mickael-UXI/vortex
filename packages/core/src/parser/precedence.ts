import type { BinaryOperator, LogicalOperator } from "./ast.js";
import type { TokenType } from "../lexer/tokens.js";

/**
 * Operator precedence levels, lowest to highest (docs/spec.md §3.1). The numbers are only
 * meaningful relative to each other.
 */
export const Precedence = {
  Assignment: 1,
  Or: 2,
  And: 3,
  Equality: 4,
  Comparison: 5,
  Term: 6,
  Factor: 7,
  Unary: 8,
  Postfix: 9,
} as const;

export type InfixRule =
  | { readonly logical: false; readonly operator: BinaryOperator; readonly precedence: number }
  | { readonly logical: true; readonly operator: LogicalOperator; readonly precedence: number };

function binary(operator: BinaryOperator, precedence: number): InfixRule {
  return { logical: false, operator, precedence };
}

function logical(operator: LogicalOperator, precedence: number): InfixRule {
  return { logical: true, operator, precedence };
}

/**
 * Left-associative infix operators, keyed by canonical token type. Assignment (right
 * associative) and the postfix forms are handled by dedicated parser methods, not by this table.
 */
export const INFIX_RULES: ReadonlyMap<TokenType, InfixRule> = new Map<TokenType, InfixRule>([
  ["OR", logical("or", Precedence.Or)],
  ["AND", logical("and", Precedence.And)],
  ["EQUAL_EQUAL", binary("==", Precedence.Equality)],
  ["BANG_EQUAL", binary("!=", Precedence.Equality)],
  ["LESS", binary("<", Precedence.Comparison)],
  ["LESS_EQUAL", binary("<=", Precedence.Comparison)],
  ["GREATER", binary(">", Precedence.Comparison)],
  ["GREATER_EQUAL", binary(">=", Precedence.Comparison)],
  ["PLUS", binary("+", Precedence.Term)],
  ["MINUS", binary("-", Precedence.Term)],
  ["STAR", binary("*", Precedence.Factor)],
  ["SLASH", binary("/", Precedence.Factor)],
  ["PERCENT", binary("%", Precedence.Factor)],
]);
