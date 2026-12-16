import { DEFAULT_LANG, isLang, type Lang } from "@vortex-lang/core";

/**
 * Command line parser (docs/spec.md §9.3, D-57).
 *
 * Responsibility: turn `argv` (without the node and script names) into a command or a precise
 *   description of what is wrong. Pure and total: it never throws and never touches the host.
 * Grammar: `vortex [options] <command> [files]`, options may appear anywhere:
 *   `run <file>`, `check <file>...`, `repl`, `help`; `--lang pt|en` (also `--lang=en`),
 *   `-h`/`--help`, `-v`/`--version`. `--help` wins over everything else, then `--version`; only
 *   after that are problems with the arguments reported.
 * Invariants: `lang` is always set (the language of the messages, `pt` by default), even for an
 *   error, so the error itself can be shown in the language that was asked for.
 */

/** What is wrong with the arguments (rendered by `messages.ts`). */
export type ArgProblem =
  | { readonly code: "no_command" }
  | { readonly code: "unknown_command"; readonly command: string }
  | { readonly code: "unknown_option"; readonly option: string }
  | { readonly code: "missing_option_value"; readonly option: string }
  | { readonly code: "invalid_lang"; readonly value: string }
  | { readonly code: "missing_file"; readonly command: string }
  | { readonly code: "too_many_files"; readonly command: string }
  | { readonly code: "unexpected_argument"; readonly command: string; readonly argument: string };

/** The parsed command line. */
export type ParsedArgs =
  | { readonly kind: "help"; readonly lang: Lang }
  | { readonly kind: "version"; readonly lang: Lang }
  | { readonly kind: "run"; readonly lang: Lang; readonly file: string }
  | { readonly kind: "check"; readonly lang: Lang; readonly files: readonly string[] }
  | { readonly kind: "repl"; readonly lang: Lang }
  | { readonly kind: "error"; readonly lang: Lang; readonly problem: ArgProblem };

const LANG_PREFIX = "--lang=";

function parseCommand(positional: readonly string[], lang: Lang): ParsedArgs {
  const [command, ...rest] = positional;
  switch (command) {
    case undefined:
      return { kind: "error", lang, problem: { code: "no_command" } };
    case "help":
      return { kind: "help", lang };
    case "run": {
      const [file, extra] = rest;
      if (file === undefined) {
        return { kind: "error", lang, problem: { code: "missing_file", command } };
      }
      if (extra !== undefined) {
        return { kind: "error", lang, problem: { code: "too_many_files", command } };
      }
      return { kind: "run", lang, file };
    }
    case "check":
      return rest.length === 0
        ? { kind: "error", lang, problem: { code: "missing_file", command } }
        : { kind: "check", lang, files: rest };
    case "repl": {
      const [argument] = rest;
      return argument === undefined
        ? { kind: "repl", lang }
        : { kind: "error", lang, problem: { code: "unexpected_argument", command, argument } };
    }
    default:
      return { kind: "error", lang, problem: { code: "unknown_command", command } };
  }
}

/** Parses the command line. */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  let lang: Lang = DEFAULT_LANG;
  let help = false;
  let version = false;
  let problem: ArgProblem | undefined;
  const positional: string[] = [];
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index] ?? "";
    if (arg === "-h" || arg === "--help") {
      help = true;
    } else if (arg === "-v" || arg === "--version") {
      version = true;
    } else if (arg === "--lang" || arg.startsWith(LANG_PREFIX)) {
      const inline = arg.startsWith(LANG_PREFIX);
      const value = inline ? arg.slice(LANG_PREFIX.length) : argv[index + 1];
      if (!inline) {
        index++;
      }
      if (value === undefined) {
        problem ??= { code: "missing_option_value", option: "--lang" };
      } else if (isLang(value)) {
        lang = value;
      } else {
        problem ??= { code: "invalid_lang", value };
      }
    } else if (arg.startsWith("-") && arg !== "-") {
      problem ??= { code: "unknown_option", option: arg };
    } else {
      positional.push(arg);
    }
  }
  if (help) {
    return { kind: "help", lang };
  }
  if (version) {
    return { kind: "version", lang };
  }
  if (problem !== undefined) {
    return { kind: "error", lang, problem };
  }
  return parseCommand(positional, lang);
}
