import type { Lang } from "../lang.js";
import type { Span } from "../lexer/tokens.js";
import { VortexError, type CallFrame, type ErrorKind } from "./vortex-error.js";
import type { Description } from "./lex-messages.js";

/** Everything needed to turn a {@link Span} into a located {@link VortexError}. */
export interface ErrorSite {
  readonly file: string;
  /** The program text; used to keep underlines inside a single line. */
  readonly source: string;
  readonly lang: Lang;
}

/** Offset of the first line break at or after `start`, or the end of `source`. */
export function lineEndOffset(source: string, start: number): number {
  for (let index = start; index < source.length; index++) {
    const char = source.charCodeAt(index);
    if (char === 10 || char === 13) {
      return index;
    }
  }
  return source.length;
}

/**
 * Builds a located error. The underline never leaves the first line of `span` (a multi-line
 * node such as a block is underlined only up to the end of its first line) and always has
 * length >= 1, which is the `VortexError` invariant.
 */
export function createError(
  site: ErrorSite,
  kind: ErrorKind,
  code: string,
  description: Description,
  span: Span,
  callStack?: readonly CallFrame[],
): VortexError {
  const end = Math.min(span.end, lineEndOffset(site.source, span.start));
  const length = Math.max(1, end - span.start);
  return new VortexError({
    kind,
    code,
    message: description.message,
    line: span.line,
    column: span.column,
    length,
    file: site.file,
    ...(description.hint === undefined ? {} : { hint: description.hint }),
    ...(callStack === undefined ? {} : { callStack }),
  });
}
