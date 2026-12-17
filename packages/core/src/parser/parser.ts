import {
  describeParseProblem,
  isKeywordType,
  type ExpectedTokenType,
  type NameContext,
  type ParseProblem,
} from "../errors/parse-messages.js";
import { VortexError } from "../errors/vortex-error.js";
import { DEFAULT_LANG, type Lang } from "../lang.js";
import { KEYWORD_TABLE } from "../lexer/keywords.js";
import { tokenize } from "../lexer/lexer.js";
import type { ExpressionPart, Span, StringToken, Token, TokenType } from "../lexer/tokens.js";
import type {
  AssignExpression,
  BlockStatement,
  ConstDeclaration,
  Expr,
  ExportableDeclaration,
  ExportDeclaration,
  ForStatement,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  IfStatement,
  ImportStatement,
  ListLiteral,
  MapEntry,
  MapLiteral,
  NamedImport,
  NamespaceImport,
  Param,
  Program,
  Stmt,
  StringInterpolationPart,
  StringLiteral,
  StringPart,
  VarDeclaration,
} from "./ast.js";
import { INFIX_RULES, Precedence } from "./precedence.js";

/**
 * Parser contract
 * ---------------
 * Responsibility: turn tokens into an AST (recursive descent for statements, Pratt-style
 *   precedence climbing for expressions) and report syntax errors with recovery. It knows
 *   nothing about scopes, types or execution: those belong to the resolver and the interpreter.
 * Input:  `parse(source, options)` or `parseTokens(tokens, options)`.
 * Output: `{ program, errors }`. `program` is always a `Program`. When `errors` is empty it is a
 *   complete, valid tree; otherwise it is a best-effort tree that must not be executed.
 * Errors: only `VortexError` with `kind: "ParseError"` (plus the lexer's `LexError`s when the
 *   source is passed to `parse`). The parser never throws on any input.
 * Recovery: after an error inside a statement the parser skips tokens until just after a
 *   `;` or NEWLINE, or just before a `}` or a statement keyword, then continues (docs/spec.md §8.2).
 * Dependencies: lexer and error modules only. No DOM, no Node.
 * Invariants: every loop iteration consumes at least one token (no infinite loops on any
 *   input); every node span lies inside its parent's span; the token array ends with EOF.
 */

export interface ParseOptions {
  /** Name used in diagnostics. Defaults to `<input>`. */
  readonly file?: string;
  /** Language of error messages. Defaults to Portuguese. */
  readonly lang?: Lang;
}

export interface ParseResult {
  readonly program: Program;
  readonly errors: readonly VortexError[];
}

interface Context {
  readonly file: string;
  readonly lang: Lang;
  readonly errors: VortexError[];
}

/** Internal control flow: unwinds to the nearest recovery point. Never escapes this module. */
class ParseAbort extends Error {
  constructor() {
    super("parse aborted");
    this.name = "ParseAbort";
  }
}

const STATEMENT_START: ReadonlySet<TokenType> = new Set<TokenType>([
  "VAR",
  "CONST",
  "FUNCTION",
  "IF",
  "WHILE",
  "FOR",
  "RETURN",
  "BREAK",
  "CONTINUE",
  "IMPORT",
  "EXPORT",
]);

/** Previous tokens after which "expected an expression after 'X'" reads naturally. */
const EXPRESSION_INTRODUCERS: ReadonlySet<TokenType> = new Set<TokenType>([
  "EQUAL",
  "EQUAL_EQUAL",
  "BANG_EQUAL",
  "LESS",
  "LESS_EQUAL",
  "GREATER",
  "GREATER_EQUAL",
  "PLUS",
  "MINUS",
  "STAR",
  "SLASH",
  "PERCENT",
  "AND",
  "OR",
  "NOT",
  "COMMA",
  "COLON",
  "LEFT_PAREN",
  "LEFT_BRACKET",
  "RETURN",
  "IF",
  "WHILE",
  "IN",
]);

function join(first: Span, last: Span): Span {
  return { start: first.start, end: last.end, line: first.line, column: first.column };
}

