/** Which compiler/runtime stage produced an error. */
export type ErrorKind = "LexError" | "ParseError" | "ResolveError" | "RuntimeError";

/** One entry of a runtime call stack: the function that was called and where it was called from. */
export interface CallFrame {
  /** Name of the called function. */
  readonly fn: string;
  /** 1-based line of the call. */
  readonly line: number;
  /** 1-based column of the call. */
  readonly column: number;
  /**
   * File that contains the call. Omitted when it is the file of the error itself
   * (`VortexError.file`), so a frame's file is always `frame.file ?? error.file` (D-47).
   */
  readonly file?: string;
}

/** Data needed to build a {@link VortexError}. */
export interface VortexErrorInit {
  readonly kind: ErrorKind;
  /** Stable machine-readable identifier (e.g. `unterminated_string`), independent of `lang`. */
  readonly code: string;
  /** Message already localised according to the active `lang`. */
  readonly message: string;
  /** 1-based line. */
  readonly line: number;
  /** 1-based column, counted in UTF-16 code units. */
  readonly column: number;
  /** Number of UTF-16 code units to underline (>= 1). */
  readonly length: number;
  readonly file: string;
  readonly hint?: string;
  /** Active user-function calls, innermost first. Omitted or empty means "no calls". */
  readonly callStack?: readonly CallFrame[];
}

/**
 * The only error type produced by the Vortex pipeline for problems in user programs.
 *
 * Invariants: `line >= 1`, `column >= 1`, `length >= 1`. The fields carry all the information
 * needed to render the error; `formatError` (errors/format.ts) does that, keeping this class a
 * plain data holder.
 */
export class VortexError extends Error {
  readonly kind: ErrorKind;
  readonly code: string;
  readonly line: number;
  readonly column: number;
  readonly length: number;
  readonly file: string;
  /** `declare` keeps the property truly absent (not `undefined`) when there is no hint. */
  declare readonly hint?: string;
  /**
   * `RuntimeError` only, and only when the error happened inside at least one user function:
   * the active calls, innermost first (docs/spec.md §8.1). Absent otherwise.
   */
  declare readonly callStack?: readonly CallFrame[];

  constructor(init: VortexErrorInit) {
    super(init.message);
    this.name = "VortexError";
    this.kind = init.kind;
    this.code = init.code;
    this.line = init.line;
    this.column = init.column;
    this.length = init.length;
    this.file = init.file;
    if (init.hint !== undefined) {
      this.hint = init.hint;
    }
    if (init.callStack !== undefined && init.callStack.length > 0) {
      this.callStack = Object.freeze([...init.callStack]);
    }
  }
}
