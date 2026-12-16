import { describeLexProblem, type LexProblem } from "../errors/lex-messages.js";
import { VortexError } from "../errors/vortex-error.js";
import { DEFAULT_LANG, type Lang } from "../lang.js";
import { KEYWORDS } from "./keywords.js";
import type {
  IdentifierToken,
  NumberToken,
  PunctuationType,
  SimpleTokenType,
  Span,
  StringPart,
  StringToken,
  Token,
  TokenType,
} from "./tokens.js";

/**
 * Lexer contract
 * --------------
 * Responsibility: turn source text into tokens with exact positions; resolve keyword aliases
 *   (PT/EN, with/without accents) into canonical token types; decode string escapes; split
 *   interpolated strings into parts; insert NEWLINE tokens according to docs/spec.md §2.8.
 * Input:  a source string plus optional `file` (for diagnostics) and `lang` (message language).
 * Output: `{ tokens, errors }`. `tokens` always ends with exactly one top-level EOF token.
 *   Invalid input is skipped and reported, so one run reports many errors.
 * Errors: only `VortexError` with `kind: "LexError"`. The lexer never throws on any input.
 * Dependencies: none besides the standard ECMAScript library (no DOM, no Node).
 * Invariants: the lexer is a pure function of its input; token spans are in increasing order and
 *   within `[0, source.length]`; every NUMBER value is finite; no NEWLINE follows a NEWLINE.
 */

export interface TokenizeOptions {
  /** Name used in diagnostics. Defaults to `<input>`. */
  readonly file?: string;
  /** Language of error messages. Defaults to Portuguese. */
  readonly lang?: Lang;
}

export interface TokenizeResult {
  readonly tokens: readonly Token[];
  readonly errors: readonly VortexError[];
}

/** Why a region scan stopped. */
type RegionStop = "eof" | "newline" | "close";

interface Region {
  readonly tokens: Token[];
  readonly interpolation: boolean;
  last: TokenType | undefined;
  /** Depth of `(` and `[` only: inside them line breaks are not statement terminators. */
  parenDepth: number;
  braceDepth: number;
}

/** Tokens after which a line break terminates the statement. */
const STATEMENT_ENDERS: ReadonlySet<TokenType> = new Set<TokenType>([
  "IDENTIFIER",
  "NUMBER",
  "STRING",
  "TRUE",
  "FALSE",
  "NULL",
  "RIGHT_PAREN",
  "RIGHT_BRACKET",
  "RIGHT_BRACE",
  "RETURN",
  "BREAK",
  "CONTINUE",
]);

const PAREN_DELTA: ReadonlyMap<TokenType, number> = new Map<TokenType, number>([
  ["LEFT_PAREN", 1],
  ["LEFT_BRACKET", 1],
  ["RIGHT_PAREN", -1],
  ["RIGHT_BRACKET", -1],
]);

const BRACE_DELTA: ReadonlyMap<TokenType, number> = new Map<TokenType, number>([
  ["LEFT_BRACE", 1],
  ["RIGHT_BRACE", -1],
]);

const SINGLE_CHAR: ReadonlyMap<string, PunctuationType> = new Map<string, PunctuationType>([
  ["(", "LEFT_PAREN"],
  [")", "RIGHT_PAREN"],
  ["{", "LEFT_BRACE"],
  ["}", "RIGHT_BRACE"],
  ["[", "LEFT_BRACKET"],
  ["]", "RIGHT_BRACKET"],
  [",", "COMMA"],
  [";", "SEMICOLON"],
  [":", "COLON"],
  [".", "DOT"],
  ["+", "PLUS"],
  ["-", "MINUS"],
  ["*", "STAR"],
  ["%", "PERCENT"],
]);

const ESCAPES: ReadonlyMap<string, string> = new Map([
  ["n", "\n"],
  ["t", "\t"],
  ["r", "\r"],
  ['"', '"'],
  ["\\", "\\"],
  ["{", "{"],
  ["}", "}"],
]);