/** Span to underline for a token: a NEWLINE is underlined as one character. */
function errorSpan(token: Token): Span {
  return token.type === "NEWLINE" ? { ...token.span, end: token.span.start + 1 } : token.span;
}

/** A name, a keyword or a number written where a quoted map key belongs (D-81). */
function isBareKey(token: Token): boolean {
  return (
    token.type === "IDENTIFIER" ||
    token.type === "NUMBER" ||
    Object.hasOwn(KEYWORD_TABLE, token.type)
  );
}

/** The text a bare key would have had between quotes. */
function bareKeyText(token: Token): string {
  return token.type === "IDENTIFIER" ? token.name : token.lexeme;
}

class Parser {
  private pos = 0;
  private blockDepth = 0;
  /** False while parsing a condition: there a `{` opens the block (docs/spec.md §3.2). */
  private mapAllowed = true;

  constructor(
    private readonly tokens: readonly Token[],
    private readonly eof: Token,
    private readonly ctx: Context,
  ) {}

  // ---- token cursor --------------------------------------------------------------------

  private peek(): Token {
    return this.tokens[this.pos] ?? this.eof;
  }

  private previous(): Token | undefined {
    return this.tokens[this.pos - 1];
  }

  private isAtEnd(): boolean {
    return this.peek().type === "EOF";
  }

  private check(type: TokenType): boolean {
    return this.peek().type === type;
  }

  private advance(): Token {
    const token = this.peek();
    if (token.type !== "EOF") {
      this.pos += 1;
    }
    return token;
  }

  private match(type: TokenType): boolean {
    if (this.check(type)) {
      this.advance();
      return true;
    }
    return false;
  }

  private skipNewlines(): void {
    while (this.check("NEWLINE")) {
      this.advance();
    }
  }

  private skipSeparators(): void {
    while (this.check("NEWLINE") || this.check("SEMICOLON")) {
      this.advance();
    }
  }

  // ---- diagnostics ---------------------------------------------------------------------

  private report(problem: ParseProblem, span: Span): void {
    // Enclosing constructs recover one after another and would repeat the same error at the same
    // place (e.g. several unclosed blocks at the end of the file): report it once.
    const repeated = this.ctx.errors.some(
      (error) =>
        error.code === problem.code && error.line === span.line && error.column === span.column,
    );
    if (repeated) {
      return;
    }
    const { message, hint } = describeParseProblem(problem, this.ctx.lang);
    this.ctx.errors.push(
      new VortexError({
        kind: "ParseError",
        code: problem.code,
        message,
        line: span.line,
        column: span.column,
        length: Math.max(1, span.end - span.start),
        file: this.ctx.file,
        ...(hint === undefined ? {} : { hint }),
      }),
    );
  }

  /** Reports the problem and returns the abort signal to `throw`. */
  private fail(problem: ParseProblem, span: Span): ParseAbort {
    this.report(problem, span);
    return new ParseAbort();
  }

  private expect(type: ExpectedTokenType): Token {
    const token = this.peek();
    if (token.type === type) {
      return this.advance();
    }
    throw this.fail({ code: "expected_token", expected: type, found: token }, errorSpan(token));
  }

  private identifier(context: NameContext): Identifier {
    const token = this.peek();
    if (token.type === "IDENTIFIER") {
      this.advance();
      return { kind: "Identifier", name: token.name, span: token.span };
    }
    if (isKeywordType(token.type)) {
      this.advance(); // consume it so recovery does not restart on this keyword
      throw this.fail({ code: "keyword_as_identifier", found: token }, token.span);
    }
    throw this.fail({ code: "expected_name", context, found: token }, errorSpan(token));
  }

  // ---- program and recovery ------------------------------------------------------------

  parseProgram(): Program {
    const first = this.tokens[0] ?? this.eof;
    const body = this.parseDeclarations(false);
    return { kind: "Program", body, span: join(first.span, this.eof.span) };
  }

