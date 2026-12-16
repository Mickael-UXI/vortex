import {
  checkModules,
  formatErrors,
  run,
  type Lang,
  type ModuleResolver,
  type VortexError,
} from "@vortex-lang/core";
import { parseArgs } from "./args.js";
import { createFileResolver } from "./fs-resolver.js";
import type { CliHost } from "./host.js";
import {
  checkedOkText,
  fileNotFoundText,
  helpText,
  hostFailureText,
  problemText,
  versionText,
} from "./messages.js";
import { joinPath, locateEntry } from "./paths.js";
import { runRepl } from "./repl.js";

/**
 * Command dispatcher (docs/spec.md §9.3, D-57 and D-58)
 * -----------------------------------------------------
 * Responsibility: `runCli(argv, host)` is the whole program minus the process: it parses the
 *   arguments, runs the command through the PUBLIC API of the core and resolves with the exit
 *   code. The real entry point (`bin.ts`) only wires it to Node.
 * Exit codes: 0 success (`run` finished, `check` found nothing, the REPL ended); 1 the Vortex
 *   program has errors (lexical, syntax, semantic or runtime; `check` found any); 2 incorrect
 *   use of the CLI, an unreadable file or a failure of the host. With several files, `check`
 *   exits with the highest code.
 * Errors: never rejects. Diagnostics go to stderr, results to stdout; Vortex errors are drawn
 *   by `formatErrors` (excerpt and caret), never as a TypeScript stack trace.
 * Invariants: the entry file is read once and every `importar "./x"` goes through the injected
 *   host (`readFile`); nothing here calls `process`, `console` or the file system.
 */

/** The program finished, or `check` found nothing. */
export const EXIT_OK = 0;
/** The Vortex program has errors. */
export const EXIT_PROGRAM_ERROR = 1;
/** Incorrect use of the CLI, an unreadable file, or a failure of the host. */
export const EXIT_USAGE = 2;

interface Entry {
  readonly entry: string;
  readonly source: string;
  readonly resolver: ModuleResolver;
}

async function load(host: CliHost, file: string): Promise<Entry | undefined> {
  const located = locateEntry(host.cwd, file);
  if (located === undefined) {
    return undefined;
  }
  const source = await host.readFile(joinPath(located.root, located.entry));
  if (source === null) {
    return undefined;
  }
  const resolver = createFileResolver((path) => host.readFile(joinPath(located.root, path)));
  return { entry: located.entry, source, resolver };
}

function report(
  host: CliHost,
  lang: Lang,
  errors: readonly VortexError[],
  sources: ReadonlyMap<string, string>,
): void {
  host.stderr.write(`${formatErrors(errors, sources, { lang })}\n`);
}

async function runFile(host: CliHost, lang: Lang, file: string): Promise<number> {
  const loaded = await load(host, file);
  if (loaded === undefined) {
    host.stderr.write(`${fileNotFoundText(lang, file)}\n`);
    return EXIT_USAGE;
  }
  const result = await run(loaded.source, {
    file: loaded.entry,
    lang,
    output: {
      write(text: string): void {
        host.stdout.write(text);
      },
    },
    resolver: loaded.resolver,
    random: () => host.random(),
    clock: () => host.now(),
  });
  if (result.ok) {
    return EXIT_OK;
  }
  report(host, lang, result.errors, result.sources);
  return EXIT_PROGRAM_ERROR;
}

async function checkFile(host: CliHost, lang: Lang, file: string): Promise<number> {
  const loaded = await load(host, file);
  if (loaded === undefined) {
    host.stderr.write(`${fileNotFoundText(lang, file)}\n`);
    return EXIT_USAGE;
  }
  const result = await checkModules(loaded.source, {
    file: loaded.entry,
    lang,
    resolver: loaded.resolver,
  });
  if (result.ok) {
    host.stdout.write(`${checkedOkText(lang, loaded.entry)}\n`);
    return EXIT_OK;
  }
  report(host, lang, result.errors, result.sources);
  return EXIT_PROGRAM_ERROR;
}

async function checkFiles(host: CliHost, lang: Lang, files: readonly string[]): Promise<number> {
  let code = EXIT_OK;
  for (const file of files) {
    code = Math.max(code, await checkFile(host, lang, file));
  }
  return code;
}

/** Runs the CLI. Resolves with the exit code; never rejects. */
export async function runCli(argv: readonly string[], host: CliHost): Promise<number> {
  const args = parseArgs(argv);
  try {
    switch (args.kind) {
      case "help":
        host.stdout.write(`${helpText(args.lang)}\n`);
        return EXIT_OK;
      case "version":
        host.stdout.write(`${versionText()}\n`);
        return EXIT_OK;
      case "error":
        host.stderr.write(`${problemText(args.lang, args.problem)}\n`);
        return EXIT_USAGE;
      case "run":
        return await runFile(host, args.lang, args.file);
      case "check":
        return await checkFiles(host, args.lang, args.files);
      case "repl":
        return await runRepl(host, args.lang);
    }
  } catch (error) {
    host.stderr.write(`${hostFailureText(args.lang, error)}\n`);
    return EXIT_USAGE;
  }
}
