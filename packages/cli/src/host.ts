/**
 * What the CLI needs from its environment (docs/spec.md §9.3, D-57).
 *
 * Responsibility: describe, as one small interface, every capability the commands use, so that
 *   the commands themselves never touch `process`, the file system or the terminal. The Node
 *   implementation is `node.ts`; the tests use an in-memory one.
 * Invariants: paths are POSIX-like (`/` separators, a Windows drive keeps its `C:` prefix);
 *   `readFile` resolves with `null` for a file that does not exist (or is a directory) and rejects
 *   for everything else (permissions, I/O); `readLine` resolves with `null` at the end of input.
 */

/** Somewhere text can be written. */
export interface TextSink {
  write(text: string): void;
}

/** The environment of one CLI invocation. */
export interface CliHost {
  /** Program output (`mostrar`, messages that are results). */
  readonly stdout: TextSink;
  /** Diagnostics and usage errors. */
  readonly stderr: TextSink;
  /** Current directory, POSIX-like and absolute. */
  readonly cwd: string;
  /** `true` when a person is typing at a terminal (prompts and the banner are shown). */
  readonly interactive: boolean;
  /** Reads a UTF-8 file by absolute POSIX-like path; `null` when it does not exist. */
  readFile(path: string): Promise<string | null>;
  /** Shows `prompt` (when not empty) and resolves with the next input line, `null` at the end. */
  readLine(prompt: string): Promise<string | null>;
  /** Source of `aleatorio()`: numbers in `[0, 1)`. */
  random(): number;
  /** Source of `agora()`: milliseconds since the Unix epoch. */
  now(): number;
}