  private parseDeclarations(inBlock: boolean): Stmt[] {
    const body: Stmt[] = [];
    for (;;) {
      this.skipSeparators();
      if (this.isAtEnd() || (inBlock && this.check("RIGHT_BRACE"))) {
        return body;
      }
      const start = this.pos;
      try {
        body.push(this.declaration());
      } catch (error) {
        if (!(error instanceof ParseAbort)) {
          throw error;
        }
        this.synchronize(start);
      }
    }
  }

  /**
   * Skips tokens until a plausible statement boundary: just after a `;` or NEWLINE, or just
   * before a `}` or statement keyword. Braces opened while skipping are skipped as a unit, so a
   * broken statement that owns a block does not leave a stray `}` behind (no cascading errors).
   * Always makes progress.
   */
  private synchronize(start: number): void {
    if (this.pos === start && !this.isAtEnd()) {
      this.advance();
    }
    let depth = 0;
    while (!this.isAtEnd()) {
      const previous = this.previous();
      if (
        depth === 0 &&
        previous !== undefined &&
        (previous.type === "SEMICOLON" || previous.type === "NEWLINE")
      ) {
        return;
      }
      const type = this.peek().type;
      if (type === "RIGHT_BRACE") {
        if (depth === 0) {
          return;
        }
        depth -= 1;
      } else if (type === "LEFT_BRACE") {
        depth += 1;
      } else if (depth === 0 && STATEMENT_START.has(type)) {
        return;
      }
      this.advance();
    }
  }

  private atTerminator(): boolean {
    return (
      this.check("SEMICOLON") ||
      this.check("NEWLINE") ||
      this.check("RIGHT_BRACE") ||
      this.isAtEnd()
    );
  }

  /** Simple statements end with `;`, NEWLINE, or an unconsumed `}` / end of file (spec §2.8). */
  private expectTerminator(): void {
    if (this.match("SEMICOLON") || this.match("NEWLINE")) {
      return;
    }
    if (this.atTerminator()) {
      return;
    }
    const found = this.peek();
    throw this.fail({ code: "expected_statement_end", found }, errorSpan(found));
  }

  // ---- declarations --------------------------------------------------------------------

  private declaration(): Stmt {
    switch (this.peek().type) {
      case "EXPORT":
        return this.exportDeclaration();
      case "VAR":
        return this.varDeclaration();
      case "CONST":
        return this.constDeclaration();
      case "FUNCTION":
        // `função (x) { ... }` at the start of a statement is an anonymous function used as an
        // expression (for example called at once); `função nome(...)` is a declaration.
        return this.tokens[this.pos + 1]?.type === "LEFT_PAREN"
          ? this.statement()
          : this.functionDeclaration();
      default:
        return this.statement();
    }
  }

  private exportDeclaration(): ExportDeclaration {
    const keyword = this.advance();
    if (this.blockDepth > 0) {
      throw this.fail({ code: "export_not_top_level" }, keyword.span);
    }
    const found = this.peek();
    let declaration: ExportableDeclaration;
    switch (found.type) {
      case "VAR":
        declaration = this.varDeclaration();
        break;
      case "CONST":
        declaration = this.constDeclaration();
        break;
      case "FUNCTION":
        declaration = this.functionDeclaration();
        break;
      default:
        throw this.fail({ code: "export_not_declaration", found }, errorSpan(found));
    }
    return { kind: "ExportDeclaration", declaration, span: join(keyword.span, declaration.span) };
  }

  private varDeclaration(): VarDeclaration {
    const keyword = this.advance();
    const name = this.identifier("variable");
    const initializer = this.match("EQUAL") ? this.expression() : undefined;
    this.expectTerminator();
    return {
      kind: "VarDeclaration",
      name,
      initializer,
      span: join(keyword.span, (initializer ?? name).span),
    };
  }

  private constDeclaration(): ConstDeclaration {
    const keyword = this.advance();
    const name = this.identifier("constant");
    if (!this.match("EQUAL")) {
      throw this.fail({ code: "const_requires_initializer", name: name.name }, name.span);
    }
    const initializer = this.expression();
    this.expectTerminator();
    return {
      kind: "ConstDeclaration",
      name,
      initializer,
      span: join(keyword.span, initializer.span),
    };
  }

