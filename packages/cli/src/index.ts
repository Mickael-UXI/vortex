/**
 * `@vortex-lang/cli`: the `vortex` command (Phase 9).
 *
 * The command itself is `bin.ts`; this entry point exposes the pieces that are independent of
 * Node so they can be tested and reused: `runCli` over an injected {@link CliHost}.
 */
export { runCli, EXIT_OK, EXIT_PROGRAM_ERROR, EXIT_USAGE } from "./cli.js";
export { parseArgs } from "./args.js";
export type { ArgProblem, ParsedArgs } from "./args.js";
export type { CliHost, TextSink } from "./host.js";
export { createFileResolver } from "./fs-resolver.js";
export type { ReadModule } from "./fs-resolver.js";
export { joinPath, locateEntry, toPosix } from "./paths.js";
export type { EntryLocation } from "./paths.js";
export { createReplSession, isIncomplete, runRepl, REPL_FILE } from "./repl.js";
export type { ReplResult, ReplSession, ReplSessionOptions } from "./repl.js";
