/** Canonical keyword token types. Every PT/EN spelling maps to exactly one of these. */
export type KeywordType =
  | "VAR"
  | "CONST"
  | "FUNCTION"
  | "RETURN"
  | "IF"
  | "ELSE"
  | "WHILE"
  | "FOR"
  | "IN"
  | "BREAK"
  | "CONTINUE"
  | "AND"
  | "OR"
  | "NOT"
  | "TRUE"
  | "FALSE"
  | "NULL"
  | "IMPORT"
  | "EXPORT"
  | "FROM"
  | "AS";

export type PunctuationType =
  | "LEFT_PAREN"
  | "RIGHT_PAREN"
  | "LEFT_BRACE"
  | "RIGHT_BRACE"
  | "LEFT_BRACKET"
  | "RIGHT_BRACKET"
  | "COMMA"
  | "SEMICOLON"
  | "COLON"
  | "DOT"
  | "PLUS"
  | "MINUS"
  | "STAR"
  | "SLASH"
  | "PERCENT"
  | "EQUAL"
  | "EQUAL_EQUAL"
  | "BANG_EQUAL"
  | "LESS"
  | "LESS_EQUAL"
  | "GREATER"
  | "GREATER_EQUAL";

/** Every token type the lexer can produce. */
export type TokenType =
  KeywordType | PunctuationType | "IDENTIFIER" | "NUMBER" | "STRING" | "NEWLINE" | "EOF";

/**
 * A region of the source. `start` is inclusive and `end` exclusive (UTF-16 offsets);
 * `line` and `column` are 1-based and describe `start`.
 */
export interface Span {
  readonly start: number;
  readonly end: number;
  readonly line: number;
  readonly column: number;
}

interface TokenBase<T extends TokenType> {
  readonly type: T;
  /** The exact source text of the token (keywords keep the spelling the user wrote). */
  readonly lexeme: string;
  readonly span: Span;
}

/** Token types that carry no extra payload. */
export type SimpleTokenType = Exclude<TokenType, "IDENTIFIER" | "NUMBER" | "STRING">;

export type SimpleToken = TokenBase<SimpleTokenType>;

export interface IdentifierToken extends TokenBase<"IDENTIFIER"> {
  /** The identifier normalised to NFC; this is the name used for scoping and lookups. */
  readonly name: string;
}

export interface NumberToken extends TokenBase<"NUMBER"> {
  /** Always finite. */
  readonly value: number;
}

/** A run of literal text inside a string, with escapes already decoded. */
export interface TextPart {
  readonly kind: "text";
  readonly value: string;
  readonly span: Span;
}

/**
 * An interpolation `{ ... }`. `tokens` are the tokens of the inner expression, always ending
 * with an `EOF` token located at the closing brace. An empty interpolation therefore has
 * exactly one token (`EOF`); reporting it is the parser's job.
 */
export interface ExpressionPart {
  readonly kind: "expr";
  readonly tokens: readonly Token[];
  /** From the opening `{` to the closing `}`, both included. */
  readonly span: Span;
}

export type StringPart = TextPart | ExpressionPart;

export interface StringToken extends TokenBase<"STRING"> {
  /** Never contains empty text parts; the empty string `""` has no parts at all. */
  readonly parts: readonly StringPart[];
}

export type Token = SimpleToken | IdentifierToken | NumberToken | StringToken;