  private functionDeclaration(): FunctionDeclaration {
    const keyword = this.advance();
    const name = this.identifier("function");
    this.expect("LEFT_PAREN");
    const params = this.parameters();
    this.expect("RIGHT_PAREN");
    const body = this.block();
    return { kind: "FunctionDeclaration", name, params, body, span: join(keyword.span, body.span) };
  }

  /** `função(params) { body }` used as a value (docs/spec.md, D-40). */
  private functionExpression(): FunctionExpression {
    const keyword = this.advance();
    this.expect("LEFT_PAREN");
    const params = this.parameters();
    this.expect("RIGHT_PAREN");
    const body = this.block();
    return { kind: "FunctionExpression", params, body, span: join(keyword.span, body.span) };
  }

  private parameters(): Param[] {
    const params: Param[] = [];
    let seenOptional = false;
    while (!this.check("RIGHT_PAREN") && !this.isAtEnd()) {
      const name = this.identifier("parameter");
      const defaultValue = this.match("EQUAL") ? this.expression() : undefined;
      if (defaultValue === undefined && seenOptional) {
        this.report({ code: "required_after_optional", name: name.name }, name.span);
      }
      seenOptional ||= defaultValue !== undefined;
      params.push({ name, defaultValue, span: join(name.span, (defaultValue ?? name).span) });
      if (!this.match("COMMA")) {
        break;
      }
    }
    return params;
  }

  // ---- statements ----------------------------------------------------------------------

  private statement(): Stmt {
    switch (this.peek().type) {
      case "LEFT_BRACE":
        return this.block();
      case "IF":
        return this.ifStatement();
      case "WHILE":
        return this.whileStatement();
      case "FOR":
        return this.forStatement();
      case "RETURN":
        return this.returnStatement();
      case "BREAK": {
        const keyword = this.advance();
        this.expectTerminator();
        return { kind: "Break", span: keyword.span };
      }
      case "CONTINUE": {
        const keyword = this.advance();
        this.expectTerminator();
        return { kind: "Continue", span: keyword.span };
      }
      case "IMPORT":
        return this.importStatement();
      case "ELSE": {
        const keyword = this.advance();
        throw this.fail({ code: "unexpected_else" }, keyword.span);
      }
      default: {
        const expression = this.expression();
        this.expectTerminator();
        return { kind: "ExpressionStatement", expression, span: expression.span };
      }
    }
  }

  private block(): BlockStatement {
    const open = this.peek();
    if (open.type !== "LEFT_BRACE") {
      throw this.fail({ code: "expected_block", found: open }, errorSpan(open));
    }
    this.advance();
    const savedMapAllowed = this.mapAllowed;
    this.mapAllowed = true;
    this.blockDepth += 1;
    try {
      const body = this.parseDeclarations(true);
      const close = this.expect("RIGHT_BRACE");
      return { kind: "Block", body, span: join(open.span, close.span) };
    } finally {
      this.blockDepth -= 1;
      this.mapAllowed = savedMapAllowed;
    }
  }

  private condition(): Expr {
    const saved = this.mapAllowed;
    this.mapAllowed = false;
    try {
      return this.expression();
    } finally {
      this.mapAllowed = saved;
    }
  }

  private ifStatement(): IfStatement {
    const keyword = this.advance();
    const condition = this.condition();
    const thenBranch = this.block();
    let elseBranch: BlockStatement | IfStatement | undefined;
    let index = this.pos;
    while (this.tokens[index]?.type === "NEWLINE") {
      index += 1;
    }
    if (this.tokens[index]?.type === "ELSE") {
      this.pos = index + 1;
      elseBranch = this.check("IF") ? this.ifStatement() : this.block();
    }
    return {
      kind: "If",
      condition,
      thenBranch,
      elseBranch,
      span: join(keyword.span, (elseBranch ?? thenBranch).span),
    };
  }

