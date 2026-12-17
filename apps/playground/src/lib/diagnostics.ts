import { formatError, type Lang, type VortexError } from "@vortex-lang/core";

/**
 * One diagnostic of a run, ready to show (docs/spec.md D-66).
 *
 * `formatError` already draws the header, the excerpt with the cursor, the message, the hint and
 * the call stack in the language of the run, so the card shows its text as it is and only adds a
 * clickable location on top.
 */
export interface Diagnostic {
  readonly key: string;
  readonly error: VortexError;
  readonly code: string;
  readonly location: string;
  readonly text: string;
}

export function toDiagnostics(
  errors: readonly VortexError[],
  sources: ReadonlyMap<string, string>,
  lang: Lang,
): Diagnostic[] {
  return errors.map((error, index) => ({
    key: `${index.toString()}:${error.file}:${error.line.toString()}:${error.column.toString()}:${error.code}`,
    error,
    code: error.code,
    location: `${error.file}:${error.line.toString()}:${error.column.toString()}`,
    text: formatError(error, sources, { lang }),
  }));
}
