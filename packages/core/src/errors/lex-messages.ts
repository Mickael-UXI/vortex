import type { Lang } from "../lang.js";

/** Every problem the lexer can report. `code` doubles as `VortexError.code`. */
export type LexProblem =
  | { readonly code: "unexpected_character"; readonly char: string }
  | { readonly code: "unterminated_string" }
  | { readonly code: "invalid_escape"; readonly sequence: string }
  | { readonly code: "unterminated_block_comment" }
  | { readonly code: "number_followed_by_letters"; readonly lexeme: string }
  | { readonly code: "number_out_of_range" }
  | { readonly code: "bang_operator" }
  | { readonly code: "logical_symbol"; readonly symbol: "&&" | "||" };

/** Localised message plus optional hint for a {@link LexProblem}. */
export interface Description {
  readonly message: string;
  readonly hint?: string;
}

const VISIBLE = /^[\p{L}\p{N}\p{P}\p{S}]$/u;

/** Shows visible characters as they are and everything else as `U+XXXX`. */
function show(char: string): string {
  if (VISIBLE.test(char)) {
    return char;
  }
  const codePoint = char.codePointAt(0) ?? 0;
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
}

function pick(lang: Lang, pt: string, en: string): string {
  return lang === "pt" ? pt : en;
}

function withHint(message: string, hint: string | undefined): Description {
  return hint === undefined ? { message } : { message, hint };
}

function characterHint(char: string, lang: Lang): string | undefined {
  switch (char) {
    case "'":
    case "`":
      return pick(lang, 'Os textos usam aspas duplas: "...".', 'Text uses double quotes: "...".');
    case "#":
      return pick(lang, "Os comentários começam com //.", "Comments start with //.");
    case "&":
      return pick(
        lang,
        "Para o 'e' lógico usa a palavra 'e'.",
        "For logical and, use the word 'and'.",
      );
    case "|":
      return pick(
        lang,
        "Para o 'ou' lógico usa a palavra 'ou'.",
        "For logical or, use the word 'or'.",
      );
    default:
      return undefined;
  }
}

/** Builds the localised message and hint for a lexer problem. */
export function describeLexProblem(problem: LexProblem, lang: Lang): Description {
  switch (problem.code) {
    case "unexpected_character":
      return withHint(
        pick(
          lang,
          `Caractere inesperado '${show(problem.char)}'.`,
          `Unexpected character '${show(problem.char)}'.`,
        ),
        characterHint(problem.char, lang),
      );
    case "unterminated_string":
      return withHint(
        pick(lang, "Texto não terminado.", "Unterminated string."),
        pick(
          lang,
          "Fecha o texto com aspas duplas na mesma linha; usa \\n para quebras de linha.",
          "Close the string with a double quote on the same line; use \\n for line breaks.",
        ),
      );
    case "invalid_escape":
      return withHint(
        pick(
          lang,
          `Sequência de escape inválida '${problem.sequence}'.`,
          `Invalid escape sequence '${problem.sequence}'.`,
        ),
        pick(
          lang,
          'Escapes válidos: \\n \\t \\r \\" \\\\ \\{ \\}.',
          'Valid escapes: \\n \\t \\r \\" \\\\ \\{ \\}.',
        ),
      );
    case "unterminated_block_comment":
      return withHint(
        pick(lang, "Comentário de bloco não terminado.", "Unterminated block comment."),
        pick(lang, "Termina o comentário com */.", "End the comment with */."),
      );
    case "number_followed_by_letters":
      return withHint(
        pick(
          lang,
          `Número seguido de letras: '${problem.lexeme}'.`,
          `Number followed by letters: '${problem.lexeme}'.`,
        ),
        pick(
          lang,
          "Separa o número do nome com um espaço ou um operador.",
          "Separate the number from the name with a space or an operator.",
        ),
      );
    case "number_out_of_range":
      return withHint(pick(lang, "Número demasiado grande.", "Number is too large."), undefined);
    case "bang_operator":
      return withHint(
        pick(
          lang,
          "O símbolo '!' sozinho não existe.",
          "The symbol '!' on its own does not exist.",
        ),
        pick(
          lang,
          "Usa 'não' para negar e '!=' para diferente.",
          "Use 'not' to negate and '!=' for not equal.",
        ),
      );
    case "logical_symbol": {
      const word = problem.symbol === "&&" ? pick(lang, "e", "and") : pick(lang, "ou", "or");
      return withHint(
        pick(
          lang,
          `O operador '${problem.symbol}' não existe.`,
          `The operator '${problem.symbol}' does not exist.`,
        ),
        pick(lang, `Usa a palavra '${word}'.`, `Use the word '${word}'.`),
      );
    }
  }
}