const IDENTIFIER = /[\p{L}_][\p{L}\p{M}\p{Nd}_]*/uy;
const WHITESPACE = /\s/;
const LINE_BREAK = /[\r\n]/;

function isDigit(char: string): boolean {
  return char >= "0" && char <= "9";
}

class Scanner {
  readonly errors: VortexError[] = [];
  private pos = 0;
  private readonly lineStarts: number[] = [0];

  constructor(
    private readonly source: string,
    private readonly file: string,
    private readonly lang: Lang,
  ) {
    for (let i = 0; i < source.length; i += 1) {
      const char = source.charAt(i);
      if (char === "\r" && source.charAt(i + 1) === "\n") {
        i += 1;
        this.lineStarts.push(i + 1);
      } else if (char === "\n" || char === "\r") {
        this.lineStarts.push(i + 1);
      }
    }
  }

  run(): TokenizeResult {
    const { tokens } = this.scanRegion(false);
    tokens.push({
      type: "EOF",
      lexeme: "",
      span: this.span(this.source.length, this.source.length),
    });
    return { tokens, errors: this.errors };
  }

  // ---- positions and diagnostics -------------------------------------------------------

  private span(start: number, end: number): Span {
    let low = 0;
    let high = this.lineStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if ((this.lineStarts[middle] ?? 0) <= start) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return { start, end, line: low + 1, column: start - (this.lineStarts[low] ?? 0) + 1 };
  }

  private report(problem: LexProblem, start: number, end: number): void {
    const { message, hint } = describeLexProblem(problem, this.lang);
    const { line, column } = this.span(start, end);
    this.errors.push(
      new VortexError({
        kind: "LexError",
        code: problem.code,
        message,
        line,
        column,
        length: Math.max(1, end - start),
        file: this.file,
        ...(hint === undefined ? {} : { hint }),
      }),
    );
  }

  // ---- token emission ------------------------------------------------------------------

  private push(region: Region, token: Token): void {
    region.tokens.push(token);
    region.last = token.type;
    const parenDelta = PAREN_DELTA.get(token.type);
    if (parenDelta !== undefined) {
      region.parenDepth = Math.max(0, region.parenDepth + parenDelta);
    }
    const braceDelta = BRACE_DELTA.get(token.type);
    if (braceDelta !== undefined) {
      region.braceDepth = Math.max(0, region.braceDepth + braceDelta);
    }
  }

  private emit(region: Region, type: SimpleTokenType, start: number, end: number): void {
    this.pos = end;
    this.push(region, { type, lexeme: this.source.slice(start, end), span: this.span(start, end) });
  }

  /** Emits a NEWLINE token when spec §2.8 says a line break terminates the statement. */
  private lineBreakAt(region: Region, start: number, end: number): void {
    if (region.last !== undefined && STATEMENT_ENDERS.has(region.last) && region.parenDepth === 0) {
      this.emit(region, "NEWLINE", start, end);
    }
  }

  // ---- scanning ------------------------------------------------------------------------

  private scanRegion(interpolation: boolean): { tokens: Token[]; stop: RegionStop } {
    const region: Region = {
      tokens: [],
      interpolation,
      last: undefined,
      parenDepth: 0,
      braceDepth: 0,
    };
    for (;;) {
      if (this.pos >= this.source.length) {
        return { tokens: region.tokens, stop: "eof" };
      }
      const char = this.source.charAt(this.pos);
      if (char === "\n" || char === "\r") {
        if (interpolation) {
          return { tokens: region.tokens, stop: "newline" };
        }
        const start = this.pos;
        this.pos += char === "\r" && this.source.charAt(this.pos + 1) === "\n" ? 2 : 1;
        this.lineBreakAt(region, start, this.pos);
        continue;
      }
      if (char === "}" && interpolation && region.braceDepth === 0) {
        return { tokens: region.tokens, stop: "close" };
      }
      const stop = this.scanOne(region, char);
      if (stop !== undefined) {
        return { tokens: region.tokens, stop };
      }
    }
  }

