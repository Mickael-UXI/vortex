/**
 * Terminal/UI rendering of a {@link VortexError} (docs/spec.md §8.2).
 *
 * Responsibility: turn an error plus the program text into a plain-text report with a header,
 * the offending source line, an underline and the message. Nothing else: no colours, no I/O.
 * Input/output: `(error, source, options)` in, a string without trailing newline out. `source` is
 *   the text of the program, or, when errors can come from several files (user modules, D-47), a
 *   map from file name to text: each error is then excerpted from the file named in `error.file`
 *   (a file missing from the map is rendered without an excerpt line).
 * Errors: none; both functions are total (a position that does not match `source` is clamped
 *   instead of throwing).
 * Dependencies: `lang.ts` and the `VortexError` type only; no host APIs.
 * Invariants: the output never contains a line break other than the ones separating the report
 *   lines; the underline has at least one caret; control characters of the program never reach
 *   the output (a terminal could interpret them); no TypeScript stack trace is ever included.
 *
 * Layout (the gutter `  3 | ` is followed by the source line, the underline has no `|`):
 *
 *     Erro de sintaxe em exemplo.vx:3:14
 *       3 | variável x = ;
 *                        ^
 *     Esperava uma expressão depois de '='.
 *     Dica: ...                                   (only when the error has a hint)
 *     Pilha de chamadas:                          (only for runtime errors inside functions)
 *       em fatorial (exemplo.vx:3:10)
 */

import { DEFAULT_LANG, type Lang } from "../lang.js";
import type { CallFrame, ErrorKind, VortexError } from "./vortex-error.js";

/** Options for {@link formatError} and {@link formatErrors}. */
export interface FormatOptions {
  /**
   * Language of the labels (header, hint prefix, call stack title). The error message itself was
   * localised when the error was created, so pass the same `lang` that was given to `run`/`check`.
   * Defaults to Portuguese.
   */
  readonly lang?: Lang;
}

/** The program text, or the text of every file that may appear in `VortexError.file` (D-47). */
export type SourceInput = string | ReadonlyMap<string, string>;

/** Longest source excerpt shown, in UTF-16 code units; longer lines are shown as a window. */
export const MAX_EXCERPT_WIDTH = 100;

/** How much of a long line is kept to the left of the error when windowing. */
const CONTEXT_BEFORE = 40;

/** Call stacks longer than `HEAD + TAIL + 1` frames are abbreviated. */
const STACK_HEAD = 8;
const STACK_TAIL = 3;

/** Stand-in for control characters, so columns stay aligned and terminals stay safe. */
const REPLACEMENT = "\uFFFD";

function pick(lang: Lang, pt: string, en: string): string {
  return lang === "pt" ? pt : en;
}

function kindLabel(kind: ErrorKind, lang: Lang): string {
  switch (kind) {
    case "LexError":
      return pick(lang, "Erro léxico", "Lexical error");
    case "ParseError":
      return pick(lang, "Erro de sintaxe", "Syntax error");
    case "ResolveError":
      return pick(lang, "Erro semântico", "Semantic error");
    case "RuntimeError":
      return pick(lang, "Erro de execução", "Runtime error");
  }
}

/** Same line breaks as the lexer (docs/spec.md §2.1): `\n`, `\r\n` and `\r`. */
function splitLines(source: string): string[] {
  return source.split(/\r\n|\n|\r/);
}

function isControl(code: number): boolean {
  return (code < 0x20 && code !== 0x09) || (code >= 0x7f && code <= 0x9f);
}

