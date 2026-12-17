# Protocolo de engenharia e plano de fases

Este documento fixa **como** se trabalha no projeto Vortex. Aplica-se a todas as fases.

## 1. Integridade da implementação

- Nunca se afirma que os testes passaram sem os ter executado num ambiente com acesso ao projeto.
  Se não for possível executar comandos, indica-se claramente que **não foram executados** e
  fornecem-se os comandos necessários.
- Não se inventam resultados, ficheiros existentes, saídas de terminal nem funcionalidades concluídas.
- Sem _stubs_ nem dados simulados a fingir funcionalidade terminada. O que pertence a uma fase futura
  fica documentado como **planeado**.
- Antes de substituir um ficheiro de uma fase anterior, consideram-se as suas dependências e as
  alterações já feitas.

## 2. Contratos técnicos

Antes de implementar cada componente complexo (lexer, parser, resolver, interpretador, módulos,
sandbox, CLI, playground) escreve-se, na descrição da fase e nos comentários TSDoc do módulo:

1. responsabilidade e limites;
2. tipos de entrada e saída;
3. erros que pode produzir;
4. dependências permitidas;
5. invariantes que têm de ser sempre respeitados;
6. testes unitários e de integração que demonstram o funcionamento.

As interfaces públicas mantêm-se estáveis. Uma alteração incompatível é justificada, e os
componentes e testes afetados são atualizados **na mesma fase**.

### Regras de dependência entre pacotes

| Pacote            | Pode depender de                | Não pode                                         |
| ----------------- | ------------------------------- | ------------------------------------------------ |
| `packages/core`   | nada em _runtime_               | DOM, Node, `console`, `process`, `eval`, rede    |
| `packages/cli`    | `core`, APIs Node               | duplicar lógica do `core`                        |
| `apps/playground` | `core`, React, Tailwind, Lucide | importar ficheiros internos de `core` (só a API) |

Estas regras são verificadas por ESLint (`no-restricted-globals`, `no-eval`, `no-new-func`,
`no-console`) para o código em `packages/core/src`.

## 3. Especificação formal

A gramática (EBNF), a semântica e o comportamento perante erros estão em [`spec.md`](./spec.md).
Nenhuma funcionalidade é introduzida em silêncio: toda a decisão fica registada na secção 11 desse
ficheiro **antes** de se depender dela.

## 4. Testes e regressões

Em cada fase:

- testes positivos, negativos e de casos-limite;
- executam-se os testes da fase e os de regressão relevantes (`npm test` corre tudo);
- a cobertura **nunca é reduzida** para fazer passar testes; mínimo de 90 % (linhas, funções,
  ramos e instruções) no `core`, medido por `@vitest/coverage-v8` e imposto por `thresholds`;
- TypeScript `strict`, ESLint e Prettier têm de continuar válidos (`npm run validate`);
- regressões corrigem-se antes de declarar a fase concluída;
- cobertura de linhas não é garantia de correção: por isso existem também os programas de
  conformidade (`tests/conformance/*.vx` com saída esperada em `*.out`, a partir da Fase 3).

## 5. Método de entrega por fase

1. Objetivo e decisões técnicas (até 5 linhas de decisões não óbvias).
2. Diagrama ou explicação do fluxo de componentes, quando útil.
3. Árvore dos ficheiros criados ou alterados.
4. Conteúdo completo de cada ficheiro novo ou alterado.
5. Testes implementados e resultados **reais**, ou indicação explícita de que não foram executados.
6. Comandos exatos para instalar, executar e validar.
7. Problemas conhecidos e critérios de conclusão.
8. Explicação pedagógica dos conceitos mais importantes.

Não se avança para a fase seguinte sem a autorização explícita ("próxima fase").

## 6. Critério de conclusão

Uma fase só está concluída quando os critérios de aceitação são cumpridos, os ficheiros são
coerentes com a arquitetura e não existem erros conhecidos que bloqueiem a fase. Contradições da
especificação são apresentadas, resolvidas com a solução mais simples e consistente e registadas
em `spec.md` §11 antes de serem usadas noutras fases.

## 7. Critérios de qualidade globais