  private scanOne(region: Region, char: string): RegionStop | undefined {
    if (WHITESPACE.test(char)) {
      this.pos += 1;
      return undefined;
    }
    const single = SINGLE_CHAR.get(char);
    if (single !== undefined) {
      this.emit(region, single, this.pos, this.pos + 1);
      return undefined;
    }
    switch (char) {
      case "/":
        return this.scanSlash(region);
      case '"':
        this.scanString(region);
        return undefined;
      case "=":
        this.scanWithEqual(region, "EQUAL_EQUAL", "EQUAL");
        return undefined;
      case "<":
        this.scanWithEqual(region, "LESS_EQUAL", "LESS");
        return undefined;
      case ">":
        this.scanWithEqual(region, "GREATER_EQUAL", "GREATER");
        return undefined;
      case "!":
        if (this.source.charAt(this.pos + 1) === "=") {
          this.emit(region, "BANG_EQUAL", this.pos, this.pos + 2);
        } else {
          this.report({ code: "bang_operator" }, this.pos, this.pos + 1);
          this.pos += 1;
        }
        return undefined;
      case "&":
      case "|":
        this.scanLogicalSymbol(char);
        return undefined;
      default:
        break;
    }
    if (isDigit(char)) {
      this.scanNumber(region);
    } else if (this.matchAt(IDENTIFIER, this.pos) !== undefined) {
      this.scanIdentifier(region);
    } else {
      const unexpected = String.fromCodePoint(this.source.codePointAt(this.pos) ?? 0);
      this.report(
        { code: "unexpected_character", char: unexpected },
        this.pos,
        this.pos + unexpected.length,
      );
      this.pos += unexpected.length;
    }
    return undefined;
  }

  private matchAt(pattern: RegExp, offset: number): string | undefined {
    pattern.lastIndex = offset;
    const match = pattern.exec(this.source);
    return match === null ? undefined : match[0];
  }

  private scanWithEqual(region: Region, withEqual: SimpleTokenType, alone: SimpleTokenType): void {
    if (this.source.charAt(this.pos + 1) === "=") {
      this.emit(region, withEqual, this.pos, this.pos + 2);
    } else {
      this.emit(region, alone, this.pos, this.pos + 1);
    }
  }

  private scanLogicalSymbol(char: string): void {
    if (this.source.charAt(this.pos + 1) === char) {
      const symbol = char === "&" ? "&&" : "||";
      this.report({ code: "logical_symbol", symbol }, this.pos, this.pos + 2);
      this.pos += 2;
    } else {
      this.report({ code: "unexpected_character", char }, this.pos, this.pos + 1);
      this.pos += 1;
    }
  }

  /** Handles `//`, `/* ... *\/` and the division operator. */
  private scanSlash(region: Region): RegionStop | undefined {
    const start = this.pos;
    const next = this.source.charAt(start + 1);
    if (next === "/") {
      while (this.pos < this.source.length && !LINE_BREAK.test(this.source.charAt(this.pos))) {
        this.pos += 1;
      }
      return undefined;
    }
    if (next === "*") {
      const close = this.source.indexOf("*/", start + 2);
      if (close === -1) {
        this.report({ code: "unterminated_block_comment" }, start, start + 2);
        this.pos = this.source.length;
        return undefined;
      }
      const end = close + 2;
      if (LINE_BREAK.test(this.source.slice(start, end))) {
        if (region.interpolation) {
          return "newline";
        }
        this.lineBreakAt(region, start, end);
      }
      this.pos = end;
      return undefined;
    }
    this.emit(region, "SLASH", start, start + 1);
    return undefined;
  }

