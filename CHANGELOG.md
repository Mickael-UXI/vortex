# Registo de alterações

Formato inspirado em [Keep a Changelog](https://keepachangelog.com/pt-PT/1.1.0/);
a versão segue [SemVer](https://semver.org/lang/pt-BR/).

## [Por lançar]

- CI também em Windows (D-76).
- Teste de robustez com 1500 programas gerados (D-77).
- Playground: o programa fica guardado no browser entre visitas (D-78) e podes descarregar o ficheiro ativo e abrir ficheiros `.vx` (D-79).
- CI: o teste de browser (Playwright, Chromium) corre num _job_ próprio (D-80).
- Parser: uma chave de mapa sem aspas dá um só erro, em vez de um erro verdadeiro e outro falso (D-81).
- Dicas em português com tratamento por "tu" (`Dá`, `põe-no`, `usa`).

## [0.1.0]

Primeira versão. A etiqueta `v0.1.0` é criada manualmente (D-73) e os pacotes não são publicados no
npm (D-72).

### Linguagem (`@vortex-lang/core`)

- Sintaxe em português com aliases em inglês (e mistura dos dois idiomas), com e sem acentos.
- Variáveis, constantes, operadores, condições, ciclos (`enquanto`, `para … em`), `parar` e `continuar`.
- Funções com _closures_, recursão, parâmetros por omissão, funções anónimas e _stack trace_.
- Listas, mapas, textos com interpolação e escapes.
- Biblioteca padrão: `matematica`, `texto`, `lista` e `tempo`, com aliases em inglês.
- Módulos de utilizador (`importar`/`exportar`) através de um `ModuleResolver` injetado.
- Erros com linha, coluna, excerto, cursor, sugestões "Querias dizer…?" e mensagens em pt/en.
- API: `tokenize`, `parse`, `check`, `checkModules`, `run`, `formatError`/`formatErrors`.
- Limites de passos, recursão, saída e tamanho de coleções.

### Sandbox (`@vortex-lang/sandbox`)

- Execução num _Worker_ por programa (Node e browser) com _timeout_, cancelamento e saída em
  _streaming_.

### CLI (`@vortex-lang/cli`)

- `vortex run`, `vortex check` e `vortex repl`; `--lang pt|en`; códigos de saída `0`, `1` e `2`.

### Playground (`apps/playground`)

- Editor com realce, consola em _streaming_, execução com cancelamento, erros clicáveis, vistas de
  Tokens e AST, vários ficheiros, exemplos, língua e tema, partilha por URL e layout responsivo e
  acessível (teclado, 360 px).

### Ferramentas

- CI em Node 22 com `CI=1`; _deploy_ do playground para o GitHub Pages.
- README com todos os blocos Vortex executados por testes.