- Cobertura ≥ 90 % no `core`; cada fase entrega os seus testes.
- Programas de conformidade em `tests/conformance/*.vx` com `*.out`, executados em CI.
- _Benchmark_ simples (`fibonacci(25)` recursivo) para registar a performance base.
- Mensagens de erro sempre com linha, coluna e excerto; nunca um _stack trace_ interno do TypeScript.
- Nenhuma dependência de _runtime_ no `core`.

## 8. Fases e critérios de aceitação

| Fase | Entrega                       | Critério de aceitação (resumo)                                                                                        | Estado    |
| ---: | ----------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------- |
|    0 | Fundações                     | `npm run validate` passa (format, lint, typecheck, testes com cobertura, build); CI definida; spec e licença          | concluída |
|    1 | Lexer                         | Tokens com posição, aliases PT/EN (com e sem acentos), strings com escapes e interpolação, comentários, erros léxicos | concluída |
|    2 | AST + Parser                  | Descida recursiva + Pratt, todas as instruções, recuperação de erros, `AstPrinter`; testes de precedência e erros     | concluída |
|    3 | Resolver + interpretador base | Variáveis, constantes, operadores, condições, ciclos, `mostrar`; primeiros programas de conformidade                  | concluída |
|    4 | Funções                       | Closures, recursão, parâmetros por omissão, aridade, _stack trace_                                                    | concluída |
|    5 | Erros polidos                 | Excerto com cursor, hints, "Querias dizer…?", `lang` pt/en, _snapshot tests_                                          | concluída |
|    6 | Listas, mapas e stdlib        | `matematica`, `texto`, `lista`, `tempo` com aliases, funções anónimas, `importar` da stdlib                           | concluída |
|    7 | Módulos de utilizador         | `importar`/`exportar`, `ModuleResolver`, cache, ciclos                                                                | concluída |
|    8 | Sandbox                       | Limites, _Worker_, cancelamento, programas hostis (loop infinito, recursão infinita, texto gigante)                   | concluída |
|    9 | CLI                           | `run`, `repl`, `check`, códigos de saída corretos, binário via `bin`                                                  | concluída |
|   10 | Playground React              | Editor, realce, consola, erros clicáveis, painéis de Tokens/AST, exemplos, partilha por URL, responsivo e acessível   | concluída |
|   11 | Lançamento                    | `examples/`, README completo, CONTRIBUTING, Pages, npm (opcional), tag v0.1.0                                         | concluída |

## 9. Comandos

```bash
npm ci                 # instala exatamente o que está no package-lock.json
npm run format:check   # Prettier (sem alterar ficheiros)
npm run lint           # ESLint (type-aware, strict)
npm run typecheck      # tsc --noEmit em todos os workspaces
npm run test:coverage  # Vitest + cobertura v8 com limiares de 90 %
npm run build          # compila packages/core para dist/
npm run validate       # todos os anteriores, por ordem
npm run e2e -w @vortex-lang/playground   # smoke test no Chromium (job `e2e` da CI; não faz parte do validate)
npm run bench          # compila o core e corre scripts/bench.mjs: fibonacci(25) recursivo
```

## 10. Benchmark de referência

Programa: `fibonacci(25)` recursivo (`scripts/bench.mjs`), 728 358 passos. O _script_ corre sobre o
`dist/` compilado (`npm run bench` compila o `core` primeiro), faz 12 execuções de `run()` e
descarta as 2 primeiras (aquecimento do motor JavaScript).

Medições **indicativas** (dependem da máquina; uma regressão grande entre fases deve ser investigada):

| Quando                                | Ambiente                         |      Mediana |       Mínimo | 1.ª execução |
| ------------------------------------- | -------------------------------- | -----------: | -----------: | -----------: |
| Fase 4 (medição original)             | Node 22, fora do Vitest          |      ≈ 58 ms |      ≈ 57 ms |      ≈ 96 ms |
| Fecho da Fase 4 (`bench.mjs`)         | Node 22.22, contentor            |      ≈ 78 ms |      ≈ 75 ms |     ≈ 141 ms |
| Fecho da Fase 5 (A/B na mesma sessão) | Node 22.22, contentor mais lento |     ≈ 120 ms | ≈ 103–115 ms |     ≈ 163 ms |
| Fecho da Fase 6 (A/B na mesma sessão) | Node 22.22, contentor            | ≈ 108–116 ms |     ≈ 100 ms |     ≈ 160 ms |
| Fecho da Fase 7 (A/B, 4 pares)        | Node 22.22, contentor            |   ≈ 77–83 ms |            — |            — |

