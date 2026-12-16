import { describe, expect, it } from "vitest";
import { lexOk } from "./helpers.js";

const PORTUGUESE = `importar { raiz } de "matematica"

constante nome = "Mundo"
variável contador = 0

função saudar(quem, vezes = 1) {
  para i em intervalo(0, vezes) {
    mostrar("Olá, " + quem + "!")
  }
}

função fatorial(n) {
  se n <= 1 { retornar 1 }
  retornar n * fatorial(n - 1)
}

saudar(nome, 2)
mostrar(fatorial(5))              // 120
mostrar(raiz(16))                 // 4

enquanto contador < 3 {
  contador = contador + 1
  se contador == 2 { continuar }
  mostrar(contador)
}
`;

const ENGLISH = `import { raiz } from "matematica"

const nome = "Mundo"
let contador = 0

fn saudar(quem, vezes = 1) {
  for i in intervalo(0, vezes) {
    print("Olá, " + quem + "!")
  }
}

function fatorial(n) {
  if n <= 1 { return 1 }
  return n * fatorial(n - 1)
}

saudar(nome, 2)
print(fatorial(5))                // 120
print(raiz(16))                   // 4

while contador < 3 {
  contador = contador + 1
  if contador == 2 { continue }
  print(contador)
}
`;

const shape = (source: string): string[] =>
  lexOk(source).map((token) => `${token.type}@${token.span.line}`);

describe("spec target example", () => {
  it("lexes without errors", () => {
    expect(lexOk(PORTUGUESE).at(-1)?.type).toBe("EOF");
  });

  it("produces the same token types and lines in Portuguese and English", () => {
    expect(shape(ENGLISH)).toEqual(shape(PORTUGUESE));
  });

  it("treats mostrar and print as plain identifiers", () => {
    const names = lexOk(PORTUGUESE)
      .concat(lexOk(ENGLISH))
      .filter((token) => token.type === "IDENTIFIER")
      .map((token) => token.lexeme);
    expect(names).toContain("mostrar");
    expect(names).toContain("print");
  });
});