/** Replaces control characters (tab excepted) one for one, so the length never changes. */
function sanitize(text: string): string {
  let clean = "";
  for (let index = 0; index < text.length; index++) {
    clean += isControl(text.charCodeAt(index)) ? REPLACEMENT : (text[index] ?? "");
  }
  return clean;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Spaces that line the underline up with the source, keeping tabs as tabs. */
function alignment(text: string): string {
  let padding = "";
  for (const char of text) {
    padding += char === "\t" ? "\t" : " ".repeat(char.length);
  }
  return padding;
}

/** The excerpt line and its underline line, both already including the gutter. */
function excerpt(lines: readonly string[], error: VortexError): [string, string] {
  const text = lines[error.line - 1] ?? "";
  // 0-based offset of the error, clamped so a position from another source cannot break us.
  const caret = Math.min(Math.max(error.column - 1, 0), text.length);

  let start = 0;
  let end = text.length;
  if (text.length > MAX_EXCERPT_WIDTH) {
    end = Math.min(text.length, Math.max(0, caret - CONTEXT_BEFORE) + MAX_EXCERPT_WIDTH);
    start = Math.max(0, end - MAX_EXCERPT_WIDTH);
    // Never cut a surrogate pair in half.
    if (start > 0 && isLowSurrogate(text.charCodeAt(start))) {
      start += 1;
    }
    if (end < text.length && isHighSurrogate(text.charCodeAt(end - 1))) {
      end -= 1;
    }
  }

  const leading = start > 0 ? "…" : "";
  const trailing = end < text.length ? "…" : "";
  const gutter = `  ${error.line} | `;
  const shown = `${gutter}${leading}${sanitize(text.slice(start, end))}${trailing}`.trimEnd();

  const underline = Math.max(1, Math.min(error.length, end - caret));
  const padding = " ".repeat(gutter.length + leading.length) + alignment(text.slice(start, caret));
  return [shown, `${padding}${"^".repeat(underline)}`];
}

function frameLine(frame: CallFrame, errorFile: string, lang: Lang): string {
  const file = frame.file ?? errorFile;
  return `  ${pick(lang, "em", "at")} ${frame.fn} (${file}:${frame.line}:${frame.column})`;
}

/** Call stack lines, abbreviated in the middle when the stack is very deep (e.g. 500 frames). */
function stackLines(error: VortexError, lang: Lang): string[] {
  const frames = error.callStack;
  if (frames === undefined || frames.length === 0) {
    return [];
  }
  const lines = [pick(lang, "Pilha de chamadas:", "Call stack:")];
  const render = (items: readonly CallFrame[]): string[] =>
    items.map((frame) => frameLine(frame, error.file, lang));
  if (frames.length <= STACK_HEAD + STACK_TAIL + 1) {
    return [...lines, ...render(frames)];
  }
  const omitted = frames.length - STACK_HEAD - STACK_TAIL;
  return [
    ...lines,
    ...render(frames.slice(0, STACK_HEAD)),
    pick(lang, `  ... (${omitted} chamadas omitidas)`, `  ... (${omitted} calls omitted)`),
    ...render(frames.slice(frames.length - STACK_TAIL)),
  ];
}

function render(error: VortexError, lines: readonly string[], lang: Lang): string {
  const [shown, underline] = excerpt(lines, error);
  const where = pick(lang, "em", "in");
  const report = [
    `${kindLabel(error.kind, lang)} ${where} ${error.file}:${error.line}:${error.column}`,
    shown,
    underline,
    error.message,
  ];
  if (error.hint !== undefined) {
    report.push(`${pick(lang, "Dica", "Hint")}: ${error.hint}`);
  }
  report.push(...stackLines(error, lang));
  return report.join("\n");
}

/** The lines of the file `error` happened in; memoised per file when several errors are rendered. */
function linesFor(
  source: SourceInput,
  file: string,
  cache: Map<string, readonly string[]>,
): readonly string[] {
  const text = typeof source === "string" ? source : (source.get(file) ?? "");
  const key = typeof source === "string" ? "" : file;
  let lines = cache.get(key);
  if (lines === undefined) {
    lines = splitLines(text);
    cache.set(key, lines);
  }
  return lines;
}

/** Renders one error with its source excerpt (see the module comment for the layout). */
export function formatError(
  error: VortexError,
  source: SourceInput,
  options: FormatOptions = {},
): string {
  const lines = linesFor(source, error.file, new Map());
  return render(error, lines, options.lang ?? DEFAULT_LANG);
}

/** Renders several errors, separated by a blank line; splits each file only once. */
export function formatErrors(
  errors: readonly VortexError[],
  source: SourceInput,
  options: FormatOptions = {},
): string {
  const cache = new Map<string, readonly string[]>();
  const lang = options.lang ?? DEFAULT_LANG;
  return errors
    .map((error) => render(error, linesFor(source, error.file, cache), lang))
    .join("\n\n");
}
