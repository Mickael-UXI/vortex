import type { Lang } from "../lang.js";
import type { ValueType } from "../interpreter/values.js";
import type { Description } from "./lex-messages.js";

/** Every problem the interpreter or a native function can report. `code` is `VortexError.code`. */
export type RuntimeProblem =
  | {
      readonly code: "invalid_operands";
      readonly operator: string;
      readonly left: ValueType;
      readonly right: ValueType;
    }
  | { readonly code: "invalid_operand"; readonly operator: string; readonly operand: ValueType }
  | { readonly code: "division_by_zero"; readonly operator: "/" | "%" }
  | { readonly code: "number_out_of_range" }
  | { readonly code: "not_callable"; readonly type: ValueType }
  | {
      readonly code: "wrong_arity";
      readonly name: string;
      readonly min: number;
      readonly max: number;
      readonly received: number;
    }
  | { readonly code: "not_iterable"; readonly type: ValueType }
  | { readonly code: "not_indexable"; readonly type: ValueType }
  | { readonly code: "index_type"; readonly container: "list" | "text"; readonly type: ValueType }
  | { readonly code: "index_not_integer"; readonly index: number }
  | { readonly code: "index_negative"; readonly index: number }
  | { readonly code: "index_out_of_range"; readonly index: number; readonly length: number }
  | { readonly code: "map_key_not_text"; readonly type: ValueType }
  | { readonly code: "text_assignment" }
  | { readonly code: "member_unsupported"; readonly type: ValueType }
  | { readonly code: "uninitialized_variable"; readonly name: string }
  | { readonly code: "undefined_variable"; readonly name: string }
  | { readonly code: "assign_to_constant"; readonly name: string }
  | { readonly code: "module_not_loaded"; readonly specifier: string }
  | { readonly code: "limit_call_depth"; readonly max: number }
  | { readonly code: "limit_steps"; readonly max: number }
  | { readonly code: "limit_output"; readonly max: number }
  | { readonly code: "limit_collection"; readonly max: number }
  | { readonly code: "limit_native_stack" }
  | {
      readonly code: "argument_type";
      readonly fn: string;
      readonly position: number;
      readonly expected: ValueType;
      readonly received: ValueType;
    }
  | { readonly code: "argument_not_integer"; readonly fn: string; readonly position: number }
  | { readonly code: "range_step_zero" }
  | { readonly code: "length_unsupported"; readonly type: ValueType }
  | { readonly code: "number_unsupported"; readonly type: ValueType }
  | {
      readonly code: "unknown_member";
      readonly module: string;
      readonly name: string;
      readonly suggestion: string | undefined;
    }
  | { readonly code: "namespace_readonly"; readonly module: string }
  | {
      readonly code: "sort_unsupported";
      readonly type: ValueType;
      /** The other type found in the list, when it mixes two types. */
      readonly mixedWith: ValueType | undefined;
    }
  | { readonly code: "join_not_text"; readonly index: number; readonly type: ValueType }
  | { readonly code: "argument_empty"; readonly fn: string; readonly position: number };

function pick(lang: Lang, pt: string, en: string): string {
  return lang === "pt" ? pt : en;
}

const TYPE_LABELS: Readonly<Record<ValueType, readonly [pt: string, en: string]>> = {
  number: ["número", "number"],
  text: ["texto", "text"],
  boolean: ["booleano", "boolean"],
  null: ["nulo", "null"],
  list: ["lista", "list"],
  map: ["mapa", "map"],
  function: ["função", "function"],
  module: ["módulo", "module"],
};

/** Human-readable name of a value type, for messages. */
export function typeLabel(type: ValueType, lang: Lang): string {
  const [pt, en] = TYPE_LABELS[type];
  return lang === "pt" ? pt : en;
}

function arityText(min: number, max: number, lang: Lang): string {
  if (max === Number.POSITIVE_INFINITY) {
    return pick(lang, `pelo menos ${min}`, `at least ${min}`);
  }
  if (min === max) {
    return String(min);
  }
  return pick(lang, `${min} a ${max}`, `${min} to ${max}`);
}