  private whileStatement(): Stmt {
    const keyword = this.advance();
    const condition = this.condition();
    const body = this.block();
    return { kind: "While", condition, body, span: join(keyword.span, body.span) };
  }

  private forStatement(): ForStatement {
    const keyword = this.advance();
    const variable = this.identifier("loop");
    this.expect("IN");
    const iterable = this.condition();
    const body = this.block();
    return { kind: "For", variable, iterable, body, span: join(keyword.span, body.span) };
  }

  private returnStatement(): Stmt {
    const keyword = this.advance();
    const value = this.atTerminator() ? undefined : this.expression();
    this.expectTerminator();
    return { kind: "Return", value, span: join(keyword.span, (value ?? keyword).span) };
  }

  private importStatement(): ImportStatement {
    const keyword = this.advance();
    const target = this.peek();
    if (target.type === "STRING") {
      this.advance();
      const specifier = this.specifier(target);
      let alias: Identifier | undefined;
      if (this.match("AS")) {
        alias = this.identifier("alias");
      }
      this.expectTerminator();
      const binding: NamespaceImport = { kind: "namespace", alias };
      return {
        kind: "Import",
        specifier,
        specifierSpan: target.span,
        binding,
        span: join(keyword.span, (alias ?? target).span),
      };
    }
    if (target.type === "LEFT_BRACE") {
      this.advance();
      const names: Identifier[] = [];
      this.skipNewlines();
      while (!this.check("RIGHT_BRACE") && !this.isAtEnd()) {
        names.push(this.identifier("import"));
        this.skipNewlines();
        if (!this.match("COMMA")) {
          break;
        }
        this.skipNewlines();
      }
      this.expect("RIGHT_BRACE");
      this.expect("FROM");
      const source = this.peek();
      if (source.type !== "STRING") {
        throw this.fail({ code: "import_target", found: source }, errorSpan(source));
      }
      this.advance();
      const specifier = this.specifier(source);
      this.expectTerminator();
      const binding: NamedImport = { kind: "named", names };
      return {
        kind: "Import",
        specifier,
        specifierSpan: source.span,
        binding,
        span: join(keyword.span, source.span),
      };
    }
    throw this.fail({ code: "import_target", found: target }, errorSpan(target));
  }

  /** The text of an import path; interpolation is not allowed there. */
  private specifier(token: StringToken): string {
    let text = "";
    for (const part of token.parts) {
      if (part.kind === "expr") {
        throw this.fail({ code: "import_interpolated" }, token.span);
      }
      text += part.value;
    }
    return text;
  }

  // ---- expressions ---------------------------------------------------------------------

  private expression(): Expr {
    return this.assignment();
  }

  private allowingMaps<T>(parse: () => T): T {
    const saved = this.mapAllowed;
    this.mapAllowed = true;
    try {
      return parse();
    } finally {
      this.mapAllowed = saved;
    }
  }

  /** Right-associative. The target is parsed as an ordinary expression and validated afterwards. */
  private assignment(): Expr {
    const left = this.binary(Precedence.Or);
    if (!this.match("EQUAL")) {
      return left;
    }
    const value = this.assignment();
    if (left.kind === "Identifier" || left.kind === "Index" || left.kind === "Member") {
      const assign: AssignExpression = {
        kind: "Assign",
        target: left,
        value,
        span: join(left.span, value.span),
      };
      return assign;
    }
    throw this.fail({ code: "invalid_assignment_target" }, left.span);
  }

  /** Precedence climbing for the left-associative binary and logical operators. */
  private binary(minPrecedence: number): Expr {
    let left = this.unary();
    for (;;) {
      const rule = INFIX_RULES.get(this.peek().type);
      if (rule === undefined || rule.precedence < minPrecedence) {
        return left;
      }
      this.advance();
      const right = this.binary(rule.precedence + 1);
      const span = join(left.span, right.span);
      left = rule.logical
        ? { kind: "Logical", operator: rule.operator, left, right, span }
        : { kind: "Binary", operator: rule.operator, left, right, span };
    }
  }

