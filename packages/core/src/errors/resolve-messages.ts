import type { Lang } from "../lang.js";
import type { Description } from "./lex-messages.js";

/** What a name refers to when assignment to it is rejected. */
export type ImmutableKind = "function" | "import" | "builtin";

/** Every problem the resolver can report. `code` doubles as `VortexError.code`. */
export type ResolveProblem =
  | { readonly code: "duplicate_declaration"; readonly name: string; readonly previousLine: number }
  | { readonly code: "assign_to_constant"; readonly name: string }
  | { readonly code: "assign_to_immutable"; readonly name: string; readonly what: ImmutableKind }
  | {
      readonly code: "undeclared_variable";
      readonly name: string;
      readonly suggestion: string | undefined;
    }
  | {
      readonly code: "use_before_declaration";
      readonly name: string;
      readonly declaredLine: number;
    }
  | { readonly code: "return_outside_function" }
  | {
      readonly code: "break_outside_loop" | "continue_outside_loop";
      readonly insideFunctionInLoop: boolean;
    }
  | { readonly code: "import_not_top_level" }
  | {
      readonly code: "unknown_module";
      readonly specifier: string;
      readonly suggestion: string | undefined;
      /** Names of the standard library modules, in the language of the message. */
      readonly available: readonly string[];
    }
  | {
      readonly code: "unknown_export";
      readonly module: string;
      readonly name: string;
      readonly suggestion: string | undefined;
      /** The module declares `name` at its top level but without `exportar` (user files only). */
      readonly notExported: boolean;
    }
  | { readonly code: "module_not_found"; readonly specifier: string }
  | {
      readonly code: "circular_import";
      /** Paths from the first module of the cycle back to itself, e.g. `a.vx`, `b.vx`, `a.vx`. */
      readonly chain: readonly string[];
    }
  | { readonly code: "modules_unavailable" }
  | {
      readonly code: "invalid_namespace_name";
      readonly specifier: string;
      readonly derived: string;
    };

function pick(lang: Lang, pt: string, en: string): string {
  return lang === "pt" ? pt : en;
}

const IMMUTABLE_PT: Readonly<Record<ImmutableKind, string>> = {
  function: "uma função",
  import: "um nome importado",
  builtin: "uma função nativa",
};

const IMMUTABLE_EN: Readonly<Record<ImmutableKind, string>> = {
  function: "a function",
  import: "an imported name",
  builtin: "a built-in function",
};

