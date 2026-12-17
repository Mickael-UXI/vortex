import { KEYWORDS, tokenize, type Token } from "@vortex-lang/core";

/**
 * Syntax highlighting from the core's lexer (docs/spec.md D-65).
 *
 * Responsibility: split a program into consecutive pieces of text, each with a colour class.
 * Input/output: `highlight(source)` returns segments whose texts concatenate to exactly
 *   `source` (nothing is lost or duplicated), even when the program has lexical errors.
 * Method: `tokenize` gives the tokens (and the expressions inside text interpolations); the gaps
 *   between tokens (spaces, comments and anything the lexer rejected) come from the source.
 */

/** What a segment is, which decides its colour (`--tok-<kind>` in index.css). */
export type HighlightKind =
  | "plain"
  | "keyword"
  | "literal"
  | "number"
  | "string"
  | "operator"
  | "punct"
  | "function"
  | "comment";

export interface Segment {
  readonly text: string;
  readonly kind: HighlightKind;
}

interface Range {
  readonly start: number;
  readonly end: number;
  readonly kind: HighlightKind;
}

const OPERATORS: ReadonlySet<string> = new Set([
  "PLUS",
  "MINUS",
  "STAR",
  "SLASH",
  "PERCENT",
  "EQUAL",
  "EQUAL_EQUAL",
  "BANG_EQUAL",
  "LESS",
  "LESS_EQUAL",
  "GREATER",
  "GREATER_EQUAL",
]);

const LITERALS: ReadonlySet<string> = new Set(["TRUE", "FALSE", "NULL"]);

function kindOf(token: Token, next: Token | undefined): HighlightKind | undefined {
  switch (token.type) {
    case "NEWLINE":
    case "EOF":
      return undefined;
    case "IDENTIFIER":
      return next?.type === "LEFT_PAREN" ? "function" : "plain";
    case "NUMBER":
      return "number";
    case "STRING":
      return "string";
    default:
      if (LITERALS.has(token.type)) {
        return "literal";
      }
      if (OPERATORS.has(token.type)) {
        return "operator";
      }
      return KEYWORDS.has(token.lexeme.normalize("NFC")) ? "keyword" : "punct";
  }
}

/** Ranges of `tokens` (a string's interpolated expressions are highlighted inside it). */
function collect(tokens: readonly Token[], out: Range[]): void {
  tokens.forEach((token, index) => {
    if (token.type === "STRING") {
      let cursor = token.span.start;
      for (const part of token.parts) {
        if (part.kind !== "expr") {
          continue;
        }
        out.push({ start: cursor, end: part.span.start, kind: "string" });
        out.push({ start: part.span.start, end: part.span.start + 1, kind: "punct" });
        collect(part.tokens, out);
        out.push({ start: part.span.end - 1, end: part.span.end, kind: "punct" });
        cursor = part.span.end;
      }
      out.push({ start: cursor, end: token.span.end, kind: "string" });
      return;
    }
    const kind = kindOf(token, tokens[index + 1]);
    if (kind !== undefined) {
      out.push({ start: token.span.start, end: token.span.end, kind });
    }
  });
}

const COMMENT = /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g;

/** Text between tokens: comments get their own colour, the rest is plain. */
function gap(text: string, out: Segment[]): void {
  let cursor = 0;
  for (const match of text.matchAll(COMMENT)) {
    if (match.index > cursor) {
      out.push({ text: text.slice(cursor, match.index), kind: "plain" });
    }
    out.push({ text: match[0], kind: "comment" });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) {
    out.push({ text: text.slice(cursor), kind: "plain" });
  }
}

function merge(segments: readonly Segment[]): Segment[] {
  const merged: Segment[] = [];
  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (segment.text === "") {
      continue;
    }
    if (last?.kind === segment.kind) {
      merged[merged.length - 1] = { text: last.text + segment.text, kind: segment.kind };
    } else {
      merged.push(segment);
    }
  }
  return merged;
}

/** Splits `source` into coloured segments. Never throws; the texts always rebuild `source`. */
export function highlight(source: string): Segment[] {
  const ranges: Range[] = [];
  collect(tokenize(source).tokens, ranges);
  const segments: Segment[] = [];
  let cursor = 0;
  for (const range of ranges) {
    const start = Math.max(range.start, cursor);
    const end = Math.min(range.end, source.length);
    if (end <= start) {
      continue;
    }
    if (start > cursor) {
      gap(source.slice(cursor, start), segments);
    }
    segments.push({ text: source.slice(start, end), kind: range.kind });
    cursor = end;
  }
  if (cursor < source.length) {
    gap(source.slice(cursor), segments);
  }
  return merge(segments);
}
