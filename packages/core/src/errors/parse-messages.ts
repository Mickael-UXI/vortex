import type { Lang } from "../lang.js";
import type { KeywordType, Token, TokenType } from "../lexer/tokens.js";
import { KEYWORD_TABLE } from "../lexer/keywords.js";
import type { Description } from "./lex-messages.js";

/** What kind of name the parser was waiting for when it did not find an identifier. */
export type NameContext =
  "variable" | "constant" | "function" | "parameter" | "loop" | "property" | "import" | "alias";

/** Token types the parser can ask for explicitly with `expect`. */
export type ExpectedTokenType =
  | "LEFT_PAREN"
  | "RIGHT_PAREN"
  | "RIGHT_BRACKET"
  | "LEFT_BRACE"
  | "RIGHT_BRACE"
  | "COLON"
  | "EQUAL"
  | "FROM"
  | "IN";

/** Every problem the parser can report. `code` doubles as `VortexError.code`. */
export type ParseProblem =
  | {
      readonly code: "expected_expression";
      readonly after: string | undefined;
      readonly found: Token;
    }
  | { readonly code: "expected_token"; readonly expected: ExpectedTokenType; readonly found: Token }
  | { readonly code: "expected_block"; readonly found: Token }
  | { readonly code: "expected_name"; readonly context: NameContext; readonly found: Token }
  | { readonly code: "keyword_as_identifier"; readonly found: Token }
  | { readonly code: "expected_statement_end"; readonly found: Token }
  | { readonly code: "invalid_assignment_target" }
  | { readonly code: "required_after_optional"; readonly name: string }
  | { readonly code: "const_requires_initializer"; readonly name: string }
  | { readonly code: "empty_interpolation" }
  | { readonly code: "unexpected_in_interpolation"; readonly found: Token }
  | { readonly code: "export_not_declaration"; readonly found: Token }
  | { readonly code: "export_not_top_level" }
  | { readonly code: "import_target"; readonly found: Token }
  | { readonly code: "import_interpolated" }
  | { readonly code: "invalid_map_key"; readonly found: Token }
  | { readonly code: "unexpected_else" };

function pick(lang: Lang, pt: string, en: string): string {
  return lang === "pt" ? pt : en;
}

function withHint(message: string, hint: string | undefined): Description {
  return hint === undefined ? { message } : { message, hint };
}

/** True when `type` is one of the canonical keyword token types. */
export function isKeywordType(type: TokenType): type is KeywordType {
  return Object.hasOwn(KEYWORD_TABLE, type);
}

/** Describes the token the parser found, e.g. `'x'`, `o fim da linha`, `o fim do ficheiro`. */
function describeFound(token: Token, lang: Lang): string {
  switch (token.type) {
    case "EOF":
      return pick(lang, "o fim do ficheiro", "the end of the file");
    case "NEWLINE":
      return pick(lang, "o fim da linha", "the end of the line");
    case "IDENTIFIER":
      return `'${token.name}'`;
    default:
      return `'${token.lexeme}'`;
  }
}

function describeExpected(type: ExpectedTokenType, lang: Lang): string {
  switch (type) {
    case "LEFT_PAREN":
      return "'('";
    case "RIGHT_PAREN":
      return "')'";
    case "RIGHT_BRACKET":
      return "']'";
    case "LEFT_BRACE":
      return "'{'";
    case "RIGHT_BRACE":
      return "'}'";
    case "COLON":
      return "':'";
    case "EQUAL":
      return "'='";
    case "FROM":
      return pick(lang, "'de'", "'from'");
    case "IN":
      return pick(lang, "'em'", "'in'");
  }
}

function describeName(context: NameContext, lang: Lang): string {
  switch (context) {
    case "variable":
      return pick(lang, "o nome da variável", "the variable name");
    case "constant":
      return pick(lang, "o nome da constante", "the constant name");
    case "function":
      return pick(lang, "o nome da função", "the function name");
    case "parameter":
      return pick(lang, "o nome do parâmetro", "the parameter name");
    case "loop":
      return pick(lang, "o nome da variável do ciclo", "the loop variable name");
    case "property":
      return pick(lang, "o nome do campo depois de '.'", "the field name after '.'");
    case "import":
      return pick(lang, "o nome a importar", "the name to import");
    case "alias":
      return pick(lang, "o nome do módulo depois de 'como'", "the module name after 'as'");
  }
}