/** Localised message plus optional hint for a {@link ResolveProblem}. */
export function describeResolveProblem(problem: ResolveProblem, lang: Lang): Description {
  switch (problem.code) {
    case "duplicate_declaration":
      return {
        message: pick(
          lang,
          `'${problem.name}' já foi declarado neste âmbito (linha ${problem.previousLine}).`,
          `'${problem.name}' is already declared in this scope (line ${problem.previousLine}).`,
        ),
        hint: pick(
          lang,
          "Escolhe outro nome ou usa uma atribuição para mudar o valor.",
          "Pick another name or use an assignment to change the value.",
        ),
      };
    case "assign_to_constant":
      return {
        message: pick(
          lang,
          `Não é possível atribuir a '${problem.name}': é uma constante.`,
          `Cannot assign to '${problem.name}': it is a constant.`,
        ),
        hint: pick(
          lang,
          "Declara-a com 'variável' se o valor precisa de mudar.",
          "Declare it with 'let' if the value needs to change.",
        ),
      };
    case "assign_to_immutable":
      return {
        message: pick(
          lang,
          `Não é possível atribuir a '${problem.name}': é ${IMMUTABLE_PT[problem.what]}.`,
          `Cannot assign to '${problem.name}': it is ${IMMUTABLE_EN[problem.what]}.`,
        ),
      };
    case "undeclared_variable":
      return {
        message: pick(
          lang,
          `'${problem.name}' não foi declarado.`,
          `'${problem.name}' is not declared.`,
        ),
        ...(problem.suggestion === undefined
          ? {}
          : {
              hint: pick(
                lang,
                `Querias dizer '${problem.suggestion}'?`,
                `Did you mean '${problem.suggestion}'?`,
              ),
            }),
      };
    case "use_before_declaration":
      return {
        message: pick(
          lang,
          `'${problem.name}' é usado antes de ser declarado (declaração na linha ${problem.declaredLine}).`,
          `'${problem.name}' is used before it is declared (declaration on line ${problem.declaredLine}).`,
        ),
        hint: pick(
          lang,
          "Move a declaração para antes do primeiro uso.",
          "Move the declaration above its first use.",
        ),
      };
    case "return_outside_function":
      return {
        message: pick(
          lang,
          "'retornar' só pode ser usado dentro de uma função.",
          "'return' can only be used inside a function.",
        ),
      };
    case "break_outside_loop":
    case "continue_outside_loop": {
      const isBreak = problem.code === "break_outside_loop";
      const keywordPt = isBreak ? "parar" : "continuar";
      const keywordEn = isBreak ? "break" : "continue";
      return {
        message: pick(
          lang,
          `'${keywordPt}' só pode ser usado dentro de um ciclo.`,
          `'${keywordEn}' can only be used inside a loop.`,
        ),
        ...(problem.insideFunctionInLoop
          ? {
              hint: pick(
                lang,
                "Uma função não herda o ciclo em que foi declarada.",
                "A function does not inherit the loop it was declared in.",
              ),
            }
          : {}),
      };
    }
    case "import_not_top_level":
      return {
        message: pick(
          lang,
          "'importar' só pode ser usado no nível superior do ficheiro.",
          "'import' can only be used at the top level of the file.",
        ),
      };
    case "unknown_module":
      return {
        message: pick(
          lang,
          `O módulo '${problem.specifier}' não existe na biblioteca padrão.`,
          `Module '${problem.specifier}' does not exist in the standard library.`,
        ),
        hint:
          problem.suggestion === undefined
            ? pick(
                lang,
                `Módulos disponíveis: ${problem.available.join(", ")}. Para um ficheiro, começa o caminho por './'.`,
                `Available modules: ${problem.available.join(", ")}. For a file, start the path with './'.`,
              )
            : pick(
                lang,
                `Querias dizer '${problem.suggestion}'?`,
                `Did you mean '${problem.suggestion}'?`,
              ),
      };
    case "unknown_export":
      return {
        message: pick(
          lang,
          `O módulo '${problem.module}' não exporta '${problem.name}'.`,
          `Module '${problem.module}' does not export '${problem.name}'.`,
        ),
        ...(problem.notExported
          ? {
              hint: pick(
                lang,
                `'${problem.name}' existe nesse módulo, mas não está exportado: acrescenta 'exportar' à declaração.`,
                `'${problem.name}' exists in that module but is not exported: add 'export' to its declaration.`,
              ),
            }
          : problem.suggestion === undefined
            ? {}
            : {
                hint: pick(
                  lang,
                  `Querias dizer '${problem.suggestion}'?`,
                  `Did you mean '${problem.suggestion}'?`,
                ),
              }),
      };
    case "module_not_found":
      return {
        message: pick(
          lang,
          `Não encontrei o módulo "${problem.specifier}".`,
          `Module "${problem.specifier}" was not found.`,
        ),
        hint: pick(
          lang,
          "Os caminhos './' e '../' são relativos ao ficheiro que importa; a extensão '.vx' é opcional.",
          "Paths starting with './' or '../' are relative to the importing file; the '.vx' extension is optional.",
        ),
      };
    case "circular_import":
      return {
        message: pick(
          lang,
          `Dependência circular: ${problem.chain.join(" → ")}`,
          `Circular dependency: ${problem.chain.join(" → ")}`,
        ),
        hint: pick(
          lang,
          "Move o código partilhado para um terceiro módulo que os outros dois importem.",
          "Move the shared code to a third module that the other two import.",
        ),
      };
    case "modules_unavailable":
      return {
        message: pick(
          lang,
          "Este ambiente não permite importar ficheiros.",
          "This environment cannot import files.",
        ),
        hint: pick(
          lang,
          "O programa correu sem um ModuleResolver: só estão disponíveis os módulos da biblioteca padrão.",
          "The program ran without a ModuleResolver: only the standard library modules are available.",
        ),
      };
    case "invalid_namespace_name":
      return {
        message: pick(
          lang,
          `Não é possível derivar um nome válido de "${problem.specifier}" (obtido: '${problem.derived}').`,
          `Cannot derive a valid name from "${problem.specifier}" (got: '${problem.derived}').`,
        ),
        hint: pick(
          lang,
          `Escolhe o nome com 'como': importar "${problem.specifier}" como nome.`,
          `Choose the name with 'as': import "${problem.specifier}" as name.`,
        ),
      };
  }
}
