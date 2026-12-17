import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBufferOutput, formatErrors, run, type Lang } from "../src/index.js";

/**
 * Snapshot tests of the rendered diagnostics (docs/spec.md §8.2). Each `errors/<name>.vx` program
 * must fail, and its rendering in each language must equal `errors/<name>.<lang>.txt`.
 * After an intentional wording/layout change, review the diff and run `npm test -- -u`.
 */
const directory = `${import.meta.dirname}/errors`;
const names = readdirSync(directory)
  .filter((file) => file.endsWith(".vx"))
  .map((file) => file.slice(0, -".vx".length))
  .sort();
const languages: readonly Lang[] = ["pt", "en"];

/**
 * The code of the FIRST error each program must produce. Without this a typo in a program could
 * silently freeze a snapshot of the wrong error.
 */
const FIRST_CODE: Readonly<Record<string, string>> = {
  "sintaxe-expressao": "expected_expression",
  "sintaxe-varios": "expected_expression",
  "sintaxe-chave-mapa": "invalid_map_key",
  "sintaxe-bloco-aberto": "expected_token",
  "lexico-texto-aberto": "unterminated_string",
  "lexico-caractere": "unexpected_character",
  "semantico-querias-dizer": "undeclared_variable",
  "semantico-constante": "assign_to_constant",
  "semantico-uso-antes": "use_before_declaration",
  "execucao-divisao-pilha": "division_by_zero",
  "execucao-tipos": "invalid_operands",
  "execucao-indice": "index_out_of_range",
  "execucao-aridade": "wrong_arity",
  "execucao-recursao-infinita": "limit_call_depth",
  "execucao-limite-passos": "limit_steps",
  "semantico-modulo-inexistente": "unknown_module",
  "semantico-membro-inexistente": "unknown_export",
  "execucao-membro-modulo": "unknown_member",
  "execucao-callback-pilha": "division_by_zero",
  "execucao-ordenar-misto": "sort_unsupported",
  "execucao-juntar-numero": "join_not_text",
  "lexico-simbolo-logico": "logical_symbol",
  "lexico-negacao": "bang_operator",
  "lexico-e-comercial": "unexpected_character",
  "lexico-barra-vertical": "unexpected_character",
  "lexico-comentario-aberto": "unterminated_block_comment",
  "lexico-numero-letras": "number_followed_by_letters",
  "sintaxe-palavra-reservada": "keyword_as_identifier",
  "sintaxe-constante-sem-valor": "const_requires_initializer",
  "sintaxe-bloco-em-falta": "expected_block",
  "sintaxe-parametro-obrigatorio": "required_after_optional",
  "sintaxe-interpolacao-vazia": "empty_interpolation",
  "sintaxe-senao-solto": "unexpected_else",
  "semantico-declaracao-duplicada": "duplicate_declaration",
  "semantico-retornar-fora": "return_outside_function",
  "semantico-parar-fora": "break_outside_loop",
  "execucao-nao-chamavel": "not_callable",
  "execucao-nao-iteravel": "not_iterable",
  "execucao-chave-nao-texto": "map_key_not_text",
  "execucao-texto-imutavel": "text_assignment",
  "execucao-raiz-negativa": "number_out_of_range",
};

describe("rendered error snapshots", () => {
  it("has a representative set of programs", () => {
    expect(names).toEqual(Object.keys(FIRST_CODE).sort());
  });

  describe.each(languages)("lang %s", (lang) => {
    it.each(names.map((name) => [name]))("%s", async (name) => {
      const source = readFileSync(`${directory}/${name}.vx`, "utf8");
      const result = await run(source, {
        file: `${name}.vx`,
        lang,
        output: createBufferOutput(),
      });
      expect(result.errors[0]?.code).toBe(FIRST_CODE[name]);
      const text = `${formatErrors(result.errors, source, { lang })}\n`;
      await expect(text).toMatchFileSnapshot(`${directory}/${name}.${lang}.txt`);
    });
  });
});