function plural(count: number, lang: Lang): string {
  return pick(
    lang,
    count === 1 ? "argumento" : "argumentos",
    count === 1 ? "argument" : "arguments",
  );
}

/** Localised message plus optional hint for a {@link RuntimeProblem}. */
export function describeRuntimeProblem(problem: RuntimeProblem, lang: Lang): Description {
  switch (problem.code) {
    case "invalid_operands": {
      const left = typeLabel(problem.left, lang);
      const right = typeLabel(problem.right, lang);
      const mixesText =
        problem.operator === "+" && (problem.left === "text") !== (problem.right === "text");
      return {
        message: pick(
          lang,
          `Não é possível usar '${problem.operator}' entre ${left} e ${right}.`,
          `Cannot use '${problem.operator}' between ${left} and ${right}.`,
        ),
        ...(mixesText
          ? {
              hint: pick(
                lang,
                "Converte o valor com texto(x) antes de o juntar a um texto.",
                "Convert the value with string(x) before joining it to a text.",
              ),
            }
          : {}),
      };
    }
    case "invalid_operand":
      return {
        message: pick(
          lang,
          `Não é possível usar '${problem.operator}' com ${typeLabel(problem.operand, lang)}.`,
          `Cannot use '${problem.operator}' with ${typeLabel(problem.operand, lang)}.`,
        ),
      };
    case "division_by_zero":
      return {
        message: pick(
          lang,
          problem.operator === "/" ? "Divisão por zero." : "Resto da divisão por zero.",
          problem.operator === "/" ? "Division by zero." : "Remainder by zero.",
        ),
      };
    case "number_out_of_range":
      return {
        message: pick(
          lang,
          "Resultado numérico fora do intervalo.",
          "Numeric result out of range.",
        ),
        hint: pick(
          lang,
          "Os números têm de ser finitos (sem infinito nem NaN).",
          "Numbers must be finite (no infinity or NaN).",
        ),
      };
    case "not_callable":
      return {
        message: pick(
          lang,
          `Só funções podem ser chamadas, mas o valor é ${typeLabel(problem.type, lang)}.`,
          `Only functions can be called, but the value is ${typeLabel(problem.type, lang)}.`,
        ),
      };
    case "wrong_arity": {
      const expected = arityText(problem.min, problem.max, lang);
      // A range ("1 a 2") is always plural; a single number agrees with that number.
      const count =
        problem.max === Number.POSITIVE_INFINITY
          ? problem.min
          : problem.min === problem.max
            ? problem.max
            : 2;
      const noun = plural(count, lang);
      return {
        message: pick(
          lang,
          `A função '${problem.name}' espera ${expected} ${noun} mas recebeu ${problem.received}.`,
          `Function '${problem.name}' expects ${expected} ${noun} but received ${problem.received}.`,
        ),
      };
    }
    case "not_iterable":
      return {
        message: pick(
          lang,
          `Não é possível percorrer um valor do tipo ${typeLabel(problem.type, lang)}.`,
          `Cannot iterate over a value of type ${typeLabel(problem.type, lang)}.`,
        ),
        hint: pick(
          lang,
          "Percorre uma lista, um texto ou um mapa (ou usa intervalo(a, b)).",
          "Iterate over a list, a text or a map (or use range(a, b)).",
        ),
      };
    case "not_indexable":
      return {
        message: pick(
          lang,
          `Não é possível indexar um valor do tipo ${typeLabel(problem.type, lang)}.`,
          `Cannot index a value of type ${typeLabel(problem.type, lang)}.`,
        ),
      };
    case "index_type":
      return {
        message: pick(
          lang,
          `O índice de ${typeLabel(problem.container, lang)} tem de ser um número, mas é ${typeLabel(problem.type, lang)}.`,
          `A ${typeLabel(problem.container, lang)} index must be a number, but it is ${typeLabel(problem.type, lang)}.`,
        ),
      };
    case "index_not_integer":
      return {
        message: pick(
          lang,
          `O índice ${problem.index} não é um número inteiro.`,
          `The index ${problem.index} is not an integer.`,
        ),
      };
    case "index_negative":
      return {
        message: pick(
          lang,
          `Índices negativos não são permitidos (recebido ${problem.index}).`,
          `Negative indexes are not allowed (got ${problem.index}).`,
        ),
        hint: pick(
          lang,
          "O último elemento está em tamanho(x) - 1.",
          "The last element is at length(x) - 1.",
        ),
      };
    case "index_out_of_range":
      return {
        message: pick(
          lang,
          `Índice ${problem.index} fora do intervalo (tamanho ${problem.length}).`,
          `Index ${problem.index} is out of range (length ${problem.length}).`,
        ),
      };
    case "map_key_not_text":
      return {
        message: pick(
          lang,
          `A chave de um mapa tem de ser um texto, mas é ${typeLabel(problem.type, lang)}.`,
          `A map key must be a text, but it is ${typeLabel(problem.type, lang)}.`,
        ),
      };
    case "text_assignment":
      return {
        message: pick(
          lang,
          "Os textos são imutáveis: não é possível atribuir a um índice de texto.",
          "Texts are immutable: cannot assign to a text index.",
        ),
      };
    case "member_unsupported":
      return {
        message: pick(
          lang,
          `Só mapas e módulos suportam o acesso com '.', mas o valor é ${typeLabel(problem.type, lang)}.`,
          `Only maps and modules support '.' access, but the value is ${typeLabel(problem.type, lang)}.`,
        ),
      };
    case "uninitialized_variable":
      return {
        message: pick(
          lang,
          `'${problem.name}' usado antes de ser inicializado.`,
          `'${problem.name}' used before it was initialized.`,
        ),
      };
    case "undefined_variable":
      return {
        message: pick(
          lang,
          `'${problem.name}' não está definido.`,
          `'${problem.name}' is not defined.`,
        ),
      };
    case "assign_to_constant":
      return {
        message: pick(
          lang,
          `Não é possível atribuir a '${problem.name}': não é uma variável.`,
          `Cannot assign to '${problem.name}': it is not a variable.`,
        ),
      };
    case "module_not_loaded":
      return {
        message: pick(
          lang,
          `O módulo "${problem.specifier}" não foi carregado antes da execução.`,
          `Module "${problem.specifier}" was not loaded before execution.`,
        ),
        hint: pick(
          lang,
          "Isto só acontece ao usar o interpretador diretamente; run() carrega os módulos primeiro.",
          "This only happens when using the interpreter directly; run() loads the modules first.",
        ),
      };
    case "limit_call_depth":
      return {
        message: pick(
          lang,
          `O programa excedeu a profundidade máxima de ${problem.max} chamadas.`,
          `The program exceeded the maximum call depth of ${problem.max}.`,
        ),
        hint: pick(
          lang,
          "Verifica se existe uma recursão sem caso de paragem.",
          "Check whether a recursion has no base case.",
        ),
      };
    case "limit_steps":
      return {
        message: pick(
          lang,
          `O programa excedeu o limite de ${problem.max} passos.`,
          `The program exceeded the limit of ${problem.max} steps.`,
        ),
        hint: pick(
          lang,
          "Verifica se existe um ciclo que nunca termina.",
          "Check whether a loop never ends.",
        ),
      };
    case "limit_output":
      return {
        message: pick(
          lang,
          `O programa excedeu o limite de ${problem.max} bytes de saída.`,
          `The program exceeded the output limit of ${problem.max} bytes.`,
        ),
      };
    case "limit_collection":
      return {
        message: pick(
          lang,
          `Uma lista ou um texto excedeu o tamanho máximo de ${problem.max}.`,
          `A list or a text exceeded the maximum size of ${problem.max}.`,
        ),
      };
    case "limit_native_stack":
      return {
        message: pick(
          lang,
          "A expressão está demasiado aninhada para ser avaliada.",
          "The expression is nested too deeply to be evaluated.",
        ),
      };
    case "argument_type":
      return {
        message: pick(
          lang,
          `${problem.fn}(): o argumento ${problem.position} tem de ser ${typeLabel(problem.expected, lang)}, mas é ${typeLabel(problem.received, lang)}.`,
          `${problem.fn}(): argument ${problem.position} must be ${typeLabel(problem.expected, lang)}, but it is ${typeLabel(problem.received, lang)}.`,
        ),
      };
    case "argument_not_integer":
      return {
        message: pick(
          lang,
          `${problem.fn}(): o argumento ${problem.position} tem de ser um número inteiro.`,
          `${problem.fn}(): argument ${problem.position} must be an integer.`,
        ),
      };
    case "range_step_zero":
      return {
        message: pick(
          lang,
          "intervalo(): o passo não pode ser zero.",
          "range(): the step cannot be zero.",
        ),
      };
    case "length_unsupported":
      return {
        message: pick(
          lang,
          `tamanho() não aceita o tipo ${typeLabel(problem.type, lang)}.`,
          `length() does not accept the type ${typeLabel(problem.type, lang)}.`,
        ),
        hint: pick(lang, "Usa um texto, uma lista ou um mapa.", "Use a text, a list or a map."),
      };
    case "number_unsupported":
      return {
        message: pick(
          lang,
          `numero() não aceita o tipo ${typeLabel(problem.type, lang)}.`,
          `number() does not accept the type ${typeLabel(problem.type, lang)}.`,
        ),
        hint: pick(lang, "Usa um texto ou um número.", "Use a text or a number."),
      };
    case "unknown_member":
      return {
        message: pick(
          lang,
          `O módulo '${problem.module}' não tem o membro '${problem.name}'.`,
          `Module '${problem.module}' has no member '${problem.name}'.`,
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
    case "namespace_readonly":
      return {
        message: pick(
          lang,
          `Os membros do módulo '${problem.module}' são só de leitura.`,
          `Members of module '${problem.module}' are read-only.`,
        ),
        hint: pick(
          lang,
          "Guarda o valor numa variável tua e altera essa.",
          "Keep the value in a variable of your own and change that one.",
        ),
      };
    case "sort_unsupported": {
      const type = typeLabel(problem.type, lang);
      const mixed =
        problem.mixedWith === undefined ? undefined : typeLabel(problem.mixedWith, lang);
      return {
        message:
          mixed === undefined
            ? pick(
                lang,
                `ordenar(): não é possível ordenar elementos do tipo ${type}.`,
                `sort(): cannot sort elements of type ${type}.`,
              )
            : pick(
                lang,
                `ordenar(): a lista mistura ${type} e ${mixed}.`,
                `sort(): the list mixes ${type} and ${mixed}.`,
              ),
        hint: pick(
          lang,
          "Usa uma lista só de números ou só de textos.",
          "Use a list of only numbers or only texts.",
        ),
      };
    }
    case "join_not_text":
      return {
        message: pick(
          lang,
          `juntar(): o elemento ${problem.index} da lista é ${typeLabel(problem.type, lang)}, mas só se juntam textos.`,
          `join(): element ${problem.index} of the list is ${typeLabel(problem.type, lang)}, but only texts can be joined.`,
        ),
        hint: pick(
          lang,
          "Converte os elementos com texto(x) antes de os juntar.",
          "Convert the elements with string(x) before joining them.",
        ),
      };
    case "argument_empty":
      return {
        message: pick(
          lang,
          `${problem.fn}(): o argumento ${problem.position} não pode ser um texto vazio.`,
          `${problem.fn}(): argument ${problem.position} cannot be an empty text.`,
        ),
      };
  }
}