  private unary(): Expr {
    const token = this.peek();
    if (token.type === "MINUS" || token.type === "NOT") {
      this.advance();
      const operand = this.unary();
      return {
        kind: "Unary",
        operator: token.type === "MINUS" ? "-" : "not",
        operand,
        span: join(token.span, operand.span),
      };
    }
    return this.postfix();
  }

  private postfix(): Expr {
    let expression = this.primary();
    for (;;) {
      const token = this.peek();
      if (token.type === "LEFT_PAREN") {
        this.advance();
        const args = this.allowingMaps(() => this.callArguments());
        const close = this.expect("RIGHT_PAREN");
        expression = {
          kind: "Call",
          callee: expression,
          args,
          argsSpan: join(token.span, close.span),
          span: join(expression.span, close.span),
        };
      } else if (token.type === "LEFT_BRACKET") {
        this.advance();
        const index = this.allowingMaps(() => this.expression());
        const close = this.expect("RIGHT_BRACKET");
        expression = {
          kind: "Index",
          object: expression,
          index,
          span: join(expression.span, close.span),
        };
      } else if (token.type === "DOT") {
        this.advance();
        const property = this.identifier("property");
        expression = {
          kind: "Member",
          object: expression,
          property,
          span: join(expression.span, property.span),
        };
      } else {
        return expression;
      }
    }
  }

  private callArguments(): Expr[] {
    const args: Expr[] = [];
    if (this.check("RIGHT_PAREN")) {
      return args;
    }
    do {
      args.push(this.expression());
    } while (this.match("COMMA") && !this.check("RIGHT_PAREN"));
    return args;
  }

  private primary(): Expr {
    const token = this.peek();
    switch (token.type) {
      case "NUMBER":
        this.advance();
        return { kind: "NumberLiteral", value: token.value, span: token.span };
      case "STRING":
        return this.stringLiteral(token);
      case "TRUE":
        this.advance();
        return { kind: "BooleanLiteral", value: true, span: token.span };
      case "FALSE":
        this.advance();
        return { kind: "BooleanLiteral", value: false, span: token.span };
      case "NULL":
        this.advance();
        return { kind: "NullLiteral", span: token.span };
      case "IDENTIFIER":
        this.advance();
        return { kind: "Identifier", name: token.name, span: token.span };
      case "LEFT_PAREN": {
        this.advance();
        const inner = this.allowingMaps(() => this.expression());
        const close = this.expect("RIGHT_PAREN");
        return { ...inner, span: join(token.span, close.span) };
      }
      case "FUNCTION":
        return this.functionExpression();
      case "LEFT_BRACKET":
        return this.listLiteral();
      case "LEFT_BRACE":
        if (this.mapAllowed) {
          return this.mapLiteral();
        }
        break;
      default:
        break;
    }
    const previous = this.previous();
    const after =
      previous !== undefined && EXPRESSION_INTRODUCERS.has(previous.type)
        ? previous.lexeme
        : undefined;
    throw this.fail({ code: "expected_expression", after, found: token }, errorSpan(token));
  }

  private stringLiteral(token: StringToken): StringLiteral {
    this.advance();
    const parts: StringPart[] = token.parts.map((part): StringPart => {
      if (part.kind === "text") {
        return { kind: "text", value: part.value, span: part.span };
      }
      return this.interpolation(part);
    });
    return { kind: "StringLiteral", parts, span: token.span };
  }

  /** Parses the tokens of one `{ ... }` with a nested parser that shares the error list. */
  private interpolation(part: ExpressionPart): StringInterpolationPart {
    const eof = part.tokens.at(-1);
    if (eof === undefined || part.tokens.length === 1) {
      throw this.fail({ code: "empty_interpolation" }, part.span);
    }
    const inner = new Parser(part.tokens, eof, this.ctx);
    const expression = inner.interpolationBody();
    return { kind: "interpolation", expression, span: part.span };
  }