Na mesma sessão, a Fase 6 deu ≈ 76–98 ms (o ruído entre execuções é do mesmo tamanho que a
diferença) e a Fase 7 ≈ 77–83 ms.

As linhas **não são comparáveis entre si** (máquinas e carga diferentes, e a primeira foi
medida com um _script_ ad hoc). A partir da Fase 6 compara-se sempre com `npm run bench` na mesma
máquina, antes e depois da alteração.

## 11. Decisões de tooling

- **Benchmark fora do Vitest.** O Vitest 5 já não exporta `bench` (`import { bench } from "vitest"`
  falha no `tsc` e `vitest bench` falha ao executar o ficheiro). Em vez de depender de uma API
  experimental, o benchmark é um _script_ Node sem dependências (`scripts/bench.mjs`) sobre o
  `dist/`. O ficheiro `tests/bench/fibonacci.bench.ts` foi removido.
- **`switch-exhaustiveness-check` com `considerDefaultExhaustiveForUnions`.** Um `switch` sobre
  uniões grandes (`TokenType`, com ~50 membros) com `default` explícito é intencional ("qualquer
  outro token"); listar todos os membros só acrescenta ruído. A regra continua em `error` e
  continua a exigir todos os membros quando **não** há `default`. Onde a união é pequena e fechada
  (tipos de instrução da AST em `resolver.ts` e `interpreter.ts`), os `switch` listam todos os
  casos, para que uma nova instrução (por exemplo na Fase 7) force a atualização desses sítios.
- **Visitor sem parâmetros inúteis.** Os métodos que não usam o nó (`visitNullLiteral`, etc.)
  omitem o parâmetro em vez de usar `_node`; o TypeScript aceita menos parâmetros ao implementar
  a interface.
- **Snapshots de diagnósticos como ficheiros.** `tests/errors/<nome>.vx` tem a saída esperada em
  `<nome>.pt.txt` e `<nome>.en.txt` (`toMatchFileSnapshot`). Em CI (`CI=1`) um snapshot em falta
  **falha** em vez de ser escrito. Depois de uma mudança intencional de texto ou de layout, revê o
  diff e corre `npm test -- -u`. Cada programa declara no teste o código do **primeiro** erro, para
  que um erro de escrita no `.vx` não congele um snapshot errado.
- **Catálogo de códigos de erro.** `tests/error-catalog.test.ts` lê as tabelas de mensagens e exige
  um programa por código (ou uma justificação explícita em `UNREACHABLE`). Um código novo sem teste
  faz o catálogo falhar.
- **A profundidade de recursão também se mede.** A Fase 6 acrescentou `NativeContext.call`, e a
  primeira versão fazia o `visitCall` passar por um método comum `callValue`. Esse frame extra
  por chamada baixou a recursão máxima antes do `limit_native_stack` de 782 para 669 níveis e fez
  falhar o teste "recursão até ao `maxCallDepth` por omissão" (500) sob o Vitest, onde a pilha
  é mais curta. O `visitCall` despacha agora diretamente e só as nativas usam `callValue`:
  797 níveis (script de medição: recursão `f(n) = 1 + f(n - 1)` com `maxCallDepth` enorme). Antes
  de acrescentar camadas ao caminho de chamada, mede a profundidade e o `bench`.
- **A Fase 7 também mexeu no caminho de chamadas.** Para localizar erros no ficheiro certo, o
  `callUser` troca o `site` (ficheiro) ao entrar e sair de uma função. A primeira versão guardava o
  ambiente e o `site` anteriores em dois locais do `callUser` e baixou a recursão máxima de 794 para
  762 níveis (e o `bench` subiu uns 5–15 %). A versão final guarda o ambiente e o `site` do chamador
  **na própria frame** (`ActiveCall`) e restaura-os em `leaveCall()`: 799–837 níveis contra 764–794
  da Fase 6 medidos na mesma sessão, e tempo igual dentro do ruído. Moral: contar locais também conta.
- **Carga assíncrona, execução síncrona.** Toda a E/S de módulos acontece em `modules/loader.ts`
  antes de executar; o interpretador continua síncrono e o `core` sem dependências de Node.
- **Programas de vários ficheiros nos testes.** `tests/conformance-modules/<nome>/` (um projeto
  virtual com `main.vx`, módulos e `expected.out` escrito à mão) e `tests/errors-modules/<nome>/`
  (diagnósticos em `main.pt.txt`/`main.en.txt`, mesmas regras de snapshot que `tests/errors/`).
- **Testes que dependem da velocidade da máquina.** O teste do catálogo de `limit_steps` corria
  `enquanto verdadeiro { }` com os 5 M passos por omissão, duas vezes: ≈ 1,2 s sozinho mas 5,8 s
  dentro do `validate` com cobertura, acima do _timeout_ de 5 s do Vitest. Passou no fecho da Fase 7
  por pouca margem e falhou ao reabrir o projeto. Corrigido na raiz: esse teste e o de módulos
  passam `maxSteps: 1000` (o que testam é o código e a renderização do erro) e o `vitest.config.ts`
  tem `testTimeout: 30_000`. Só os testes que fixam o **valor por omissão** usam os 5 M passos.
- **`import.meta.dirname` num `vitest.config.ts` aponta para `node_modules/.vite-temp`** (onde o Vite
  compila a configuração), não para a raiz do projeto: o alias do `core` com esse caminho falhava
  com "Cannot find package". Usa-se um caminho relativo à raiz (`"/packages/core/src/index.ts"`).
- **Pacotes que usam o `core`:** os testes e o `typecheck` leem as fontes do `core` (alias do Vitest
  e `paths` no `tsconfig.json` do pacote), por isso não dependem de um `build` prévio; o `build` do
  `sandbox` usa o `dist` do `core`, e o `npm run build` corre os _workspaces_ por ordem alfabética
  (`core` antes de `sandbox`). **Na Fase 9, `cli` ficaria antes de `core`, por isso o `package.json` lista os
  _workspaces_ explicitamente (`core`, `sandbox`, `cli`) por ordem de dependência.**
- **O Worker dos testes de integração** é um _bundle_ (Vite, com o `core` incluído) construído por
  `packages/sandbox/tests/global-setup.ts` para `.worker-build/` (ignorado pelo git, Prettier e
  ESLint). O artefacto de produção (`dist/node-worker.js`, que importa `@vortex-lang/core` pelo
  nome) foi verificado à parte: arranque ≈ 120 ms, ≈ 3591 frames de pilha, `timeout` correto.
- **Cobertura:** `packages/sandbox/src` entra na medição (exceto `node-worker.ts` e
  `web-worker.ts`, que só correm dentro de um _Worker_ e que os testes de integração exercitam).
- **Playground (Fase 10).** Resolve `core` e `sandbox` pelas fontes (`sourceAliases` em
  `apps/playground/vite.config.ts`, `paths` no `tsconfig.json` e alias no `vitest.config.ts` da raiz:
  os três têm de ficar em sincronia). O _smoke test_ de browser (`apps/playground/e2e/smoke.mjs`)
  usa Playwright (`devDependency` com versão exata, D-80), corre no _job_ `e2e` da CI e **não** corre no `validate`, que continua sem browser; os testes de unidade e de
  componentes (jsdom) correm no `validate`.
- **`sideEffects` do sandbox.** Com `"sideEffects": false` o _bundler_ descartava o `import` só por
  efeito de `web-worker` e o _Worker_ saía vazio (0 kB). O _worker_ chama agora `serveWebWorker(self)`
  explicitamente e o `package.json` lista os dois ficheiros de _worker_ em `sideEffects`.
- **`vite` ^8.4.4.** O `npm audit` apontava vulnerabilidades (incluindo execução remota no servidor de
  desenvolvimento do Vite 8.3.x); `npm audit fix` subiu o Vite e o `package-lock.json` foi regenerado.
- **Sem cache de módulos do Vitest.** O Vitest 5 guarda em `node_modules/.vitest-cache` o resultado das
  transformações, e a chave é o ficheiro importador, não os ficheiros que um `import.meta.glob`
  encontra. Ao acrescentar um exemplo em `examples/`, `examples-list.test.ts` continuava a ver a lista
  antiga (9 em vez de 17) com `test:coverage` até o cache ser apagado, e por isso `npm run validate`
  falhava só em máquinas que já o tinham corrido. `fsModuleCache: false` no `vitest.config.ts` evita-o,
  à custa de arrancar uns segundos mais devagar.