  private scanNumber(region: Region): void {
    const start = this.pos;
    let end = start;
    while (isDigit(this.source.charAt(end))) {
      end += 1;
    }
    if (this.source.charAt(end) === "." && isDigit(this.source.charAt(end + 1))) {
      end += 1;
      while (isDigit(this.source.charAt(end))) {
        end += 1;
      }
    }
    const letters = this.matchAt(IDENTIFIER, end);
    if (letters !== undefined) {
      const lexeme = this.source.slice(start, end) + letters;
      this.report({ code: "number_followed_by_letters", lexeme }, start, start + lexeme.length);
      this.pos = start + lexeme.length;
      return;
    }
    const lexeme = this.source.slice(start, end);
    const value = Number(lexeme);
    this.pos = end;
    if (!Number.isFinite(value)) {
      this.report({ code: "number_out_of_range" }, start, end);
      return;
    }
    const token: NumberToken = { type: "NUMBER", lexeme, span: this.span(start, end), value };
    this.push(region, token);
  }

  private scanIdentifier(region: Region): void {
    const start = this.pos;
    const lexeme = this.matchAt(IDENTIFIER, start) ?? "";
    const end = start + lexeme.length;
    const name = lexeme.normalize("NFC");
    const keyword = KEYWORDS.get(name);
    this.pos = end;
    if (keyword !== undefined) {
      this.push(region, { type: keyword, lexeme, span: this.span(start, end) });
      return;
    }
    const token: IdentifierToken = {
      type: "IDENTIFIER",
      lexeme,
      span: this.span(start, end),
      name,
    };
    this.push(region, token);
  }

  private scanString(region: Region): void {
    const start = this.pos;
    const errorsBefore = this.errors.length;
    const parts: StringPart[] = [];
    let text = "";
    let textStart = start + 1;
    this.pos += 1;

    const flushText = (end: number): void => {
      if (text.length > 0) {
        parts.push({ kind: "text", value: text, span: this.span(textStart, end) });
        text = "";
      }
    };

    for (;;) {
      const char = this.source.charAt(this.pos);
      if (this.pos >= this.source.length || char === "\n" || char === "\r") {
        this.report({ code: "unterminated_string" }, start, start + 1);
        return;
      }
      if (char === '"') {
        flushText(this.pos);
        this.pos += 1;
        break;
      }
      if (char === "\\") {
        const next = this.source.charAt(this.pos + 1);
        const decoded = ESCAPES.get(next);
        if (decoded !== undefined) {
          if (text === "") {
            textStart = this.pos;
          }
          text += decoded;
          this.pos += 2;
        } else if (next === "" || next === "\n" || next === "\r") {
          this.pos += 1; // the next iteration reports the unterminated string
        } else {
          const sequence = `\\${String.fromCodePoint(this.source.codePointAt(this.pos + 1) ?? 0)}`;
          this.report({ code: "invalid_escape", sequence }, this.pos, this.pos + sequence.length);
          this.pos += sequence.length;
        }
        continue;
      }
      if (char === "{") {
        flushText(this.pos);
        const open = this.pos;
        this.pos += 1;
        const inner = this.scanRegion(true);
        if (inner.stop !== "close") {
          this.report({ code: "unterminated_string" }, start, start + 1);
          return;
        }
        const close = this.pos;
        inner.tokens.push({ type: "EOF", lexeme: "", span: this.span(close, close) });
        this.pos += 1;
        parts.push({ kind: "expr", tokens: inner.tokens, span: this.span(open, close + 1) });
        continue;
      }
      if (text === "") {
        textStart = this.pos;
      }
      text += char;
      this.pos += 1;
    }

    if (this.errors.length > errorsBefore) {
      return;
    }
    const token: StringToken = {
      type: "STRING",
      lexeme: this.source.slice(start, this.pos),
      span: this.span(start, this.pos),
      parts,
    };
    this.push(region, token);
  }
}

/**
 * Converts `source` into tokens. Never throws; problems are returned in `errors`.
 *
 * Positions are 1-based and columns count UTF-16 code units (docs/spec.md §2.1).
 */
export function tokenize(source: string, options: TokenizeOptions = {}): TokenizeResult {
  return new Scanner(source, options.file ?? "<input>", options.lang ?? DEFAULT_LANG).run();
}
