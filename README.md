# Vortex

Uma linguagem de programação simples, com **sintaxe em português** e **aliases em inglês**.
Interpretador _tree-walking_ escrito à mão em TypeScript, sem bibliotecas de parsing.

> **Estado: v0.1.0.** Já existem `tokenize()`, `parse()`, `check()`, `checkModules()` e `run()`:
> variáveis, constantes, operadores, condições, ciclos, listas, mapas, **funções** (_closures_,
> recursão, parâmetros por omissão, funções anónimas, _stack trace_), erros com excerto e cursor,
> os módulos `matematica`, `texto`, `lista` e `tempo` (com aliases em inglês), **módulos de utilizador**
> (`importar`/`exportar` através de um `ModuleResolver` injetado), um **sandbox**
> (`@vortex-lang/sandbox`) com _timeout_, cancelamento e saída em _streaming_, uma **CLI**
> (`vortex run`, `check`, `repl`) e um **playground** React (`apps/playground`). A v0.1.0 não é
> publicada no npm (D-72). Ver [`CHANGELOG.md`](CHANGELOG.md).

**Experimenta já no browser: [mickael-uxi.github.io/vortex](https://mickael-uxi.github.io/vortex/)**
(editor, execução com cancelamento, erros clicáveis, Tokens e AST, e ligações de partilha; não precisas
de instalar nada).

## Programa-alvo

```vortex
importar { raiz } de "matematica"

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
```

O mesmo programa funciona com palavras-chave em inglês (`import`, `from`, `const`, `let`, `fn`, `for`,
`in`, `if`, `return`, `while`, `continue`, `print`), e os dois idiomas podem ser misturados no mesmo
ficheiro:

```vortex
const name = "World"
let counter = 0

fn greet(who, times = 1) {
  for i in range(0, times) {
    print("Hello, {who}!")
  }
}

greet(name, 2)
while counter < 3 {
  counter = counter + 1
  if counter == 2 { continue }
  print("round", counter)
}
```

## Biblioteca padrão e funções anónimas

Os nomes simples de `importar` são módulos da biblioteca padrão. As funções passam-se como valores,
por nome ou como expressão `função(x) { … }`:

```vortex
importar "lista" como l

constante notas = [14, 9, 17, 11]
constante aprovadas = l.filtrar(notas, função(n) { retornar n >= 10 })

mostrar(l.ordenar(aprovadas))                                        // [11, 14, 17]
mostrar(l.reduzir(aprovadas, função(soma, n) { retornar soma + n }, 0)) // 42
```

`matematica.aleatorio()` e `tempo.agora()` só lêem as fontes que o programa anfitrião injeta
(`random` e `clock` em `run`), por isso são testáveis.

## Módulos de utilizador

```vortex
// geometria.vx
exportar constante PI_APROX = 3.14
exportar função area_retangulo(a, b) { retornar a * b }
```

```vortex
// main.vx
importar "./geometria" como g
importar { area_retangulo } de "./geometria"
mostrar(g.PI_APROX)
mostrar(area_retangulo(3, 4))
```

O `core` nunca lê ficheiros: o anfitrião injeta um `ModuleResolver`. Para testes e para o
playground há um resolver em memória:

```ts
import { createBufferOutput, createMemoryResolver, formatErrors, run } from "@vortex-lang/core";

const files = { "main.vx": source, "geometria.vx": geometria };
const result = await run(source, {
  file: "main.vx",
  resolver: createMemoryResolver(files),
  output: createBufferOutput(),
});
if (!result.ok) {
  console.error(formatErrors(result.errors, result.sources)); // excerto do ficheiro certo
}
```

Todos os ficheiros são lidos e verificados antes de executar. Um módulo executa uma só vez, as
exportações são um instantâneo e as dependências circulares dão
`Dependência circular: a.vx → b.vx → a.vx` (ver `docs/spec.md` §6).

## Linha de comandos

```bash
npm run build                      # compila o core e a CLI
node packages/cli/dist/bin.js run exemplo.vx
node packages/cli/dist/bin.js check exemplo.vx outro.vx
node packages/cli/dist/bin.js repl
```

O campo `bin` do pacote `@vortex-lang/cli` declara o comando `vortex` (a v0.1.0 não é publicada no npm: ver
[`CONTRIBUTING.md`](CONTRIBUTING.md) e D-72). `run` executa, `check` verifica sem executar (segue as importações de ficheiros) e `repl` abre uma
sessão interativa; `--lang en` muda a língua das mensagens. Códigos de saída: `0` sucesso, `1` erro no
programa, `2` uso incorreto ou ficheiro ilegível. O REPL mantém o estado entre linhas e continua em
instruções incompletas (ver `docs/spec.md` §9.3).

## Executar programas hostis com segurança

O `core` limita passos, recursão, saída e o tamanho de cada lista ou texto, mas um ciclo pesado
pode demorar e a memória total não é limitada. O pacote `@vortex-lang/sandbox` corre cada programa
num _Worker_ próprio, que o _host_ pode **terminar** a qualquer momento:

```ts
import { createSandbox } from "@vortex-lang/sandbox";
import { createNodeWorkerFactory } from "@vortex-lang/sandbox/node";

const sandbox = createSandbox(createNodeWorkerFactory());
const run = sandbox.run({
  source,
  timeoutMs: 2000,
  onOutput: (text) => process.stdout.write(text),
});
// run.cancel() termina o Worker mesmo no meio de um ciclo infinito
const result = await run.result;
// result.status: "done" | "timeout" | "cancelled" | "out_of_memory" | "crashed"
```

No browser usa-se `@vortex-lang/sandbox/web` (ver `docs/spec.md` §9.2). Num browser só valem o
limite de cada coleção e o _timeout_: não há como limitar a memória total de um _Worker_.

## Erros com excerto e cursor

Todos os erros têm linha, coluna e tamanho; `formatError` desenha-os com o excerto do código, em
português (por omissão) ou inglês. Este programa (`exemplo.vx`) falha:

```vortex erro
variável contador = 1
mostrar(contadro)
```

e o diagnóstico é:

```text
Erro semântico em exemplo.vx:2:9
  2 | mostrar(contadro)
              ^^^^^^^^
'contadro' não foi declarado.
Dica: Querias dizer 'contador'?
```

```ts
import { createBufferOutput, formatErrors, run } from "@vortex-lang/core";

const result = await run(source, { file: "exemplo.vx", output: createBufferOutput() });
if (!result.ok) {
  console.error(formatErrors(result.errors, source));
}
```

## Estrutura

```
packages/core    lexer, parser, resolver, interpretador, stdlib (sem dependências de runtime)
packages/sandbox execução isolada em Worker: timeout, cancelamento, streaming (Node e browser)
packages/cli     comando `vortex`: run, check e repl (sem dependências além do core)
apps/playground  playground React: editor, execução em Worker, erros clicáveis, Tokens/AST, partilha por URL
examples/       programas de exemplo com saída esperada (testados)
docs/           especificação e protocolo de engenharia
```

## Desenvolvimento

Requer Node.js >= 22.12.

```bash
npm ci
npm run validate   # format, lint, typecheck, testes com cobertura e build
npm run dev -w @vortex-lang/playground   # playground em modo de desenvolvimento
npm run bench      # fibonacci(25) recursivo (ver docs/engineering.md §10)
```

## Documentação

- [`docs/spec.md`](docs/spec.md): especificação da linguagem (gramática EBNF, semântica, erros, decisões).
- [`docs/engineering.md`](docs/engineering.md): protocolo de engenharia, fases e critérios de aceitação.
- [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md) e [`CHANGELOG.md`](CHANGELOG.md).

## Licença

[MIT](LICENSE)
