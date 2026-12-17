# Contribuir para a Vortex

Obrigado por quereres ajudar. Este ficheiro diz como preparar o projeto, o que tem de passar antes de
abrires um _pull request_ e onde estão as regras que a implementação segue.

## Preparar o ambiente

Precisas de Node.js >= 22.12 e npm.

```bash
npm ci
npm run validate
```

`npm run validate` corre, por ordem, `format:check`, `lint`, `typecheck`, os testes com cobertura e o
`build` de todos os pacotes (incluindo o playground). Tem de terminar com código `0` antes de
qualquer _pull request_. Em CI define `CI=1` (no PowerShell: `$env:CI=1`): um _snapshot_ em falta falha
em vez de ser escrito.

## Estrutura

| Caminho            | O que é                                                             |
| ------------------ | ------------------------------------------------------------------- |
| `packages/core`    | lexer, parser, resolver, interpretador e biblioteca padrão          |
| `packages/sandbox` | execução isolada em _Worker_ (Node e browser)                       |
| `packages/cli`     | comando `vortex`: `run`, `check` e `repl`                           |
| `apps/playground`  | playground React (Vite + Tailwind)                                  |
| `examples/`        | programas de exemplo com a saída esperada (testados e usados na UI) |
| `docs/`            | especificação da linguagem (`spec.md`) e protocolo de engenharia    |

## Regras

- **A especificação manda.** `docs/spec.md` define a linguagem; uma decisão que não esteja lá não faz
  parte dela. Regista a decisão (nova linha `D-nn` no §11) **antes** de depender dela no código.
- **Sem bibliotecas de parsing.** O lexer, o parser e o interpretador são escritos à mão. As
  dependências são só de ferramentas (e as do playground, justificadas em `docs/engineering.md`).
- **Testa tudo o que mudas.** Os limiares de cobertura (90 %) não se baixam, as regras do ESLint não se
  desligam, e os testes e _snapshots_ não se apagam nem se reescrevem para passar. Depois de uma mudança
  intencional de mensagens, revê o diff e corre `npm test -- -u`.
- **Idiomas.** Documentação e mensagens para o utilizador em português (pt-PT, tratamento por "tu");
  código, identificadores e comentários de código em inglês.
- **O caminho de chamadas do interpretador é sensível.** Antes e depois de lhe mexeres, mede
  `npm run bench` e a profundidade de recursão (ver `docs/engineering.md` §10 e §11).
- **Scripts portáveis.** Têm de funcionar em Linux, macOS e Windows: nada de `VAR=1 comando` nem de
  `rm -rf` nos `scripts` do `package.json`.
- **Exemplos.** Para acrescentar um exemplo ao playground, cria `examples/NN-nome.vx` (primeira linha:
  `// Título`) e `examples/NN-nome.out` com a saída escrita à mão; `packages/core/tests/examples.test.ts`
  corre-o. Um projeto de vários ficheiros é uma pasta com `main.vx` e `expected.out`.
- **O README é testado.** Cada bloco ` ```vortex ` do `README.md` é executado por
  `packages/core/tests/readme.test.ts`; se acrescentares um, acrescenta a saída esperada nesse teste.

## Playground

```bash
npm run dev -w @vortex-lang/playground      # servidor de desenvolvimento
npm run build -w @vortex-lang/playground    # produção em apps/playground/dist
```

O teste de browser (`npm run e2e -w @vortex-lang/playground`) usa Playwright e corre na CI num _job_
próprio (D-80). Localmente precisa de `npm run build -w @vortex-lang/playground` antes e de um Chromium:
`npx playwright install chromium` (no Linux, `--with-deps`). Não faz parte do `npm run validate`.

## Versões e lançamento

A versão vive nos `package.json` e em `VERSION` (`packages/core/src/index.ts`); um teste garante que
coincidem. A v0.1.0 **não** é publicada no npm (D-72). Criar a etiqueta é um passo manual do autor:

```bash
git tag -a v0.1.0 -m "Vortex 0.1.0"
git push origin v0.1.0
```

## Reportar problemas

Abre um _issue_ com o programa mínimo que reproduz o problema, a saída esperada e a obtida.
Falhas de segurança: ver [`SECURITY.md`](SECURITY.md).
