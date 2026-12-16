import {
  createBufferOutput,
  formatErrors,
  parse,
  run,
  type Lang,
  type ModuleResolver,
  type VortexError,
} from "@vortex-lang/core";
import type { CliHost } from "./host.js";
import { createFileResolver } from "./fs-resolver.js";
import {
  hostFailureText,
  replBannerText,
  replClearedText,
  replHelpText,
  replUnknownCommandText,
} from "./messages.js";
import { joinPath } from "./paths.js";

/**
 * REPL (docs/spec.md §9.3, D-59 to D-61)
 * ---------------------------------------
 * Responsibility: an interactive session over the PUBLIC API of the core, which has no notion of
 *   a session. The session keeps the inputs that were accepted and, for every new input, runs
 *   "all accepted inputs + the new one" as ONE program (a replay), showing only the output the
 *   new input added. State therefore persists between inputs without touching the core.
 * Input/output: `evaluate(chunk)` resolves with what the chunk printed and, when it failed, the
 *   errors and the sources they refer to. `runRepl` drives a whole session through a `CliHost`.
 * Errors: an input with errors is discarded as a whole (atomic: none of its effects stay) and the
 *   session goes on. Only a failure of the host (the resolver rejecting) rejects `evaluate`.
 * Dependencies: the public API of the core, `CliHost`.
 * Invariants:
 *   - the replay is deterministic: `aleatorio()` and `agora()` values are recorded in order and
 *     given back on every replay, so earlier inputs behave exactly as the first time;
 *   - output already shown is never shown again (the new part is the suffix after the output of
 *     the accepted inputs);
 *   - the program is named `<repl>` and line numbers count from the start of the session
 *     (accepted inputs, one after the other), so an error in a function defined earlier points to
 *     its real line.
 * Limits (known, documented): every input re-runs the earlier ones, so the cost of an input grows
 *   with the session and the step and output limits of the core apply to the whole replay.
 */

/** Name of the program in diagnostics. */
export const REPL_FILE = "<repl>";

/** Exit code of a REPL that ended normally (per-input errors do not change it). */
const EXIT_OK = 0;

const LINE_BREAK = /\r\n|\n|\r/;

/**
 * `true` when `chunk` is a valid beginning of a statement that needs more lines: every error is
 * at the very end of the text (a missing `}`, an operator waiting for its operand) or the text
 * ends inside a block comment. An error anywhere before the end is a real error, not a
 * continuation.
 */
export function isIncomplete(chunk: string, lang: Lang): boolean {
  const errors = parse(chunk, { file: REPL_FILE, lang }).errors;
  if (errors.length === 0) {
    return false;
  }
  const lines = chunk.trimEnd().split(LINE_BREAK);
  const lastLine = lines.length;
  const lastColumn = (lines.at(-1) ?? "").length;
  return errors.every(
    (error) =>
      error.code === "unterminated_block_comment" ||
      (error.kind === "ParseError" &&
        (error.line > lastLine || (error.line === lastLine && error.column > lastColumn))),
  );
}

/** What one evaluated input produced. */
export type ReplResult =
  | { readonly ok: true; readonly output: string }
  | {
      readonly ok: false;
      /** Output the input produced before failing (it was already visible to the person). */
      readonly output: string;
      readonly errors: readonly VortexError[];
      readonly sources: ReadonlyMap<string, string>;
    };

/** Everything a session needs from the host. */
export interface ReplSessionOptions {
  readonly lang: Lang;
  readonly resolver: ModuleResolver;
  readonly random: () => number;
  readonly now: () => number;
}

/** A REPL session. */
export interface ReplSession {
  /** Runs `chunk` after everything accepted so far; accepted only when it has no errors. */
  evaluate(chunk: string): Promise<ReplResult>;
  /** Forgets every accepted input. */
  reset(): void;
}

/** Hands out the recorded values first, then fresh ones (which it records). */
function replaySource(log: number[], fresh: () => number): () => number {
  let cursor = 0;
  return () => {
    let value = log[cursor];
    if (value === undefined) {
      value = fresh();
      log.push(value);
    }
    cursor++;
    return value;
  };
}

/** Creates an empty session. */
export function createReplSession(options: ReplSessionOptions): ReplSession {
  const accepted: string[] = [];
  const randomLog: number[] = [];
  const clockLog: number[] = [];
  let shown = "";
  return {
    async evaluate(chunk: string): Promise<ReplResult> {
      const prefix = accepted.length === 0 ? "" : `${accepted.join("\n")}\n`;
      const randomMark = randomLog.length;
      const clockMark = clockLog.length;
      const output = createBufferOutput();
      const result = await run(`${prefix}${chunk}`, {
        file: REPL_FILE,
        lang: options.lang,
        output,
        resolver: options.resolver,
        random: replaySource(randomLog, options.random),
        clock: replaySource(clockLog, options.now),
      });
      const text = output.text();
      const added = text.slice(shown.length);
      if (result.ok) {
        accepted.push(chunk);
        shown = text;
        return { ok: true, output: added };
      }
      randomLog.length = randomMark;
      clockLog.length = clockMark;
      return { ok: false, output: added, errors: result.errors, sources: result.sources };
    },
    reset(): void {
      accepted.length = 0;
      randomLog.length = 0;
      clockLog.length = 0;
      shown = "";
    },
  };
}

/** Runs an interactive (or piped) session until the end of input or `.sair`. Resolves with 0. */
export async function runRepl(host: CliHost, lang: Lang): Promise<number> {
  const session = createReplSession({
    lang,
    resolver: createFileResolver((path) => host.readFile(joinPath(host.cwd, path))),
    random: () => host.random(),
    now: () => host.now(),
  });

  const submit = async (chunk: string): Promise<void> => {
    try {
      const result = await session.evaluate(chunk);
      if (result.output !== "") {
        host.stdout.write(result.output);
      }
      if (!result.ok) {
        host.stderr.write(`${formatErrors(result.errors, result.sources, { lang })}\n`);
      }
    } catch (error) {
      host.stderr.write(`${hostFailureText(lang, error)}\n`);
    }
  };

  if (host.interactive) {
    host.stdout.write(`${replBannerText(lang)}\n`);
  }
  let pending = "";
  for (;;) {
    const continuing = pending !== "";
    const prompt = host.interactive ? (continuing ? "... " : ">>> ") : "";
    const line = await host.readLine(prompt);
    if (line === null) {
      if (host.interactive) {
        host.stdout.write("\n");
      }
      if (continuing) {
        await submit(pending);
      }
      return EXIT_OK;
    }
    if (!continuing && line.trim().startsWith(".")) {
      const command = line.trim();
      switch (command) {
        case ".sair":
        case ".exit":
          return EXIT_OK;
        case ".ajuda":
        case ".help":
          host.stdout.write(`${replHelpText(lang)}\n`);
          break;
        case ".limpar":
        case ".clear":
          session.reset();
          host.stdout.write(`${replClearedText(lang)}\n`);
          break;
        default:
          host.stderr.write(`${replUnknownCommandText(lang, command)}\n`);
      }
      continue;
    }
    if (continuing && line.trim() === "") {
      const chunk = pending;
      pending = "";
      await submit(chunk);
      continue;
    }
    const chunk = continuing ? `${pending}\n${line}` : line;
    if (chunk.trim() === "") {
      continue;
    }
    if (isIncomplete(chunk, lang)) {
      pending = chunk;
      continue;
    }
    pending = "";
    await submit(chunk);
  }
}