  private interpolationBody(): Expr {
    const expression = this.expression();
    if (!this.isAtEnd()) {
      const found = this.peek();
      throw this.fail({ code: "unexpected_in_interpolation", found }, errorSpan(found));
    }
    return expression;
  }

  private listLiteral(): ListLiteral {
    const open = this.advance();
    const elements = this.allowingMaps(() => {
      const items: Expr[] = [];
      if (this.check("RIGHT_BRACKET")) {
        return items;
      }
      do {
        items.push(this.expression());
      } while (this.match("COMMA") && !this.check("RIGHT_BRACKET"));
      return items;
    });
    const close = this.expect("RIGHT_BRACKET");
    return { kind: "ListLiteral", elements, span: join(open.span, close.span) };
  }

  private mapLiteral(): MapLiteral {
    const open = this.advance();
    const entries: MapEntry[] = [];
    this.allowingMaps(() => {
      this.skipNewlines();
      while (!this.check("RIGHT_BRACE") && !this.isAtEnd()) {
        const keyToken = this.peek();
        let key: StringLiteral;
        if (keyToken.type === "STRING") {
          key = this.stringLiteral(keyToken);
        } else if (this.tokens[this.pos + 1]?.type === "COLON" && isBareKey(keyToken)) {
          // `{ nome: 1 }`: a bare name before ':' is almost certainly a forgotten pair of quotes
          // (D-81). Report it once and read the entry as `"nome": 1`, so the rest of the map is
          // still checked and no second, bogus error follows.
          this.report({ code: "invalid_map_key", found: keyToken }, errorSpan(keyToken));
          this.advance();
          key = {
            kind: "StringLiteral",
            parts: [{ kind: "text", value: bareKeyText(keyToken), span: keyToken.span }],
            span: keyToken.span,
          };
        } else {
          throw this.fail({ code: "invalid_map_key", found: keyToken }, errorSpan(keyToken));
        }
        this.expect("COLON");
        const value = this.expression();
        entries.push({ key, value, span: join(key.span, value.span) });
        this.skipNewlines();
        if (!this.match("COMMA")) {
          break;
        }
        this.skipNewlines();
      }
    });
    const close = this.expect("RIGHT_BRACE");
    return { kind: "MapLiteral", entries, span: join(open.span, close.span) };
  }
}

/** Makes sure the token array is non-empty and ends with EOF, as the contract requires. */
function withEof(tokens: readonly Token[]): { tokens: readonly Token[]; eof: Token } {
  const last = tokens.at(-1);
  if (last?.type === "EOF") {
    return { tokens, eof: last };
  }
  const at = last?.span.end ?? 0;
  const line = last?.span.line ?? 1;
  const column = last === undefined ? 1 : last.span.column + (last.span.end - last.span.start);
  const eof: Token = { type: "EOF", lexeme: "", span: { start: at, end: at, line, column } };
  return { tokens: [...tokens, eof], eof };
}

/** Parses an already tokenized program. Never throws; problems are returned in `errors`. */
export function parseTokens(tokens: readonly Token[], options: ParseOptions = {}): ParseResult {
  const ctx: Context = {
    file: options.file ?? "<input>",
    lang: options.lang ?? DEFAULT_LANG,
    errors: [],
  };
  const normalized = withEof(tokens);
  const program = new Parser(normalized.tokens, normalized.eof, ctx).parseProgram();
  return { program, errors: ctx.errors };
}

/**
 * Tokenizes and parses `source`. Never throws.
 *
 * If the lexer reports errors, only those are returned and `program` is empty: parsing a token
 * stream with holes would produce misleading follow-up errors (docs/spec.md D-19).
 */
export function parse(source: string, options: ParseOptions = {}): ParseResult {
  const lexed = tokenize(source, options);
  if (lexed.errors.length > 0) {
    const span: Span = { start: 0, end: source.length, line: 1, column: 1 };
    return { program: { kind: "Program", body: [], span }, errors: lexed.errors };
  }
  return parseTokens(lexed.tokens, options);
}