function tokenHint(expected: ExpectedTokenType, found: Token, lang: Lang): string | undefined {
  if (found.type !== "EOF") {
    return undefined;
  }
  switch (expected) {
    case "RIGHT_BRACE":
      return pick(
        lang,
        "Verifica se todos os blocos '{' têm o '}' correspondente.",
        "Check that every '{' block has its matching '}'.",
      );
    case "RIGHT_PAREN":
      return pick(lang, "Falta fechar um parêntese '('.", "A '(' is missing its closing ')'.");
    case "RIGHT_BRACKET":
      return pick(lang, "Falta fechar um parêntese reto '['.", "A '[' is missing its closing ']'.");
    default:
      return undefined;
  }
}

/** Builds the localised message and hint for a parser problem. */
export function describeParseProblem(problem: ParseProblem, lang: Lang): Description {
  switch (problem.code) {
    case "expected_expression": {
      const message =
        problem.after === undefined
          ? pick(
              lang,
              `Esperava uma expressão mas encontrei ${describeFound(problem.found, lang)}.`,
              `Expected an expression but found ${describeFound(problem.found, lang)}.`,
            )
          : pick(
              lang,
              `Esperava uma expressão depois de '${problem.after}'.`,
              `Expected an expression after '${problem.after}'.`,
            );
      return { message };
    }
    case "expected_token":
      return withHint(
        pick(
          lang,
          `Esperava ${describeExpected(problem.expected, lang)} mas encontrei ${describeFound(problem.found, lang)}.`,
          `Expected ${describeExpected(problem.expected, lang)} but found ${describeFound(problem.found, lang)}.`,
        ),
        tokenHint(problem.expected, problem.found, lang),
      );
    case "expected_block":
      return withHint(
        pick(
          lang,
          `Esperava '{' para abrir o bloco mas encontrei ${describeFound(problem.found, lang)}.`,
          `Expected '{' to open the block but found ${describeFound(problem.found, lang)}.`,
        ),
        pick(
          lang,
          "O corpo de 'se', 'senão', 'enquanto', 'para' e 'função' é sempre um bloco { ... }.",
          "The body of 'if', 'else', 'while', 'for' and 'function' is always a { ... } block.",
        ),
      );
    case "expected_name":
      return withHint(
        pick(
          lang,
          `Esperava ${describeName(problem.context, lang)} mas encontrei ${describeFound(problem.found, lang)}.`,
          `Expected ${describeName(problem.context, lang)} but found ${describeFound(problem.found, lang)}.`,
        ),
        problem.context === "function" && problem.found.type === "LEFT_PAREN"
          ? pick(
              lang,
              "Uma declaração de função precisa de nome. Sem nome, a função só pode ser usada como valor: mapear(lista, função(x) { ... }).",
              "A function declaration needs a name. Without a name, a function can only be used as a value: map(list, function(x) { ... }).",
            )
          : undefined,
      );
    case "keyword_as_identifier":
      return {
        message: pick(
          lang,
          `${describeFound(problem.found, lang)} é uma palavra reservada e não pode ser usada como nome.`,
          `${describeFound(problem.found, lang)} is a reserved word and cannot be used as a name.`,
        ),
        hint: pick(lang, "Escolhe outro nome.", "Choose another name."),
      };
    case "expected_statement_end":
      return {
        message: pick(
          lang,
          `Esperava o fim da instrução mas encontrei ${describeFound(problem.found, lang)}.`,
          `Expected the end of the statement but found ${describeFound(problem.found, lang)}.`,
        ),
        hint: pick(
          lang,
          "Termina a instrução com uma nova linha ou ';'.",
          "End the statement with a new line or ';'.",
        ),
      };
    case "invalid_assignment_target":
      return {
        message: pick(lang, "Alvo de atribuição inválido.", "Invalid assignment target."),
        hint: pick(
          lang,
          "Só se pode atribuir a variáveis, índices (lista[0]) ou campos (mapa.chave).",
          "You can only assign to variables, indexes (list[0]) or fields (map.key).",
        ),
      };
    case "required_after_optional":
      return {
        message: pick(
          lang,
          `O parâmetro obrigatório '${problem.name}' não pode vir depois de um parâmetro com valor por omissão.`,
          `The required parameter '${problem.name}' cannot follow a parameter with a default value.`,
        ),
        hint: pick(
          lang,
          `Dê um valor por omissão a '${problem.name}' ou ponha-o antes dos opcionais.`,
          `Give '${problem.name}' a default value or move it before the optional ones.`,
        ),
      };
    case "const_requires_initializer":
      return {
        message: pick(
          lang,
          `A constante '${problem.name}' precisa de um valor inicial.`,
          `The constant '${problem.name}' needs an initial value.`,
        ),
        hint: pick(
          lang,
          `Escreve: constante ${problem.name} = valor`,
          `Write: const ${problem.name} = value`,
        ),
      };
    case "empty_interpolation":
      return {
        message: pick(lang, "Interpolação vazia.", "Empty interpolation."),
        hint: pick(
          lang,
          "Escreve uma expressão dentro de { }, ou usa \\{ para uma chave literal.",
          "Write an expression inside { }, or use \\{ for a literal brace.",
        ),
      };
    case "unexpected_in_interpolation":
      return {
        message: pick(
          lang,
          `Esperava o fim da interpolação mas encontrei ${describeFound(problem.found, lang)}.`,
          `Expected the end of the interpolation but found ${describeFound(problem.found, lang)}.`,
        ),
        hint: pick(
          lang,
          "Dentro de { } cabe uma única expressão.",
          "Only a single expression fits inside { }.",
        ),
      };
    case "export_not_declaration":
      return {
        message: pick(
          lang,
          `Só se pode exportar uma variável, constante ou função, mas encontrei ${describeFound(problem.found, lang)}.`,
          `Only a variable, constant or function can be exported, but found ${describeFound(problem.found, lang)}.`,
        ),
      };
    case "export_not_top_level":
      return {
        message: pick(
          lang,
          "'exportar' só é permitido no nível superior do ficheiro.",
          "'export' is only allowed at the top level of the file.",
        ),
      };
    case "import_target":
      return {
        message: pick(
          lang,
          `Esperava um caminho entre aspas ou '{ nomes }' depois de 'importar' mas encontrei ${describeFound(problem.found, lang)}.`,
          `Expected a quoted path or '{ names }' after 'import' but found ${describeFound(problem.found, lang)}.`,
        ),
        hint: pick(
          lang,
          'Exemplos: importar "matematica"  ou  importar { raiz } de "matematica"',
          'Examples: import "math"  or  import { sqrt } from "math"',
        ),
      };
    case "import_interpolated":
      return {
        message: pick(
          lang,
          "O caminho de importação tem de ser um texto sem interpolação.",
          "The import path must be a string without interpolation.",
        ),
        hint: pick(
          lang,
          "Usa \\{ se precisas de uma chave literal no caminho.",
          "Use \\{ if you need a literal brace in the path.",
        ),
      };
    case "invalid_map_key":
      return {
        message: pick(
          lang,
          `As chaves de mapa têm de ser textos entre aspas, mas encontrei ${describeFound(problem.found, lang)}.`,
          `Map keys must be quoted strings, but found ${describeFound(problem.found, lang)}.`,
        ),
        hint: pick(lang, 'Escreve: { "chave": valor }', 'Write: { "key": value }'),
      };
    case "unexpected_else":
      return {
        message: pick(
          lang,
          "'senão' sem um 'se' correspondente.",
          "'else' without a matching 'if'.",
        ),
        hint: pick(
          lang,
          "'senão' tem de vir logo a seguir ao '}' do bloco do 'se'.",
          "'else' must come right after the '}' of the 'if' block.",
        ),
      };
  }
}
