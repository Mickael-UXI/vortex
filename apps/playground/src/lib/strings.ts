import type { Lang } from "@vortex-lang/core";
import type { RunPhase } from "./run-state.js";
import type { NameCheck } from "./project.js";
import type { ThemePreference } from "./theme.js";
import type { DecodeResult } from "./share.js";

/** Interface texts, in European Portuguese, addressing the user as "tu" (docs/spec.md D-68). */
export const UI = {
  appName: "Vortex",
  appTagline: "Playground",
  skipToEditor: "Saltar para o editor",
  run: "Executar",
  runWithShortcut: "Executar (Ctrl+Enter)",
  cancel: "Cancelar",
  cancelTitle: "Parar a execução",
  examples: "Exemplos",
  examplesPlaceholder: "Exemplos…",
  language: "Língua dos diagnósticos",
  languageOption: { pt: "Português", en: "English" } satisfies Record<Lang, string>,
  share: "Partilhar",
  shareTitle: "Copiar uma ligação que reabre este programa",
  files: "Ficheiros do programa",
  addFile: "Novo ficheiro",
  newFileName: "Nome do ficheiro",
  newFileConfirm: "Criar",
  newFileCancel: "Cancelar",
  closeFile: (name: string): string => `Fechar ${name}`,
  editor: "Editor",
  editorLabel: "Código Vortex",
  editorHint: "Esc e depois Tab sai do editor.",
  cursor: (line: number, column: number): string =>
    `Linha ${line.toString()}, coluna ${column.toString()}`,
  panels: "Painéis",
  console: "Consola",
  errors: "Erros",
  tokens: "Tokens",
  ast: "AST",
  consoleLabel: "Saída do programa",
  consoleEmpty:
    "Ainda não executaste nada. Carrega em Executar (Ctrl+Enter) para veres a saída aqui.",
  consoleNoOutput: "O programa terminou sem escrever nada.",
  consoleRunning: "A executar…",
  truncated: "A saída foi cortada: o playground mostra no máximo 200 000 caracteres.",
  errorsEmpty: "Sem erros. Se executares um programa com erros, vês aqui o que correu mal.",
  errorsIdle: "Executa o programa para veres aqui os erros.",
  errorsCount: (count: number): string => (count === 1 ? "1 erro" : `${count.toString()} erros`),
  goToError: (location: string): string => `Ir para ${location}`,
  tokensEmpty: "Sem tokens: o ficheiro está vazio.",
  tokensTruncated: (shown: number, total: number): string =>
    `A mostrar os primeiros ${shown.toString()} de ${total.toString()} tokens.`,
  tokenColumns: { index: "N.º", type: "Tipo", lexeme: "Texto", position: "Posição" },
  tokensCaption: "Tokens do ficheiro ativo",
  astEmpty: "Sem árvore: o ficheiro está vazio.",
  astTruncated: (shown: number): string => `A mostrar as primeiras ${shown.toString()} linhas.`,
  syntaxErrors: "O ficheiro tem erros; a vista mostra o que foi possível ler.",
  loading: "A atualizar…",
  theme: (preference: ThemePreference): string =>
    `Tema: ${THEME_NAMES[preference]}. Clica para mudar.`,
  dismiss: "Fechar aviso",
  fileLimit: "Chegaste ao limite de tamanho do programa (100 000 caracteres).",
  shareCopied: "Ligação copiada para a área de transferência.",
  shareReady: "A ligação está na barra de endereços; copia-a daí.",
  shareTooLarge: (length: number): string =>
    `O programa é demasiado grande para uma ligação (${length.toString()} caracteres; o máximo é 16 000). Reduz o código para o partilhares.`,
  linkInvalid: "A ligação é inválida ou está corrompida. Abri um programa vazio.",
  linkTooLarge: "A ligação é demasiado grande para ser lida. Abri um programa vazio.",
  linkVersion: "A ligação usa um formato que este playground não conhece. Abri um programa vazio.",
  fileErrors: {
    empty: "Escreve um nome para o ficheiro.",
    invalid: "O nome só pode ter letras, números, _, - e . (sem pastas).",
    duplicate: "Já existe um ficheiro com esse nome.",
    full: "Chegaste ao máximo de 8 ficheiros.",
  } satisfies Record<Exclude<NameCheck, { ok: true }>["reason"], string>,
} as const;

export const THEME_NAMES: Record<ThemePreference, string> = {
  system: "automático",
  light: "claro",
  dark: "escuro",
};

/** The text announced (and shown) for the state of a run. */
export function statusText(
  phase: RunPhase,
  detail: string,
  errorCount: number,
  steps: number,
): string {
  switch (phase) {
    case "idle":
      return "Pronto.";
    case "running":
      return "A executar…";
    case "done":
      return errorCount === 0
        ? `Terminou sem erros (${steps.toString()} passos).`
        : `Terminou com ${UI.errorsCount(errorCount)}.`;
    case "timeout":
      return `Tempo esgotado: o programa demorou mais de ${(Number(detail) / 1000).toString()} s e foi parado.`;
    case "cancelled":
      return "Execução cancelada.";
    case "out_of_memory":
      return "O programa ficou sem memória e foi parado.";
    case "crashed":
      return detail === "" ? "A execução falhou." : `A execução falhou: ${detail}`;
  }
}

/** The warning for a share link that could not be opened, or `undefined` when it is fine. */
export function linkWarning(result: DecodeResult): string | undefined {
  if (result.kind !== "invalid") {
    return undefined;
  }
  switch (result.reason) {
    case "too_large":
      return UI.linkTooLarge;
    case "version":
      return UI.linkVersion;
    case "corrupt":
      return UI.linkInvalid;
  }
}
