import { VERSION, type Lang } from "@vortex-lang/core";
import type { ArgProblem } from "./args.js";

/**
 * Texts of the CLI itself (docs/spec.md §9.3). Messages of the language (errors, hints) come
 * from the core already localised; these are the ones the CLI adds, in pt-PT (addressing the
 * person as "tu", D-38) or English.
 */

function pick(lang: Lang, pt: string, en: string): string {
  return lang === "pt" ? pt : en;
}

/** `--version` output. */
export function versionText(): string {
  return `vortex ${VERSION}`;
}

/** `--help` output. */
export function helpText(lang: Lang): string {
  return pick(
    lang,
    [
      `Vortex ${VERSION}: linguagem de programação simples com sintaxe em português.`,
      "",
      "Uso:",
      "  vortex run <ficheiro.vx>        Executa um programa.",
      "  vortex check <ficheiro.vx>...   Verifica sem executar (sintaxe, nomes e importações).",
      "  vortex repl                     Abre uma sessão interativa.",
      "",
      "Opções:",
      "  --lang <pt|en>   Língua das mensagens (por omissão: pt).",
      "  -h, --help       Mostra esta ajuda.",
      "  -v, --version    Mostra a versão.",
      "",
      "Códigos de saída: 0 sucesso; 1 erro no programa; 2 uso incorreto ou ficheiro ilegível.",
    ].join("\n"),
    [
      `Vortex ${VERSION}: a simple programming language with Portuguese syntax.`,
      "",
      "Usage:",
      "  vortex run <file.vx>        Runs a program.",
      "  vortex check <file.vx>...   Checks without running (syntax, names and imports).",
      "  vortex repl                 Opens an interactive session.",
      "",
      "Options:",
      "  --lang <pt|en>   Language of the messages (default: pt).",
      "  -h, --help       Shows this help.",
      "  -v, --version    Shows the version.",
      "",
      "Exit codes: 0 success; 1 error in the program; 2 incorrect usage or unreadable file.",
    ].join("\n"),
  );
}

function problemSentence(lang: Lang, problem: ArgProblem): string {
  switch (problem.code) {
    case "no_command":
      return pick(lang, "Falta o comando.", "The command is missing.");
    case "unknown_command":
      return pick(
        lang,
        `Comando desconhecido: '${problem.command}'.`,
        `Unknown command: '${problem.command}'.`,
      );
    case "unknown_option":
      return pick(
        lang,
        `Opção desconhecida: '${problem.option}'.`,
        `Unknown option: '${problem.option}'.`,
      );
    case "missing_option_value":
      return pick(
        lang,
        `A opção '${problem.option}' precisa de um valor ('pt' ou 'en').`,
        `The option '${problem.option}' needs a value ('pt' or 'en').`,
      );
    case "invalid_lang":
      return pick(
        lang,
        `Língua inválida: '${problem.value}'. Usa 'pt' ou 'en'.`,
        `Invalid language: '${problem.value}'. Use 'pt' or 'en'.`,
      );
    case "missing_file":
      return pick(
        lang,
        `O comando '${problem.command}' precisa de um ficheiro.`,
        `The command '${problem.command}' needs a file.`,
      );
    case "too_many_files":
      return pick(
        lang,
        `O comando '${problem.command}' aceita um só ficheiro.`,
        `The command '${problem.command}' accepts a single file.`,
      );
    case "unexpected_argument":
      return pick(
        lang,
        `O comando '${problem.command}' não aceita o argumento '${problem.argument}'.`,
        `The command '${problem.command}' does not accept the argument '${problem.argument}'.`,
      );
  }
}

/** A usage error: what is wrong, then where to look. */
export function problemText(lang: Lang, problem: ArgProblem): string {
  const hint = pick(
    lang,
    "Usa 'vortex --help' para ver o uso.",
    "Use 'vortex --help' to see the usage.",
  );
  return `${problemSentence(lang, problem)}\n${hint}`;
}

/** The entry file (or a file given to `check`) does not exist or is not a file. */
export function fileNotFoundText(lang: Lang, file: string): string {
  return pick(lang, `Não encontrei o ficheiro '${file}'.`, `Could not find the file '${file}'.`);
}

/** The host failed (permissions, I/O): not a problem of the Vortex program. */
export function hostFailureText(lang: Lang, error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return pick(lang, `Erro do sistema: ${detail}`, `System error: ${detail}`);
}

/** `check` found nothing wrong in `file`. */
export function checkedOkText(lang: Lang, file: string): string {
  return pick(lang, `${file}: sem erros.`, `${file}: no errors.`);
}

/** First line of an interactive REPL. */
export function replBannerText(lang: Lang): string {
  return pick(
    lang,
    `Vortex ${VERSION}. Escreve .ajuda para ver os comandos e .sair para sair.`,
    `Vortex ${VERSION}. Type .help to see the commands and .exit to leave.`,
  );
}

/** `.ajuda` / `.help` inside the REPL. */
export function replHelpText(lang: Lang): string {
  return pick(
    lang,
    [
      "Comandos do REPL:",
      "  .ajuda   Mostra esta ajuda.",
      "  .limpar  Esquece tudo o que foi escrito nesta sessão.",
      "  .sair    Termina a sessão (também Ctrl+D).",
      "Uma instrução incompleta (por exemplo, um bloco por fechar) continua na linha seguinte;",
      "uma linha vazia envia-a como está.",
    ].join("\n"),
    [
      "REPL commands:",
      "  .help    Shows this help.",
      "  .clear   Forgets everything typed in this session.",
      "  .exit    Ends the session (also Ctrl+D).",
      "An incomplete statement (for example, an unclosed block) continues on the next line;",
      "an empty line sends it as it is.",
    ].join("\n"),
  );
}

/** A `.something` that is not a REPL command. */
export function replUnknownCommandText(lang: Lang, command: string): string {
  return pick(
    lang,
    `Comando desconhecido: '${command}'. Escreve .ajuda.`,
    `Unknown command: '${command}'. Type .help.`,
  );
}

/** `.limpar` / `.clear` done. */
export function replClearedText(lang: Lang): string {
  return pick(lang, "Sessão limpa.", "Session cleared.");
}
