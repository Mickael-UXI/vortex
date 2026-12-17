# Especificação da linguagem Vortex (v1, rascunho da Fase 0)

> **Estado (Fases 0 a 11 concluídas, v0.1.0):** esta especificação descreve a Vortex v1. Já implementado e
> testado: estrutura léxica (§2), gramática e AST (§3), valores e operadores (§4), semântica de
> âmbitos, ciclos e funções, incluindo funções anónimas (§5), módulos da **biblioteca padrão** e
> a stdlib completa (§6 e §7), **módulos de utilizador** (`importar`/`exportar` de ficheiros,
> `ModuleResolver`, D-45 a D-51), `VortexError` e a sua renderização (§8), limites de execução no
> `core` (§9, D-28 e D-34) e a API `tokenize`/`parse`/`check`/`checkModules`/`run`/`formatError`
> (§10.1) e o **sandbox em _Worker_** com _timeout_, cancelamento e saída em _streaming_
> (`packages/sandbox`, §9.2, D-52 a D-56). A **CLI** (`packages/cli`, §9.3, D-57 a D-62) está
> concluída (`npm run validate` verde). O **playground** (`apps/playground`, D-63 a D-71) está concluído, tal como o lançamento (Fase 11, D-72 a D-75). Cada fase implementa uma parte e só então a marca como concluída em
> `docs/engineering.md`.
> Qualquer decisão que não esteja escrita neste ficheiro **não faz parte da linguagem**.

Convenções: texto em português (pt-PT); código, identificadores e comentários de código em inglês.

## 1. Visão geral

- Extensão de ficheiro: `.vx`. Interpretador do tipo _tree-walking_, escrito à mão.
- Sintaxe em português com aliases em inglês; os dois idiomas podem ser misturados no mesmo ficheiro.
- Os aliases de palavras-chave são resolvidos **no lexer** (tabela única `KEYWORDS` → `TokenType`
  canónico). Parser, resolver e interpretador nunca sabem em que idioma foi escrito o código.
- O `core` é independente do _host_: sem DOM, sem Node, sem `eval`, sem `new Function`.

### Exemplo-alvo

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

O mesmo programa em inglês (`import`, `from`, `const`, `let`, `fn`, `for`, `in`, `if`, `return`,
`while`, `continue`, `print`) tem exatamente a mesma árvore sintática e o mesmo resultado.

## 2. Estrutura léxica

### 2.1 Codificação, linhas e colunas

- O código-fonte é texto Unicode (UTF-16 em JavaScript). **O texto-fonte não é normalizado**,
  para que as posições se mantenham exatas.
- `line` e `column` são **1-based**. `column` conta unidades de código UTF-16 (um tab conta 1;
  um emoji fora do BMP conta 2). Esta decisão é a mais simples e fica fixa na v1.
- Quebras de linha reconhecidas: `\n`, `\r\n` e `\r` (cada uma conta como uma só quebra).

### 2.2 Identificadores

```ebnf
identStart = Letter | "_" ;                       (* Unicode General Category L* *)
identPart  = identStart | Digit | Mark ;          (* Digit = Nd ; Mark = M* (acentos combinados) *)
identifier = identStart , { identPart } ;         (* e que não seja palavra-chave *)
```

- O _lexema_ de um identificador é normalizado para **NFC** antes de ser comparado ou guardado
  (`função` escrito com acento combinado é igual a `função` pré-composto). As posições no
  texto-fonte não mudam.
- Distinguem-se maiúsculas de minúsculas. Palavras-chave são sempre minúsculas.

### 2.3 Palavras-chave (tabela `KEYWORDS`)

Todas as grafias abaixo são reservadas e **não podem ser usadas como identificadores**.
A tolerância a acentos é **explícita**: só as grafias listadas são reconhecidas (não há
remoção genérica de diacríticos, que transformaria o identificador `sé` em `se`).

| `TokenType` canónico | Grafias aceites                                 |
| -------------------- | ----------------------------------------------- |
| `VAR`                | `variável`, `variavel`, `var`, `let`            |
| `CONST`              | `constante`, `const`                            |
| `FUNCTION`           | `função`, `funcao`, `fn`, `function`            |
| `RETURN`             | `retornar`, `return`                            |
| `IF`                 | `se`, `if`                                      |
| `ELSE`               | `senão`, `senao`, `else`                        |
| `WHILE`              | `enquanto`, `while`                             |
| `FOR`                | `para`, `for`                                   |
| `IN`                 | `em`, `in`                                      |
| `BREAK`              | `parar`, `break`                                |
| `CONTINUE`           | `continuar`, `continue`                         |
| `AND`                | `e`, `and`                                      |
| `OR`                 | `ou`, `or`                                      |
| `NOT`                | `não`, `nao`, `not`                             |
| `TRUE`               | `verdadeiro`, `true`                            |
| `FALSE`              | `falso`, `false`                                |
| `NULL`               | `nulo`, `null`                                  |
| `IMPORT`             | `importar`, `import`                            |
| `EXPORT`             | `exportar`, `export`                            |
| `FROM`               | `de`, `from`                                    |
| `AS`                 | `como`, `as` (**adicionada**, ver decisão D-01) |

- `senão se` / `else if` **não** é uma palavra-chave composta: são os dois tokens `ELSE` `IF`.
- Consequência assumida: nomes curtos como `e`, `de`, `em`, `se` ficam reservados em português.
- `mostrar` e `print` **não são palavras-chave** (decisão D-02): são funções nativas globais.

### 2.4 Números

```ebnf
number = digits , [ "." , digits ] ;
digits = Digit , { Digit } ;      (* apenas 0-9 ASCII *)
```

Sem sinal (o `-` é operador unário), sem expoente, sem separadores `_`, sem `.5` nem `5.`.
Um literal que não seja finito (ex.: 400 dígitos) é um `LexError` (`number_out_of_range`).

- `5.` produz `NUMBER` seguido de `DOT`, e `.5` produz `DOT` seguido de `NUMBER` (é o parser que
  rejeita estas sequências). `3.14.15` produz `3.14`, `.`, `15`.
- Letras ou `_` coladas ao número (`3abc`, `1_000`, `1e5`, `0x10`) são `LexError`
  (`number_followed_by_letters`); o erro cobre o número e as letras.
- Zeros à esquerda são aceites e ignorados (`007` vale `7`).

### 2.5 Texto (strings), escapes e interpolação

```ebnf
string        = '"' , { stringChar | escape | interpolation } , '"' ;
stringChar    = ? qualquer unidade de código exceto '"', "\", "{", CR, LF ? ;
escape        = "\" , ( "n" | "t" | "r" | '"' | "\" | "{" | "}" ) ;
interpolation = "{" , expression , "}" ;
```

- Aspas **duplas** apenas. Um texto **não pode conter quebras de linha literais**: usa-se `\n`
  (decisão D-07). Texto não terminado é `LexError`; escape desconhecido é `LexError`.
- **Interpolação:** `"Olá, {nome}!"` avalia `nome` e converte-o com as regras de `texto(x)`.
  A expressão pode ser arbitrária, incluindo textos aninhados: `"a {f("x")} b"`.
- **Escape de chaves:** `\{` produz `{` literal; `\}` produz `}` literal. Um `}` solto, fora de
  uma interpolação, também é aceite como `}` literal.
- `{}` (interpolação vazia) é um `ParseError` ("esperava uma expressão dentro de '{ }'").
- O lexer produz um único token `STRING` com a lista de partes (`texto` | `expressão`); as partes
  de expressão são sub-sequências de tokens que o parser analisa com a gramática normal.
  Cada parte de expressão termina com um token `EOF` posicionado na `}` de fecho, pelo que uma
  interpolação vazia tem exatamente um token (`EOF`). O texto vazio `""` tem **zero** partes e
  nunca existem partes de texto vazias.
- Um `STRING` com qualquer erro (escape inválido, interpolação por fechar, …) **não** é emitido;
  o lexer continua depois do erro para reportar os seguintes.
- Texto não terminado é sublinhado na **aspa de abertura** (comprimento 1), tal como um comentário
  de bloco não terminado é sublinhado no `/*` (comprimento 2).
- Dentro de uma interpolação não pode haver quebra de linha (nem comentário de bloco que a
  contenha): seria uma quebra dentro de um texto (D-07).

### 2.6 Comentários

- `// linha` até ao fim da linha. `/* bloco */` **não aninhado**; bloco não terminado é `LexError`.
- Um comentário de bloco que contenha quebra de linha conta como quebra de linha para as regras
  de fim de instrução (§2.8).

### 2.7 Pontuação e operadores

`( ) { } [ ] , ; : .` e `+ - * / % = == != < <= > >=`.
`!`, `&&` e `||` isolados **não existem** (usa-se `não`, `e`, `ou`): são `LexError` com sugestão.

### 2.8 Fim de instrução (regras exatas)

Estilo "Go simplificado". O lexer emite um token `NEWLINE` quando **todas** estas condições se cumprem:

1. há uma quebra de linha (ou comentário de bloco com quebra);
2. o último token significativo é _capaz de terminar uma instrução_: identificador, número, texto,
   `verdadeiro`, `falso`, `nulo`, `)`, `]`, `}`, `retornar`, `parar` ou `continuar`;
3. a profundidade de `(` e `[` é zero (dentro de parênteses/retos, as quebras são ignoradas).

Regras do parser:

- Um terminador é `;`, `NEWLINE`, ou a presença (sem consumir) de `}` ou fim de ficheiro.
- Instruções **simples** (declaração `variável`/`constante`, expressão, `retornar`, `parar`,
  `continuar`, `importar`) exigem terminador. Instruções **compostas** (`se`, `enquanto`, `para`,
  declaração de função, bloco) não o exigem.
- `;` extra é uma instrução vazia, permitida.
- `senão` pode estar na linha seguinte ao `}` do `se` (o parser ignora `NEWLINE` antes de `senão`).
- Dentro de literais de mapa o parser ignora `NEWLINE` à volta de elementos e vírgulas.
- Uma linha **não** continua por começar com `.` ou um operador: a continuação só é possível
  terminando a linha anterior com operador binário, `,` ou `(`/`[`/`{` (que não são terminadores).

### 2.9 Contrato do lexer (implementado na Fase 1)

```ts
function tokenize(source: string, options?: { file?: string; lang?: Lang }): TokenizeResult;
interface TokenizeResult {
  tokens: readonly Token[]; // termina sempre com exatamente um EOF de topo
  errors: readonly VortexError[]; // kind "LexError"; vários erros por execução
}
```

- **Nunca lança exceções**, para qualquer texto de entrada; entrada inválida é saltada e reportada.
- Função pura; sem dependências além da biblioteca ECMAScript padrão.
- Invariantes: spans por ordem crescente e dentro de `[0, source.length]`; todo `NUMBER` é finito;
  nunca há dois `NEWLINE` seguidos; `NEWLINE` nunca é o primeiro token.
- Um `NEWLINE` tem como lexema a própria quebra (`\n`, `\r\n`, `\r` ou o comentário de bloco).
- `Token` é uma união discriminada por `type`: `IDENTIFIER` tem `name` (NFC), `NUMBER` tem `value`,
  `STRING` tem `parts`. Palavras-chave mantêm em `lexeme` a grafia escrita pelo utilizador.
- Códigos de erro léxico (`VortexError.code`): `unexpected_character`, `unterminated_string`,
  `invalid_escape`, `unterminated_block_comment`, `number_followed_by_letters`,
  `number_out_of_range`, `bang_operator`, `logical_symbol`.
- Palavras de linha-única: `mostrar` e `print` saem como `IDENTIFIER` (D-02).

## 3. Gramática sintática (EBNF)

Notação ISO 14977 simplificada: `,` concatenação, `|` alternativa, `[ ]` opcional, `{ }` repetição,
`( )` agrupamento. Terminais em minúsculas entre aspas representam o `TokenType` canónico
(todas as grafias do §2.3). `terminator` é definido no §2.8.

```ebnf
program     = { ";" | NEWLINE } , { declaration } , EOF ;

declaration = exportDecl | varDecl | constDecl | funDecl | statement ;
exportDecl  = "exportar" , ( varDecl | constDecl | funDecl ) ;   (* só no nível superior *)

varDecl     = "variável" , identifier , [ "=" , expression ] , terminator ;
constDecl   = "constante" , identifier , "=" , expression , terminator ;
funDecl     = "função" , identifier , "(" , [ params ] , ")" , block ;
params      = param , { "," , param } , [ "," ] ;
param       = identifier , [ "=" , expression ] ;      (* obrigatórios antes dos opcionais *)

statement   = block | ifStmt | whileStmt | forStmt | returnStmt
            | breakStmt | continueStmt | importStmt | exprStmt ;
block       = "{" , { declaration } , "}" ;
ifStmt      = "se" , condition , block , [ { NEWLINE } , "senão" , ( ifStmt | block ) ] ;
whileStmt   = "enquanto" , condition , block ;
forStmt     = "para" , identifier , "em" , condition , block ;
returnStmt  = "retornar" , [ expression ] , terminator ;
breakStmt   = "parar" , terminator ;
continueStmt= "continuar" , terminator ;
importStmt  = "importar" , ( string , [ "como" , identifier ]
                           | "{" , identifier , { "," , identifier } , [ "," ] , "}" , "de" , string ) ,
              terminator ;
exprStmt    = expression , terminator ;               (* nunca começa por "{" *)

condition   = expression ;      (* com a restrição de §3.2: sem literal de mapa solto *)
```

### 3.1 Expressões e precedência

Da precedência **mais baixa** para a **mais alta**:

| Nível | Operadores                            | Associatividade |
| ----: | ------------------------------------- | --------------- |
|     1 | `=` (atribuição)                      | direita         |
|     2 | `ou`                                  | esquerda        |
|     3 | `e`                                   | esquerda        |
|     4 | `==` `!=`                             | esquerda        |
|     5 | `<` `<=` `>` `>=`                     | esquerda        |
|     6 | `+` `-`                               | esquerda        |
|     7 | `*` `/` `%`                           | esquerda        |
|     8 | `-` `não` (prefixos)                  | direita         |
|     9 | chamada `()`, índice `[]`, acesso `.` | esquerda        |
|    10 | primário                              | n/a             |

```ebnf
expression = assignment ;
assignment = logicOr , [ "=" , assignment ] ;   (* alvo validado: identificador, índice ou acesso *)
logicOr    = logicAnd , { "ou" , logicAnd } ;
logicAnd   = equality , { "e" , equality } ;
equality   = comparison , { ( "==" | "!=" ) , comparison } ;
comparison = term , { ( "<" | "<=" | ">" | ">=" ) , term } ;
term       = factor , { ( "+" | "-" ) , factor } ;
factor     = unary , { ( "*" | "/" | "%" ) , unary } ;
unary      = ( "-" | "não" ) , unary | postfix ;
postfix    = primary , { "(" , [ args ] , ")" | "[" , expression , "]" | "." , identifier } ;
args       = expression , { "," , expression } , [ "," ] ;
primary    = number | string | "verdadeiro" | "falso" | "nulo" | identifier
           | "(" , expression , ")" | list | map | funExpr ;
funExpr    = "função" , "(" , [ params ] , ")" , block ;       (* função anónima, D-40 *)
list       = "[" , [ expression , { "," , expression } , [ "," ] ] , "]" ;
map        = "{" , { NEWLINE } , [ mapEntry , { "," , { NEWLINE } , mapEntry } , [ "," ] , { NEWLINE } ] , "}" ;
mapEntry   = string , ":" , expression ;
```

Notas:

- Atribuição é **expressão** cujo valor é o valor atribuído e é aceite onde quer que se aceite uma
  expressão (D-18); um alvo inválido (`1 = 2`, `f() = 3`, `a + b = c`) é `ParseError`.
- `não a == b` lê-se `(não a) == b`, porque `não` tem precedência superior à igualdade (conforme
  a especificação inicial). Para negar uma comparação escreve-se `não (a == b)`.
- Comparações não encadeiam: `a < b < c` é `(a < b) < c` e falha em execução (booleano vs número).
- **Chaves de mapa** são sempre textos literais (`"chave"`). Não há atalho com identificador.

### 3.2 Ambiguidade `{` em condições (decisão D-05)

Em `condition` (depois de `se`, `enquanto` e de `para … em`), um `{` na posição de operando
**não** é um literal de mapa: abre o bloco. Para usar um mapa literal numa condição, põe-se entre
parênteses: `se ({ "a": 1 })["a"] == 1 { … }`. Uma instrução que começa por `{` é sempre um bloco.

### 3.3 Contrato do parser e da AST (implementado na Fase 2)

```ts
function parse(source: string, options?: { file?: string; lang?: Lang }): ParseResult;
function parseTokens(tokens: readonly Token[], options?: ParseOptions): ParseResult;
interface ParseResult {
  program: Program; // sempre presente
  errors: readonly VortexError[]; // vazio => árvore completa e válida
}
```

- **Nunca lança exceções**, para qualquer entrada. Só produz `VortexError` com `kind: "ParseError"`
  (e `LexError` quando a origem é `parse(source)`; ver D-19).
- Com `errors` não vazio, `program` é uma árvore **parcial** (só as instruções válidas) e **não deve
  ser executada**; serve para ferramentas (painel de AST do playground).
- Descida recursiva para instruções; _precedence climbing_ (Pratt) para operadores binários e
  lógicos (tabela em `parser/precedence.ts`); atribuição (direita) e pós-fixos têm métodos próprios.
- **Recuperação:** depois de um erro dentro de uma instrução, o parser salta tokens até logo
  depois de `;`/`NEWLINE`, ou até antes de `}` ou de uma palavra-chave de instrução. Chavetas
  abertas durante o salto são saltadas como um bloco (evita erros em cascata). Cada iteração
  consome pelo menos um token. Um erro com o mesmo `code` e a mesma posição só é reportado uma vez.
- **AST** (`parser/ast.ts`): união discriminada por `kind`, com `span` em todos os nós; os operadores
  são canónicos em inglês (`"and"`, `"or"`, `"not"`, `"=="`, …), por isso o resolver e o
  interpretador não sabem em que idioma o programa foi escrito. Nós de expressão: `NumberLiteral`,
  `StringLiteral` (partes `text` | `interpolation`), `BooleanLiteral`, `NullLiteral`, `Identifier`,
  `ListLiteral`, `MapLiteral`, `Unary`, `Binary`, `Logical`, `Assign`, `Call`, `Index`, `Member`.
  Nós de instrução: `VarDeclaration`, `ConstDeclaration`, `FunctionDeclaration`,
  `ExportDeclaration`, `Block`, `If`, `While`, `For`, `Return`, `Break`, `Continue`, `Import`,
  `ExpressionStatement`. `Program` é a raiz.
- Invariante: o `span` de cada filho está dentro do `span` do pai.
- `ExprVisitor<R>` / `StmtVisitor<R>` e `acceptExpr` / `acceptStmt` (despacho exaustivo);
  `AstPrinter` imprime S-expressions (ex.: `variável x = 1 + 2 * 3` → `(var x (+ 1 (* 2 3)))`).
- Códigos de erro de sintaxe (`VortexError.code`): `expected_expression`, `expected_token`,
  `expected_block`, `expected_name`, `keyword_as_identifier`, `expected_statement_end`,
  `invalid_assignment_target`, `required_after_optional`, `const_requires_initializer`,
  `empty_interpolation`, `unexpected_in_interpolation`, `export_not_declaration`,
  `export_not_top_level`, `import_target`, `import_interpolated`, `invalid_map_key`,
  `unexpected_else`.
- O parser **não** valida: duplicados (incluindo parâmetros repetidos), constantes, `retornar`/`parar`
  fora do lugar, nem `importar` fora do nível superior. Isso é do resolver (§5.2, Fase 3).

## 4. Valores e tipos

Tipos: `número` (double IEEE-754), `texto`, `booleano`, `nulo`, `lista`, `mapa`, `função`
(de utilizador ou nativa).

### 4.1 Truthiness

Só `falso` e `nulo` são falsos. `0`, `""`, `[]` e `{}` são **verdadeiros**.
`e` / `ou` fazem _short-circuit_ e **devolvem o operando** que decidiu o resultado
(`nulo ou 5` → `5`), não um booleano. `não x` devolve sempre booleano.

### 4.2 Números

- Invariante: um valor `número` é **sempre finito**. Qualquer operação que daria `NaN` ou
  `±Infinity` (overflow, `raiz(-1)`) é `RuntimeError` ("resultado numérico fora do intervalo").
- `-0` é normalizado para `0`.
- Divisão e resto por zero (`/`, `%`) são `RuntimeError` ("divisão por zero").
- `%` segue o resto de JavaScript (o sinal acompanha o dividendo).

### 4.3 Operadores e conversões (sem coerção implícita)

| Operador         | Operandos válidos            | Outro caso                                     |
| ---------------- | ---------------------------- | ---------------------------------------------- |
| `+`              | número+número, texto+texto   | `RuntimeError`; texto+número sugere `texto(x)` |
| `- * / %`        | número, número               | `RuntimeError`                                 |
| `-x`             | número                       | `RuntimeError`                                 |
| `< <= > >=`      | número,número ou texto,texto | `RuntimeError`                                 |
| `== !=`          | quaisquer (ver abaixo)       | nunca falha                                    |
| `não`, `e`, `ou` | quaisquer (truthiness)       | nunca falha                                    |

- Texto compara-se por ordem de unidades de código UTF-16.
- **Igualdade estrita:** tipos diferentes são sempre desiguais (`1 == "1"` é `falso`).
  `número`, `texto`, `booleano`, `nulo` comparam por valor; `lista`, `mapa` e `função` por
  **identidade** (mesma referência).

### 4.4 Indexação e acesso

- `lista[i]`: `i` tem de ser um número inteiro com `0 <= i < tamanho`. Fracionário, negativo
  (proibido na v1, mensagem própria) ou fora do intervalo é `RuntimeError`. Escrita `lista[i] = x`
  só em índices existentes (não cresce a lista; para isso há `adicionar`).
- `texto[i]`: mesmas regras, devolve um texto de 1 unidade de código; somente leitura.
- `mapa["k"]`: a chave tem de ser texto (senão `RuntimeError`); chave inexistente devolve `nulo`
  (decisão D-08). `mapa["k"] = v` cria ou substitui. Ordem de iteração = ordem de inserção.
- `x.nome`: em `mapa` equivale a `x["nome"]` (leitura e escrita); em namespace de módulo é leitura
  de um membro exportado (inexistente → `RuntimeError` `unknown_member` com sugestão "Querias
  dizer…?", sobre o nome do próprio erro; escrever → `RuntimeError` `namespace_readonly`; D-41).
  Noutros tipos é `RuntimeError`. Listas e textos **não têm métodos** na v1 (usa-se a stdlib).
- Chamar um valor que não é função é `RuntimeError`.

### 4.5 Representação em texto (`texto(x)`, `mostrar`, interpolação)

- número: como `Number#toString` do JavaScript, sem `-0` (ex.: `120`, `3.14`).
- texto: ele próprio (mas dentro de listas/mapas aparece entre aspas, com escapes).
- booleano/nulo: `verdadeiro`/`falso`/`nulo` com `lang: "pt"`; `true`/`false`/`null` com `lang: "en"`.
- lista: `[1, "a", verdadeiro]`; mapa: `{"k": 1}`; função: `<função nome>` / `<função nativa nome>` / `<função anónima>`; módulo: `<módulo nome>`.
- Estruturas cíclicas: representadas por `[...]` / `{...}` na profundidade repetida (sem recursão infinita).

## 5. Semântica

### 5.1 Âmbito e declarações

- Âmbito **léxico**, por bloco. `se`/`enquanto`/`para` têm corpo em bloco novo. Os parâmetros de uma
  função e o corpo partilham **o mesmo âmbito** (parâmetro e variável local com o mesmo nome = duplicado).
- Existe um âmbito exterior de _builtins_ (globais da stdlib). Declarar o mesmo nome num âmbito de
  utilizador **faz sombra** (não é duplicado); ver aviso sobre `importar "texto"` na §7.
- Variáveis `variável x` sem inicializador valem `nulo`. `constante` exige inicializador.
- A variável do `para` é nova em cada iteração (closures capturam o valor dessa iteração).
- Retorno sem valor ou fim de função sem `retornar` devolve `nulo`.

### 5.2 Erros detetados na análise estática (resolver, antes de executar)

- declaração duplicada no mesmo âmbito;
- atribuição a `constante` (os parâmetros de função são variáveis mutáveis);
- identificador não declarado em nenhum âmbito envolvente (com sugestão "Querias dizer X?");
- uso antes da declaração (regra de D-03);
- `retornar` fora de função; `parar`/`continuar` fora de ciclo (um ciclo interrompido por fronteira
  de função **não** conta: `parar` dentro de uma função declarada dentro de um ciclo é erro);
- `exportar` fora do nível superior; `importar` fora do nível superior.

### 5.3 Uso antes da declaração (decisão D-03)

- Referência no **mesmo corpo de função/bloco** a um nome declarado **mais abaixo** → `ResolveError`.
- Referência a partir do **corpo de uma função** a um nome do âmbito envolvente declarado depois da
  função é **permitida** (recursão mútua entre funções de topo). Se, em execução, o nome ainda não
  foi inicializado, é `RuntimeError` ("'x' usado antes de ser inicializado").
- Implementação: o resolver adia a análise do corpo das funções para o fim do bloco que as contém.

### 5.4 Funções

- Primeira classe; _closures_ por captura do ambiente; recursão. Uma **função anónima** é uma
  expressão, `função(x) { retornar x * 2 }` (D-40): mesmos parâmetros, valores por omissão, corpo e
  regras de _closure_ que uma declaração, mas sem nome e sem ligar nenhum nome. No início de uma
  instrução, `função (` começa uma expressão e `função nome` uma declaração. Nas mensagens e na
  `callStack` chama-se `<anónima>` (`<anonymous>` em `en`).
- Parâmetros com valor por omissão: avaliados **na chamada**, da esquerda para a direita, no âmbito
  da função (podem usar parâmetros anteriores). Obrigatórios não podem seguir opcionais (`ParseError`).
- Aridade validada em execução: com _n_ parâmetros e _m_ obrigatórios, receber menos de _m_ ou mais
  de _n_ argumentos é `RuntimeError` ("a função 'f' espera 1 a 2 argumentos mas recebeu 3").
- `RuntimeError` inclui _stack trace_ de chamadas (nome da função, linha, coluna do ponto de chamada);
  ver D-31. Declarar uma função cria um valor novo (identidade própria) que fecha sobre o ambiente
  onde a declaração é executada (D-32). Cada chamada cria um âmbito novo, partilhado por parâmetros
  e corpo; os valores por omissão avaliam-se nesse âmbito (D-33).

### 5.5 Ciclos

- `enquanto cond { }`: repete enquanto `cond` for verdadeira (truthiness).
- `para x em coleção { }`: `lista` → elementos (iteração sobre uma **cópia superficial**, mutar a lista
  no corpo não altera a iteração); `texto` → unidades de código; `mapa` → chaves em ordem de inserção.
  Outros tipos: `RuntimeError`. `intervalo(a, b, passo?)` devolve uma **lista** (v1).
- `parar` e `continuar` afetam o ciclo mais interno.

## 6. Módulos

- `importar "caminho"` (namespace), `importar "caminho" como m`, `importar { a, b } de "caminho"`,
  `exportar` antes de `variável`/`constante`/`função`.
- **Resolução:** o especificador é texto. Começa por `./`, `../` ou `/` → ficheiro de utilizador,
  resolvido por um `ModuleResolver` injetado (extensão `.vx` opcional). Nome simples (`"matematica"`)
  → módulo da stdlib (§7); se não existir é `ResolveError` (nomes simples nunca são ficheiros).
- `importar "x"` sem `como` liga um namespace com o último segmento do caminho sem extensão; se isso
  não for um identificador válido é `ResolveError` com a sugestão de usar `como`.
- **Execução (D-50):** o módulo carrega-se e analisa-se **antes** de qualquer execução (D-45), mas
  **executa** uma única vez, no ponto da primeira instrução `importar` que o alcança (cache por
  caminho canónico). Corre num âmbito próprio cujo pai é o global: os nomes do importador não lhe
  são visíveis. As exportações são um **instantâneo** dos valores no fim da execução do módulo
  (reatribuir uma `variável` exportada depois não afeta quem já importou; as funções continuam a
  ver o estado vivo do módulo). O namespace é **um só** por módulo: `a == b` quando ambos importam
  o mesmo ficheiro. Mostra-se como `<módulo caminho>` e `tipo()` devolve `modulo`/`module`.
  `exportar` no programa de entrada é aceite e ignorado.
- **Caminhos (D-49):** são POSIX (`/`). `./x` e `../x` são relativos ao diretório do importador
  (o `path` do módulo importador; para o programa de entrada, a opção `file`); `/x` parte da raiz
  do resolver; nunca se sobe acima da raiz. Tenta-se o caminho tal como está e depois com `.vx`.
- **Erros (todos `ResolveError`, localizados no ficheiro que contém o `importar`):**
  `module_not_found` (inexistente), `modules_unavailable` (sem `ModuleResolver`),
  `circular_import` (`Dependência circular: a.vx → b.vx → a.vx`, com a cadeia desde a primeira
  ocorrência do ficheiro repetido), `unknown_export` (nome que o módulo não exporta, com
  "Querias dizer…?" ou, se o nome existe sem `exportar`, a dica de o acrescentar). Erros léxicos,
  sintáticos e semânticos de qualquer ficheiro carregado reportam-se com o nome desse ficheiro;
  um ficheiro com erros de sintaxe não é seguido nem julgado nas suas exportações. Um erro de
  execução dentro de um módulo aponta para a linha desse módulo (D-47).
- **Orçamento único (D-48):** passos, profundidade de chamadas, saída e tamanho de coleções são
  partilhados por todos os módulos de uma execução.
- Um nome importado é imutável (D-25). `importar` só no nível superior (D-21).
- **Biblioteca padrão (D-41):** os nomes simples são os módulos `matematica`/`math`,
  `texto`/`text`, `lista`/`list`, `tempo`/`time`. O resolver rejeita um módulo que não existe
  (`unknown_module`) e membros que o módulo não tem (`unknown_export`).

```ts
// Contrato (Fase 7, D-49): injetado pelo host, o core nunca toca no sistema de ficheiros.
interface ModuleResolver {
  /** Resolve `specifier` relative to `importer`; returns null when the module does not exist. */
  resolve(specifier: string, importer: string): Promise<{ path: string; source: string } | null>;
}
```

`path` tem de ser **canónico** (o mesmo módulo dá sempre o mesmo `path`) porque é a chave da cache,
da deteção de ciclos e de `VortexError.file`. Uma exceção lançada pelo resolver (erro do host) **não**
vira `VortexError`: rejeita a promessa de `run`/`checkModules`. Um resultado que não seja `null` nem
`{ path: string não vazio; source: string }` rejeita com `TypeError`. O `core` traz
`createMemoryResolver(ficheiros)` (um `Map` ou registo caminho → texto) para testes e para o
playground, mais `normalizeModulePath`, `joinModulePath` e `moduleFileCandidates`.

## 7. Biblioteca padrão

Funções nativas são definidas por `NativeFunction { name, minArity, maxArity, call(ctx, args) }`
(Fase 6), para ser trivial adicionar novas. Uma função nativa que chama de volta uma função de
utilizador (`mapear`, `filtrar`, `reduzir`) fá-lo através de `ctx.call`, sujeita aos mesmos limites.
Não há `ler`, ficheiros nem rede na v1. Nomes sem acentos. Cada nome tem alias em inglês.

**Globais** (âmbito de builtins)

| PT                    | EN                | Comportamento                                                                                                                                                                       |
| --------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mostrar(...)`        | `print(...)`      | 0+ valores, separados por espaço, terminados em `\n`, via `Output` injetado                                                                                                         |
| `tipo(x)`             | `type(x)`         | `"numero"`, `"texto"`, `"booleano"`, `"nulo"`, `"lista"`, `"mapa"`, `"funcao"`, `"modulo"` (`pt`) / `number`, `text`, `boolean`, `null`, `list`, `map`, `function`, `module` (`en`) |
| `tamanho(x)`          | `length(x)`       | texto (unidades UTF-16), lista, mapa (nº de chaves); outro tipo → erro                                                                                                              |
| `texto(x)`            | `string(x)`       | representação do §4.5                                                                                                                                                               |
| `numero(x)`           | `number(x)`       | texto → número (sintaxe do §2.4, sinal e espaços laterais opcionais; inválido → `nulo`); número → ele próprio; outro → erro                                                         |
| `intervalo(a, b, p?)` | `range(a, b, p?)` | lista de `a` (inclusive) a `b` (exclusivo), passo `p` (por omissão 1); `p == 0` → erro; inteiros; sujeito ao limite de memória                                                      |

**`matematica` / `math`**: `raiz`/`sqrt`, `potencia`/`pow`, `absoluto`/`abs`, `arredondar`/`round`
(metade afastada do zero), `piso`/`floor`, `teto`/`ceil`, `minimo`/`min` e `maximo`/`max`
(1+ números), `aleatorio`/`random` (`[0, 1)`, fonte injetável para testes), constante `PI`.
Resultados não finitos → erro (§4.2).

**`texto` / `text`**: `maiusculas`/`upper`, `minusculas`/`lower`, `dividir`/`split(texto, sep)`
(separador `""` → unidades), `juntar`/`join(lista, sep?)` (lista só de textos; `sep` por omissão
`""`), `contem`/`contains(texto, parte)`, `substituir`/`replace(texto, de, para)` (todas as
ocorrências; `de` vazio → erro), `aparar`/`trim`. Detalhes da D-42.

**`lista` / `list`**: `adicionar`/`push` (muta, devolve `nulo`), `remover`/`remove` (muta por índice,
devolve o valor removido), `mapear`/`map`, `filtrar`/`filter`, `reduzir`/`reduce(lista, f, inicial)`,
`ordenar`/`sort` (devolve **nova** lista, estável, só números ou só textos), `inverter`/`reverse`
(devolve **nova** lista).

**`tempo` / `time`**: `agora`/`now` (milissegundos desde a época Unix, relógio injetável).

**Regras comuns (D-42 a D-44).** Cada função tem dois nomes ligados ao mesmo valor, e as mensagens
usam o nome na língua da execução (`raiz()` ou `sqrt()`). Os argumentos são validados pela ordem
(`argument_type` com a posição, 1-based). Cada resultado (texto ou lista) é verificado contra
`maxCollectionSize` **antes** de ser construído sempre que o tamanho se calcula barato. `mapear`,
`filtrar` e `reduzir` iteram sobre uma **cópia** da lista (mutá-la no _callback_ não alarga a
iteração, como no `para`) e chamam o _callback_ só com o elemento (`reduzir`: acumulador e
elemento), nunca com o índice. `aleatorio` e `agora` só lêem as fontes injetadas
(`RunOptions.random`, `RunOptions.clock`); uma fonte que devolve um valor inválido é um erro do
_host_ (`TypeError`), não do programa.

> **Aviso:** `importar "texto"` (sem `como`) liga o namespace `texto`, que faz sombra à função global
> `texto(x)` nesse módulo. Usa `importar "texto" como t` ou `importar { aparar } de "texto"`.

## 8. Erros

### 8.1 `VortexError`

```ts
type ErrorKind = "LexError" | "ParseError" | "ResolveError" | "RuntimeError";
interface VortexError {
  kind: ErrorKind;
  message: string; // already localised according to `lang`
  line: number; // 1-based
  column: number; // 1-based
  length: number; // number of UTF-16 units to underline (>= 1)
  file: string;
  hint?: string;
  callStack?: { fn: string; line: number; column: number; file?: string }[]; // RuntimeError only (Fase 4, D-31)
}
```

`VortexError` é uma subclasse de `Error` com estes campos e mais `code`: um identificador estável
(`unterminated_string`, …) independente de `lang`, útil para testes e para a UI (D-15). A pilha de
chamadas chama-se `callStack` (e não `stack`) para não colidir com `Error.stack` (D-15).
`callStack` lista as chamadas de funções **de utilizador** ativas, da mais interna para a mais
externa; cada entrada tem o nome da função chamada e a linha/coluna do ponto de chamada (D-31).
Como `hint`, a propriedade **não existe** quando o erro ocorre fora de funções.
`CallFrame.file` só existe quando o ficheiro da chamada difere de `VortexError.file`; o ficheiro de
uma entrada é sempre `frame.file ?? error.file` (D-47).
Se não houver `hint`, a propriedade **não existe** (não é `undefined`).

### 8.2 Renderização

`formatError(error, source, { lang? })` e `formatErrors(errors, source, { lang? })` (módulo
`errors/format.ts`) produzem texto simples, sem cores e sem I/O. `source` é o texto do programa ou,
quando os erros podem vir de vários ficheiros, um `ReadonlyMap<ficheiro, texto>` (por exemplo
`RunResult.sources`); cada erro usa o texto do seu `error.file` e um ficheiro em falta no mapa
desenha-se sem a linha do excerto (D-47). Cabeçalho por tipo: `LexError` →
"Erro léxico", `ParseError` → "Erro de sintaxe", `ResolveError` → "Erro semântico", `RuntimeError`
→ "Erro de execução" (equivalentes em `en`: "Lexical error", "Syntax error", "Semantic error",
"Runtime error").

```
Erro de sintaxe em exemplo.vx:3:14
  3 | variável x = ;
                   ^
Esperava uma expressão depois de '='.
```

Um erro completo, por ordem (D-36):

1. cabeçalho `<tipo> em <ficheiro>:<linha>:<coluna>` (`in` em inglês);
2. a linha do código com o _gutter_ ` <linha> |`;
3. a linha do sublinhado: espaços até à coluna do erro (os _tabs_ do código mantêm-se como _tabs_) e
   um `^` por unidade UTF-16 de `length`, cortado no fim da linha; não leva `|`;
4. a mensagem;
5. `Dica: <hint>` (`Hint:`), só se houver `hint` (inclui "Querias dizer X?");
6. `Pilha de chamadas:` (`Call stack:`) e uma linha `  em <função> (<ficheiro>:<linha>:<coluna>)`
   por chamada, da mais interna para a mais externa, só se houver `callStack`. Com mais de 12
   chamadas mostram-se as 8 mais internas, `  ... (N chamadas omitidas)` e as 3 mais externas.

`formatErrors` separa os relatórios por uma linha em branco. Linhas de código muito longas,
caracteres de controlo e posições fora do texto têm comportamento definido (D-37).

- Mensagens em português por omissão; `lang: "pt" | "en"` configurável. O tratamento em português é
  por "tu" (D-38). O `lang` do `formatError` só afeta os rótulos; a mensagem já nasceu localizada,
  por isso passa-se o mesmo `lang` ao `run`/`check` e ao `formatError` (D-39).
- O parser **recupera de erros** (sincroniza em `;`, `NEWLINE`, `}` ou palavra-chave de instrução) e
  reporta vários erros de uma só vez; o resolver também acumula erros.
- Sugestões "Querias dizer X?" por distância de Levenshtein (limite proporcional ao tamanho do nome).
- Mensagens **nunca** expõem _stack traces_ internos do TypeScript.

### 8.3 Matriz de comportamento definido

| Situação                                                                     | Quando              | Resultado                                                  |
| ---------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------- |
| Caractere inválido, texto/comentário aberto, escape desconhecido             | léxico              | `LexError`                                                 |
| Expressão/instrução malformada, alvo de atribuição inválido                  | sintaxe             | `ParseError` (com recuperação)                             |
| Variável inexistente                                                         | resolver            | `ResolveError` + "Querias dizer…?"                         |
| Declaração duplicada; atribuir a constante; `retornar`/`parar` fora de lugar | resolver            | `ResolveError`                                             |
| Uso antes da declaração                                                      | resolver / execução | `ResolveError` (§5.3) ou `RuntimeError` se adiado          |
| Divisão ou resto por zero                                                    | execução            | `RuntimeError`                                             |
| Resultado `NaN`/`Infinity`                                                   | execução            | `RuntimeError` (§4.2)                                      |
| Tipos incompatíveis (`1 + "a"`, `-"a"`, `"a" < 1`)                           | execução            | `RuntimeError` + dica (`use texto(x)`)                     |
| Índice inválido (fora, negativo, não inteiro)                                | execução            | `RuntimeError`                                             |
| Chave de mapa inexistente                                                    | execução            | valor `nulo` (sem erro)                                    |
| Aridade incorreta                                                            | execução            | `RuntimeError` com intervalo esperado                      |
| Chamar valor que não é função                                                | execução            | `RuntimeError`                                             |
| Limite de passos/profundidade/output/memória excedido                        | execução            | `RuntimeError` (`limit`)                                   |
| Cancelamento pelo host                                                       | execução            | execução termina sem `VortexError` (resultado `cancelled`) |
| Módulo inexistente, nome não exportado, sem `ModuleResolver`                 | módulos (carga)     | `ResolveError` no ficheiro que importa, antes de executar  |
| Dependência circular                                                         | módulos (carga)     | `ResolveError` com a cadeia de ficheiros                   |
| Falha do `ModuleResolver` (exceção, resultado inválido)                      | módulos (carga)     | a promessa de `run`/`checkModules` rejeita (erro do host)  |

## 9. Execução controlada

- Proibido `eval`, `new Function` e qualquer acesso a globais do _host_ (verificado por ESLint).
- Limites configuráveis em `RunOptions.limits`: `maxSteps`, `maxCallDepth`, `maxOutputBytes`,
  `maxCollectionSize` (nº aproximado de elementos/unidades em **uma** lista ou **um** texto).
  Valores por omissão, confirmados na Fase 8 (§9.1): `maxSteps = 5_000_000`, `maxCallDepth = 500`,
  `maxOutputBytes = 1_000_000`, `maxCollectionSize = 1_000_000`.
- Um _passo_ é cada instrução executada, cada chamada de função e cada iteração de ciclo.
- `maxCallDepth` é o número máximo de chamadas de funções de utilizador **simultaneamente ativas**
  (uma chamada de uma função nativa não conta). A chamada que o excederia falha com `limit_call_depth`
  e o erro leva o `callStack` completo (D-34).
- Stdout é capturado por uma interface `Output` injetada (o core nunca escreve em `console`).
- O `core` **não** tem _Workers_, _timers_ nem E/S: o isolamento e o cancelamento vivem em
  `packages/sandbox` (§9.2).

### 9.1 Medições dos limites (Fase 8, D-55)

Medidas num _Worker_ do Node 22.22 (contentor; indicativas):

| Programa hostil                                      | Com os limites por omissão                                 |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| `enquanto verdadeiro { }`                            | `limit_steps` em ≈ 0,4–0,7 s                               |
| recursão infinita                                    | `limit_call_depth`, `callStack` com 500 frames             |
| texto que duplica / lista que cresce                 | `limit_collection` em < 1 s                                |
| `enquanto verdadeiro { mostrar("aaaaaaaaaa") }`      | `limit_output` com ≈ 1 MB, em ≈ 0,5 s                      |
| `enquanto verdadeiro { mostrar("") }` (1 M escritas) | `limit_output` em ≈ 3,5 s (custo do `postMessage`)         |
| ciclo sem limite de passos                           | só o _timeout_ ou o cancelamento o param (`timeout`)       |
| muitas listas permitidas (cada uma abaixo do limite) | só o limite de _heap_ do _Worker_ o pára (`out_of_memory`) |

A pilha de um _Worker_ do Node aguenta ≈ 3500 frames de recursão (≈ 800 no processo principal), por
isso o `maxCallDepth` por omissão (500) é sempre alcançável **antes** do `limit_native_stack`; um
teste fixa isto. A **memória total** não é limitada pelo `core`: `maxCollectionSize` só limita cada
lista ou texto, e uma soma de coleções permitidas pode esgotar a memória (D-55).

### 9.2 Sandbox (`packages/sandbox`, Fase 8)

`@vortex-lang/sandbox` corre **um programa por _Worker_** e devolve o resultado, com _timeout_,
cancelamento e saída em _streaming_. O `core` não muda.

```ts
import { createSandbox } from "@vortex-lang/sandbox";
import { createNodeWorkerFactory } from "@vortex-lang/sandbox/node"; // ou `/web` no browser

const sandbox = createSandbox(createNodeWorkerFactory());
const run = sandbox.run({
  source,                       // texto do programa
  file?, lang?, limits?,        // como em `run` do core
  files?: { "util.vx": "…" },   // sistema de ficheiros virtual para `importar "./util"` (D-56)
  timeoutMs?: 5000,             // inclui o arranque do Worker (D-53)
  onOutput?: (text) => {},      // cada `Output.write`, assim que acontece
});
const result = await run.result; // nunca rejeita por causa do programa
run.cancel();                    // termina o Worker; `result` resolve com `cancelled`
```

`SandboxResult` (`status`): `done` (`ok`, `errors: VortexError[]`, `steps`, `sources`, `output`),
`timeout`, `cancelled`, `out_of_memory` e `crashed` (com `message`); todos trazem o `output`
produzido até esse momento. Opções inválidas (`timeoutMs`, `limits`, `files`) lançam de forma
síncrona em `run`, como no `core`; uma exceção inesperada dentro do _Worker_ rejeita `result`.

**Protocolo** (`protocol.ts`, dados simples e clonáveis, D-53): _host → worker_ `run`
(`source`, `file?`, `lang?`, `limits?`, `files?`); _worker → host_ `stdout` (`text`), `done`
(`ok`, `errors: WireError[]`, `steps`, `sources: [caminho, texto][]`) e `error` (`name`, `message`).
Um `VortexError` atravessa a fronteira como `WireError` (dados simples) e volta a ser `VortexError`
no _host_ (`fromWireError`), por isso `formatErrors(result.errors, result.sources)` funciona.

**Pacotes:** `@vortex-lang/sandbox` (neutro: `createSandbox`, protocolo, `serve`/`execute`),
`/node` (`createNodeWorkerFactory`, `worker_threads`, com `resourceLimits`, por omissão
`maxOldGenerationSizeMb = 256`), `/web` (`createWebWorkerFactory`, `serveWebWorker`) e
`/web-worker` (ponto de entrada de um _Web Worker_; usado pelo playground, Fase 10).

### 9.3 CLI (`packages/cli`, Fase 9)

```
vortex run <ficheiro.vx>        executa um programa
vortex check <ficheiro.vx>...   verifica sem executar (sintaxe, nomes, importações de ficheiros)
vortex repl                     sessão interativa
vortex [--lang pt|en] [-h|--help] [-v|--version] <comando> ...
```

A CLI usa só a API pública do `core` (D-57): `run`, `checkModules` e `formatErrors`. O programa corre
no próprio processo, limitado pelos limites do §9; `mostrar` escreve em `stdout` à medida que corre.
Os diagnósticos têm excerto e cursor e vão para `stderr`, em pt por omissão (`--lang en` muda a
língua dos diagnósticos e das mensagens da CLI). Os módulos de utilizador leem-se do disco através
de um `ModuleResolver` cuja raiz é o diretório atual (ou o do ficheiro, se estiver fora dele; D-58).

**Códigos de saída (D-59):** `0` sucesso; `1` o programa tem erros (léxicos, de sintaxe, semânticos
ou de execução) ou o `check` encontrou algum; `2` uso incorreto, ficheiro inexistente ou ilegível, ou
falha do _host_. Com vários ficheiros, o `check` sai com o maior código.

**REPL (D-60, D-61).** O `core` não tem sessões, por isso a sessão guarda as entradas aceites e, a
cada entrada, corre "todas as aceites + a nova" como um só programa chamado `<repl>`, mostrando só
a saída nova. Consequências, todas deliberadas:

- as variáveis, funções e importações persistem entre entradas; declarar um nome duas vezes é erro,
  como num ficheiro; `.limpar` esquece tudo;
- uma entrada com erros (de qualquer fase) é descartada por inteiro e a sessão continua; o que ela já
  imprimiu fica visível;
- `aleatorio()` e `agora()` repetem os valores já obtidos, por isso as entradas antigas não mudam;
- as linhas dos erros contam-se desde o início da sessão;
- o custo de uma entrada cresce com o tamanho da sessão e os limites do `core` valem para o _replay_
  todo; o valor de uma expressão não é mostrado (usa `mostrar`).

Uma instrução incompleta (um bloco por fechar, um operando em falta) continua na linha seguinte;
uma linha vazia envia-a como está. Comandos: `.sair`/`.exit` (ou Ctrl+D), `.ajuda`/`.help`,
`.limpar`/`.clear`. O banner e os _prompts_ só aparecem num terminal, por isso `vortex repl < ficheiro`
só produz a saída do programa.

## 10. API pública e arquitetura

```
packages/core/src/
  lexer/       tokens.ts, keywords.ts, lexer.ts
  parser/      ast.ts, parser.ts, precedence.ts, ast-printer.ts
  analysis/    resolver.ts
  interpreter/ environment.ts, values.ts, interpreter.ts, limits.ts, output.ts
  stdlib/      index.ts (globais, Fase 3), math.ts, text.ts, list.ts, time.ts (Fase 6)
  modules/     resolver.ts, loader.ts
  errors/      vortex-error.ts, lex-messages.ts, parse-messages.ts, resolve-messages.ts,
               runtime-messages.ts, locate.ts, suggest.ts, format.ts (Fase 5)
  index.ts     API pública: tokenize(), parse(), check(), run()
```

```
packages/sandbox/src/   (Fase 8; depende só da API pública do core)
  protocol.ts  mensagens tipadas e guardas        serialize.ts  VortexError <-> WireError
  worker.ts    serve()/execute(): lado do Worker   sandbox.ts    createSandbox(): lado do host
  node.ts      worker_threads + resourceLimits     node-worker.ts  entrada do Worker em Node
  web.ts       adaptadores de Web Worker           web-worker.ts   entrada do Worker no browser
```

- AST como união discriminada (`kind`), com `Span { start, end, line, column }` em todos os nós.
- Visitor tipado para interpretador e resolver; `AstPrinter` para depuração.
- API pública mínima e estável: `run(source, options): Promise<RunResult>`.

### 10.1 API implementada (Fases 3 a 7)

```ts
check(source: string, options?: { file?: string; lang?: Lang }): { ok: boolean; errors: readonly VortexError[] };
checkModules(source: string, options?: { file?: string; lang?: Lang; resolver?: ModuleResolver }):
  Promise<{ ok: boolean; errors: readonly VortexError[]; sources: ReadonlyMap<string, string> }>;   // D-46
run(source: string, options: {
  output: Output;                 // obrigatório: o core nunca escreve em `console` (D-27)
  file?: string; lang?: Lang; limits?: Partial<Limits>;
  resolver?: ModuleResolver;      // sem ele, `importar "./x"` é `modules_unavailable` (D-49)
  random?: () => number;          // fonte de `aleatorio()`, em [0, 1); por omissão Math.random (D-43)
  clock?: () => number;           // fonte de `agora()`, em ms; por omissão Date.now (D-43)
}): Promise<{ ok: boolean; errors: readonly VortexError[]; steps: number;
             sources: ReadonlyMap<string, string> }>;   // `sources`: texto de cada ficheiro lido (D-47)
interface Output { write(text: string): void }
formatError(error: VortexError, source: string | ReadonlyMap<string, string>, options?: { lang?: Lang }): string;
formatErrors(errors: readonly VortexError[], source: string | ReadonlyMap<string, string>, options?: { lang?: Lang }): string;
```

- `check` = léxico + sintaxe + resolver; o resolver só corre se não houver erros léxicos/sintáticos.
  É síncrono e olha para **um** ficheiro: não segue `importar` de ficheiros (D-46).
- `run` = carga de todos os módulos + `check` de cada um + execução (D-45). Erros do programa **resolvem** a promessa (`ok: false`); só um erro do
  _host_ (por exemplo `limits` inválidos, `RangeError`) a rejeita. Um programa com erros de
  compilação não executa nem produz saída.
- Uma execução reporta no máximo **um** `RuntimeError` (a primeira falha termina o programa).
- `NativeFunction { name, alias, minArity, maxArity, call(context, args) }` (`name` em português,
  `alias` em inglês, os dois ligados ao mesmo valor); `maxArity = Infinity` para variádicas.

## 11. Registo de decisões e contradições

Cada item abaixo é uma decisão tomada na Fase 0 para resolver uma contradição ou lacuna da
especificação inicial. Podem ser revistas **antes** de a fase que depende delas começar.

| ID   | Problema encontrado                                                                                                                                                                               | Decisão (a mais simples e consistente)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D-01 | `importar "caminho" como m` usa `como`, mas `como`/`as` não estavam na tabela de palavras-chave.                                                                                                  | Adicionar `como`/`as` (`AS`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| D-02 | A tabela chama `mostrar`/`print` "função nativa" mas também as lista entre as palavras-chave que o lexer resolve.                                                                                 | Não são palavras-chave: são globais nativas (dois nomes, mesma função). O lexer emite `IDENTIFIER`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| D-03 | "Uso antes da declaração = erro" impede recursão mútua entre funções de topo.                                                                                                                     | Regra do §5.3 (erro no mesmo corpo; permitido a partir de corpos de função, com verificação em execução).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D-04 | "Closures de primeira classe" e `mapear`/`filtrar` pressupõem passar funções, mas não há sintaxe de função anónima.                                                                               | Resolvida pela D-40: `função(x) { … }` é uma expressão (aprovada).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| D-05 | `se x { … }` é ambíguo com literal de mapa `{ … }`.                                                                                                                                               | §3.2: em condições, `{` abre o bloco; mapas literais entre parênteses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D-06 | A precedência põe `não` acima de `==`, logo `não a == b` é `(não a) == b`.                                                                                                                        | Mantida (veio da especificação); documentada no §3.1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| D-07 | Texto multilinha não estava definido.                                                                                                                                                             | Sem quebras literais em textos; usa-se `\n`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D-08 | "Indexação inválida" não distinguia chave inexistente de mapa.                                                                                                                                    | Chave inexistente → `nulo`; índice inválido de lista/texto → erro.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| D-09 | `e`, `de`, `em`, `se` ficam reservados (nomes curtos comuns).                                                                                                                                     | Aceite; documentado no §2.3.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D-10 | `texto` é simultaneamente função global e módulo da stdlib; `importar "texto"` faria sombra.                                                                                                      | Sombra permitida em âmbito de utilizador; aviso na §7.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D-11 | A especificação diz "aliases em inglês" para a stdlib, mas não nomeia os globais em inglês.                                                                                                       | `print`, `type`, `length`, `string`, `number`, `range` (§7).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D-12 | O texto "valores inválidos" e `numero("abc")` não estavam definidos; não há mecanismo de exceções na v1.                                                                                          | `numero` de texto inválido devolve `nulo`; números sempre finitos (§4.2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D-13 | "Cobertura ≥ 90 % no `core`" e "zero dependências": o tooling de cobertura é dependência de desenvolvimento.                                                                                      | Permitido (só tooling), medido com `@vitest/coverage-v8`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D-14 | A especificação pede "até 5 linhas" de decisões e o protocolo pede uma explicação pedagógica completa por fase.                                                                                   | As 5 linhas abrem a resposta; a explicação pedagógica fecha-a.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D-15 | A especificação pede `VortexError.stack`, que colide com `Error.stack` do JavaScript, e não previa um identificador estável de erro.                                                              | Campo `callStack` para as chamadas; novo campo `code` (identificador estável).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D-16 | Não estava definido o que fazer com um texto que contém erros (ex.: escape inválido) nem onde sublinhar texto não terminado.                                                                      | O `STRING` com erros não é emitido; texto não terminado sublinha a aspa de abertura (ver §2.5).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D-17 | `3abc`, `1_000` e `1e5` não estavam definidos (o lexer podia partir o número ou aceitá-lo).                                                                                                       | `LexError` `number_followed_by_letters` (ver §2.4).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| D-18 | A nota do §3.1 limitava a atribuição a "instrução de expressão ou argumento entre parênteses", mas a gramática EBNF faz `expression = assignment`.                                                | A gramática manda: atribuição é aceite onde quer que haja uma expressão (`variável x = a = 1`, `f(a = 1)`, `se a = 1 { }`). Mais simples e consistente; o alvo continua a ser validado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| D-19 | Não estava definido o que fazer se o lexer falha: analisar os tokens restantes gera erros em cascata enganadores.                                                                                 | `parse(source)` devolve só os erros léxicos e um `Program` vazio. `parseTokens` analisa sempre.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D-20 | Expressões entre parênteses: criar um nó `Grouping` ou não?                                                                                                                                       | Sem nó extra: o `span` da expressão alarga-se para incluir os parênteses. `(a) = 1` é uma atribuição válida a `a`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| D-21 | `importar` está em `statement` (aceita em blocos) mas §5.2/§6 exigem nível superior; `exportar` tem a nota "só no nível superior".                                                                | `exportar` fora do nível superior é `ParseError` (`export_not_top_level`). `importar` aninhado é aceite pelo parser e rejeitado pelo resolver (Fase 3), onde também ficam os restantes erros semânticos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| D-22 | A recuperação de erros ingénua deixa `}` soltos e repete o mesmo erro por cada bloco por fechar.                                                                                                  | Salto com balanceamento de chavetas; erros repetidos (mesmo `code` e posição) reportam-se uma vez.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| D-23 | §3.1 diz que as chaves de mapa são "textos literais", mas um texto literal pode ter interpolação.                                                                                                 | A chave é um `StringLiteral` e pode conter interpolação (avaliada pelo interpretador). Chaves que não são texto (`{ a: 1 }`) são `ParseError`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D-24 | §5.3 pede que o resolver "adie a análise do corpo das funções".                                                                                                                                   | Implementação equivalente e mais simples: no início de cada bloco/função **içam-se** (_hoist_) as suas declarações como "ainda não declaradas"; um uso é erro se o nome ainda não foi declarado **e** o uso está na mesma profundidade de função que o âmbito do nome. O comportamento observável é o do §5.3; o corpo de uma função pode usar nomes declarados mais abaixo no âmbito envolvente. Em execução, as declarações também são içadas (zona morta temporal): ler um nome içado antes da sua declaração é `RuntimeError` `uninitialized_variable`.                                                                                                                                                                                                                                                                                                                                                                          |
| D-25 | §5.2 só proíbe atribuir a `constante`; nada dizia sobre funções, nomes importados e funções nativas.                                                                                              | Também são imutáveis: atribuir-lhes é `ResolveError` `assign_to_immutable`. Parâmetros, variáveis e a variável do `para` são mutáveis.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D-26 | Fase 3 inclui "variáveis … `mostrar`", mas o `para` do exemplo-alvo precisa de `intervalo`, e a Fase 4 é a das funções.                                                                           | A Fase 3 inclui listas, mapas, indexação, `.`, os 6 globais do §7 e chamadas a funções **nativas**. Declarar uma função de utilizador ou usar `importar` **executa** com `RuntimeError` `not_implemented` (nunca é ignorado em silêncio); a análise estática (`check`) já os valida por completo. Os módulos da stdlib (`matematica`, `texto`, `lista`, `tempo`) são da Fase 6.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D-27 | O §9 pede `Output` injetada, mas a API não dizia se é opcional.                                                                                                                                   | `output` é **obrigatório** em `RunOptions` (sem valor por omissão que descarte ou escreva no `console`). `RunResult` inclui `steps` (útil para _benchmarks_).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| D-28 | O §9 situa os limites na Fase 8, mas um `enquanto verdadeiro` sem limite bloquearia o `run` desde a Fase 3.                                                                                       | O core aplica já `maxSteps`, `maxOutputBytes` (bytes UTF-8) e `maxCollectionSize` (texto/lista) com os valores provisórios do §9; códigos `limit_steps`, `limit_output`, `limit_collection`. `maxCallDepth` aplica-se a partir da Fase 4. A Fase 8 acrescenta _Worker_, cancelamento e os testes de programas hostis. Um _stack overflow_ do JavaScript (expressão absurdamente aninhada) é `RuntimeError` `limit_native_stack`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| D-29 | O `Span` de um nó pode ocupar várias linhas (blocos, chamadas) e o sublinhado do §8.2 é de uma linha.                                                                                             | O comprimento do sublinhado é cortado ao fim da **primeira linha** do nó (mínimo 1). `retornar` sublinha só a palavra-chave. O texto do `importar` derivado (`importar "./meu-modulo"`) sem `como` cujo nome não é identificador é `ResolveError` `invalid_namespace_name`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| D-30 | Chaves repetidas num literal de mapa e representação de textos dentro de coleções não estavam definidas.                                                                                          | `{"a": 1, "a": 2}` fica com o **último** valor (na posição da primeira inserção). Dentro de listas/mapas os textos aparecem entre aspas com os escapes `\\`, `\"`, `\n`, `\t`, `\r` e `\{`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| D-31 | A especificação pede _stack trace_ mas não define ordem nem o que cada entrada descreve.                                                                                                          | `callStack` vai da chamada **mais interna** para a mais externa. Cada entrada é `{ fn, line, column }`: o nome da função **chamada** e a posição do **início da expressão de chamada** (onde começa o chamador, p. ex. `f` em `f(1)`). Só contam funções de utilizador; funções nativas não têm entrada. Um erro de aridade não cria entrada (a chamada nunca começou); um erro num valor por omissão inclui a entrada da função chamada. A lista fica congelada e a propriedade não existe quando está vazia.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D-32 | "Closures de primeira classe" não diz o que se captura nem a identidade dos valores.                                                                                                              | Captura-se o **ambiente** (não os valores): alterações posteriores a variáveis capturadas são visíveis. Cada execução de uma declaração `função` cria um valor novo, logo `fabrica() == fabrica()` é `falso`. Em cada iteração de `para` e em cada execução do corpo de um ciclo há um âmbito novo, pelo que as closures veem o valor dessa iteração. Funções são imutáveis (D-25) e só se comparam por identidade.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| D-33 | Não estava definido onde se avaliam os valores por omissão nem o que acontece com `nulo` explícito.                                                                                               | Avaliam-se **em cada chamada**, da esquerda para a direita, no âmbito da função, só para os argumentos em falta (um `nulo` passado explicitamente conta como argumento dado). Um valor por omissão que é lista/mapa literal é novo em cada chamada.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| D-34 | `maxCallDepth` não definia o que conta como profundidade, e o limite do JavaScript pode esgotar-se antes.                                                                                         | Conta chamadas de utilizador ativas (ver §9). Se a pilha do JavaScript se esgotar primeiro (corpos com expressões muito aninhadas), o erro é `limit_native_stack`, convertido dentro da chamada para manter o `callStack`. Com os valores por omissão (500) e corpos normais isto não acontece (testado com recursão de 499 níveis).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| D-35 | A D-26 diz que declarar uma função de utilizador **executa** com `not_implemented`, mas a Fase 4 implementou funções (D-31 a D-34).                                                               | Funções de utilizador executam por completo desde a Fase 4. Só `importar` mantém `RuntimeError` `not_implemented` (`feature: "modules"`) até existir o `ModuleResolver` (Fase 7). A parte da D-26 sobre funções fica substituída por esta decisão.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| D-36 | O §8.2 só mostrava um exemplo: não dizia onde vão a dica e o _stack trace_, nem o que fazer com pilhas de 500 chamadas (`limit_call_depth`).                                                      | Layout do §8.2: cabeçalho, linha com _gutter_ `N \|` (número e barra), sublinhado com o _gutter_ `\|` sem número, mensagem, `Dica:`, `Pilha de chamadas:`. Pilhas com mais de 12 chamadas mostram 8 + `... (N chamadas omitidas)` + 3. `formatErrors` separa por linha em branco.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D-37 | Não estava definido o que fazer com linhas enormes, _tabs_, caracteres de controlo e posições que não existem no texto.                                                                           | Linhas com mais de 100 unidades UTF-16 mostram-se como janela de 100 em redor do erro, com `…` nos lados cortados e sem partir pares substitutos. Os _tabs_ mantêm-se (e o sublinhado usa _tabs_ no mesmo sítio). Caracteres de controlo (exceto _tab_) viram `U+FFFD`, um por um, para não alterar colunas nem enganar o terminal. Linha ou coluna fora do texto são ajustadas ao limite (nunca lança).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| D-38 | As dicas em português misturavam tratamento formal ("Verifique", "Escreva") e informal ("Usa", "Converte"), e o "Querias dizer" do §8.2 já é informal.                                            | Todas as mensagens e dicas em pt-PT tratam o utilizador por **tu** (imperativo informal).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D-39 | O `formatError` recebe `lang`, mas a mensagem do `VortexError` já foi localizada ao ser criada.                                                                                                   | `lang` do `formatError` só governa os rótulos (cabeçalho, `Dica`, pilha). A mensagem não é re-localizada; usa-se o mesmo `lang` em `run`/`check` e `formatError`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D-40 | A D-04 deixava por decidir se existe função anónima, e `mapear`/`filtrar`/`reduzir` dependem dela.                                                                                                | **Aprovada.** `função(params) { corpo }` é uma expressão (`funExpr`, §3.1): os mesmos parâmetros, valores por omissão, corpo e _closure_ de uma declaração; não tem nome, nem liga nenhum. Cada avaliação cria um valor novo. Chama-se `<anónima>` na `callStack` e nas mensagens de aridade, e mostra-se `<função anónima>`. No início de uma instrução, `função (` é uma expressão e `função nome` uma declaração (`exportar função (` continua a ser erro: falta o nome).                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D-41 | O §6 manda que os nomes simples sejam módulos da stdlib e a Fase 6 entrega a stdlib, mas a D-26 e a D-35 fazem `importar` dar `not_implemented` até à Fase 7. Sem isto a stdlib não é utilizável. | Na Fase 6 executa-se o `importar` de **nomes simples**: liga um _namespace_ (valor do tipo `modulo`/`module`, só de leitura, um por módulo e execução) ou os membros listados, como constantes. Os nomes em português e em inglês, de módulos e de membros, valem sempre, qualquer que seja o `lang`. O resolver valida o módulo (`unknown_module`) e os membros (`unknown_export`), com sugestão sobre os nomes das duas línguas. Um membro inexistente em execução é `unknown_member` (sublinha o nome do membro); escrever num _namespace_ é `namespace_readonly`. Os nomes importados são içados como os restantes (usá-los antes do `importar` é `uninitialized_variable`). Um nome com `/` que não começa por `./`, `../` ou `/` é nome simples. Especificadores de **ficheiro** continuam `not_implemented` até à Fase 7, o que restringe a D-26 e a D-35.                                                                    |
| D-42 | O §7 lista as funções sem assinaturas completas.                                                                                                                                                  | `juntar(lista, sep = "")`, `dividir(texto, sep)`, `contem(texto, parte)`, `substituir(texto, de, para)` com `de` não vazio (`argument_empty`), `remover(lista, indice)` com os erros de índice do §4.4, `reduzir(lista, f, inicial)` com `inicial` obrigatório. `maiusculas`/`minusculas` não dependem da língua do sistema, e `aparar` usa o `trim` do JavaScript. `ordenar` compara números por valor e textos por unidade de código (como `<`); uma lista com outros tipos ou tipos misturados é `sort_unsupported`; é estável. `juntar` com um elemento que não é texto é `join_not_text` (índice a partir de 0). `arredondar` afasta a metade do zero; `raiz(-1)`, `potencia(0, -1)` e semelhantes dão `number_out_of_range`; nunca sai `-0`.                                                                                                                                                                                   |
| D-43 | `aleatorio` e `agora` precisam de fontes injetáveis (§7), mas a API não as nomeava.                                                                                                               | `RunOptions.random` (números em `[0, 1)`, por omissão `Math.random`) e `RunOptions.clock` (milissegundos, por omissão `Date.now`). Valores inválidos vindos delas (`NaN`, infinito, fora de `[0, 1)`) são um erro do _host_: lança-se `TypeError` e a promessa de `run` rejeita-se (como os `limits` inválidos), em vez de se culpar o programa.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| D-44 | Uma função nativa que chama uma função do utilizador (`mapear`) não tinha contrato para limites e pilha.                                                                                          | `NativeContext.call(callee, args)` aceita funções de utilizador e nativas. Conta como passo, respeita `maxCallDepth` e põe na `callStack` uma entrada cuja posição é a da **chamada à própria função nativa** (a nativa não tem entrada, como na D-31). Erros no _callback_ propagam-se com a pilha completa. Um erro de aridade do _callback_ sublinha a chamada à nativa.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| D-45 | O interpretador é síncrono mas o `ModuleResolver` é assíncrono (§6), por isso não se pode pedir um ficheiro a meio da execução.                                                                   | `run` tem uma **fase de carga** assíncrona antes de executar: `loadModuleGraph` lê, analisa e valida o programa e todos os módulos que alcança (`ModuleGraph`), e só depois o interpretador síncrono corre com o grafo. Um erro em qualquer ficheiro impede a execução (sem saída, `steps = 0`). O `core` não ganha dependências nem I/O.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D-46 | `check()` é síncrono; validar os nomes exportados de ficheiros precisa do resolver assíncrono.                                                                                                    | `check` mantém-se síncrono e de **um** ficheiro (não segue `importar` de ficheiros). Nova `checkModules(source, { file, lang, resolver })` assíncrona faz a mesma carga que `run`, sem executar, e devolve `{ ok, errors, sources }`. Só ela (e `run`) valida existência, ciclos e nomes importados de ficheiros.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D-47 | Um erro noutro ficheiro precisa do texto desse ficheiro para o excerto, e `CallFrame` não tinha ficheiro.                                                                                         | `VortexError.file` já era o ficheiro do erro. `CallFrame.file?` existe só quando difere de `error.file` (os campos opcionais não existem quando vazios; os testes e _snapshots_ anteriores não mudam). `RunResult` e `CheckModulesResult` trazem `sources` (caminho → texto de cada ficheiro lido). `formatError`/`formatErrors` aceitam `string \| ReadonlyMap<string, string>`. Uma função declarada num módulo corre com o ficheiro desse módulo (`UserFunctionValue.origin`), mesmo quando chamada de outro (por exemplo por `mapear`).                                                                                                                                                                                                                                                                                                                                                                                          |
| D-48 | Passos, limites e `Output` são partilhados pelos módulos?                                                                                                                                         | Sim: uma execução, um orçamento. `maxSteps`, `maxCallDepth` (frames ativas), `maxOutputBytes` e `maxCollectionSize` valem para o conjunto; as instruções de topo de um módulo contam como passos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D-49 | O que acontece quando o `ModuleResolver` lança uma exceção, devolve lixo ou não existe? Como se resolvem caminhos e a extensão?                                                                   | Exceção do resolver = erro do host: rejeita `run`/`checkModules` (como `random`/`clock` inválidos, D-43). Resultado que não seja `null` nem `{ path, source }` com `path` não vazio → `TypeError`. `null` → `module_not_found`. Sem resolver → `modules_unavailable` (`ResolveError`). Caminhos POSIX; `./`/`../` relativos ao diretório do `path` do importador, `/` parte da raiz, nunca acima dela; tenta-se o caminho e depois `+ ".vx"`. O `path` devolvido é canónico e `file` do programa de entrada tem de estar na mesma forma. `createMemoryResolver` implementa isto sem I/O.                                                                                                                                                                                                                                                                                                                                             |
| D-50 | Quando executa um módulo, que âmbito tem e o que é o namespace?                                                                                                                                   | Executa na primeira instrução `importar` que o alcança (não na carga), uma só vez, num âmbito próprio com o global como pai. As exportações são um instantâneo no fim da execução; o namespace é um único `ModuleValue` por módulo (`name` = `alias` = caminho) partilhado por todos os importadores. `exportar` no programa de entrada é aceite e ignorado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D-51 | O que fazer com `not_implemented` e como se reportam os erros de carga?                                                                                                                           | `not_implemented` (RuntimeError) é removido. Erros de carga são `ResolveError` com códigos novos `module_not_found`, `circular_import` (cadeia desde a primeira ocorrência do repetido, `a.vx → b.vx → a.vx`) e `modules_unavailable`; `unknown_export` ganha a dica "acrescenta `exportar`" quando o nome existe no módulo sem `exportar`. Novo RuntimeError defensivo `module_not_loaded`, só alcançável usando `runProgram` sem grafo (entra em `UNREACHABLE` no catálogo).                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D-52 | Onde vive o código do _Worker_? O `core` não pode ter DOM nem Node (§4, §9).                                                                                                                      | Num pacote novo, `packages/sandbox` (`@vortex-lang/sandbox`), que usa só a API pública do `core` e que o CLI (Fase 9) e o playground (Fase 10) partilham. A parte do _host_ e o protocolo são neutros; só `node.ts`/`node-worker.ts` tocam em Node (verificado por ESLint). Um _Worker_ novo por execução: sem estado a vazar e terminar é seguro.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| D-53 | O §9 listava as mensagens `run`, `stdout`, `error`, `done` e `cancel`, mas o interpretador é síncrono.                                                                                            | Não existe mensagem `cancel`: um _Worker_ ocupado num ciclo não lê a caixa de entrada, por isso **cancelar é terminar o _Worker_** (`cancelled`). O _timeout_ é um temporizador do _host_ que também termina o _Worker_ (`timeout`) e **conta desde que o _Worker_ é criado** (inclui o arranque, ≈ 100 ms). A saída é _write-through_ (um `stdout` por `Output.write`), para o _host_ ver a saída parcial mesmo se o _Worker_ for morto; custo ≈ 3 µs por escrita. As mensagens são dados simples; o `done` leva os erros do programa, o `error` só exceções inesperadas (rejeitam `result`).                                                                                                                                                                                                                                                                                                                                       |
| D-54 | Como atravessa um `VortexError` a fronteira do _Worker_?                                                                                                                                          | Um `Error` clonado perde os campos próprios. Atravessa como `WireError` (os campos de `VortexErrorInit`, opcionais ausentes quando vazios) e é reconstruído com `new VortexError`. `sources` atravessa como lista de pares.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| D-55 | A memória é limitada só por `maxCollectionSize`? E os valores por omissão provisórios?                                                                                                            | `maxCollectionSize` limita **uma** lista ou texto, não o total. Não se acrescenta contabilidade de alocação ao `core` (mudaria a semântica de D-28 e daria falsos positivos). No Node o total é limitado pelos `resourceLimits` do _Worker_ (heap antigo 256 MB por omissão) → `out_of_memory`; nos browsers não há como limitar a memória de um _Worker_, valem só `maxCollectionSize` e o _timeout_ (limitação conhecida). Os valores por omissão dos limites ficam como estavam, confirmados por medições (§9.1).                                                                                                                                                                                                                                                                                                                                                                                                                 |
| D-56 | Como importam módulos de utilizador os programas no _Worker_?                                                                                                                                     | O pedido leva `files` (caminho → texto) e o _Worker_ usa `createMemoryResolver`. Um `ModuleResolver` do _host_ (com pedidos de ida e volta) não existe: o playground usa ficheiros virtuais e o CLI lê o disco no próprio processo; reavalia-se se um dia for preciso.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D-57 | Como corre a CLI os programas: no próprio processo ou no _Worker_ da Fase 8? E como se testa sem depender de `process`?                                                                           | No próprio processo, só com a API pública do `core` (`run`, `checkModules`, `formatErrors`): o intérprete já é limitado por passos, profundidade, saída e coleções (§9) e o `ModuleResolver` real lê o disco no processo da CLI (D-56). Tudo o que toca no ambiente passa por `CliHost` (`stdout`, `stderr`, `cwd`, `readFile`, `readLine`, `random`, `now`): `runCli(argv, host)` resolve com o código de saída e nunca rejeita; só `node.ts` e `bin.ts` usam Node. Não há _timeout_ nem cancelamento (para isso há o sandbox).                                                                                                                                                                                                                                                                                                                                                                                                     |
| D-58 | O `core` exige caminhos canónicos que não saem da raiz (D-49), mas a pessoa escreve `vortex run ../x/a.vx` ou `C:\x\a.vx`.                                                                        | A raiz é o diretório atual quando o ficheiro está dentro dele, senão o diretório do ficheiro. O `file` do programa é o caminho relativo à raiz, sempre com `/` (`sub/a.vx`), e é o nome que aparece nos erros. `importar "/x"` parte da raiz e nenhum módulo sai dela (`module_not_found`). Separadores do Windows e a letra da unidade são tratados, um BOM UTF-8 inicial é ignorado e um ficheiro inexistente (ou um diretório) dá "não encontrei" (código 2). `check` segue as importações (`checkModules`).                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D-59 | Que códigos de saída usa a CLI e para onde escreve?                                                                                                                                               | 0: sucesso (`run` terminou, `check` sem erros, REPL terminou). 1: o programa tem erros (léxicos, de sintaxe, semânticos ou de execução). 2: uso incorreto (comando, opção ou língua inválidos, falta o ficheiro), ficheiro ilegível ou falha do _host_ (permissões, por exemplo). Com vários ficheiros, `check` sai com o maior código. `mostrar` escreve em `stdout` à medida que corre; os diagnósticos (`formatErrors`, com excerto e cursor) e os erros de uso vão para `stderr`. `--lang pt\|en` escolhe a língua dos diagnósticos e das mensagens da CLI (por omissão, pt).                                                                                                                                                                                                                                                                                                                                                    |
| D-60 | O `core` não tem sessões: como mantém o REPL o estado entre linhas sem alterar o `core`?                                                                                                          | Por _replay_: guarda as entradas aceites e corre "todas as aceites + a nova" como um só programa `<repl>`, mostrando só a saída nova. `aleatorio()` e `agora()` são registados por ordem e repetidos, por isso as entradas antigas comportam-se como da primeira vez. Cada entrada é atómica: com erro (mesmo de execução) nenhum efeito fica, mas o que já imprimiu foi mostrado. Declarar um nome duas vezes é erro, como num ficheiro. As linhas contam-se desde o início da sessão. O custo de cada entrada cresce com a sessão e os limites do `core` valem para o _replay_ todo. Não há eco do valor de expressões (usa `mostrar`).                                                                                                                                                                                                                                                                                            |
| D-61 | Como sabe o REPL que uma instrução está incompleta, e que comandos tem?                                                                                                                           | Está incompleta quando há erros e todos ficam no fim do texto (um `}` ou um operando em falta) ou o texto acaba num comentário de bloco aberto; um erro antes do fim é um erro a sério. A entrada continua na linha seguinte (`... `); uma linha vazia, ou o fim da entrada, envia-a como está (para ver o erro). Comandos, só no início de uma entrada: `.sair`/`.exit`, `.ajuda`/`.help`, `.limpar`/`.clear`. Um erro numa entrada não termina a sessão e o REPL termina com 0. O banner e os _prompts_ (`>>> `, `... `) só aparecem num terminal.                                                                                                                                                                                                                                                                                                                                                                                 |
| D-62 | Como se tipam as APIs de Node na CLI e como se testa?                                                                                                                                             | Sem `@types/node`: `src/ambient.d.ts` declara só o que se usa (`node:fs/promises`, `node:readline`, `node:stream`, `process`), como no sandbox. A lógica testa-se com um `CliHost` em memória; `createNodeHost` com o sistema de ficheiros real (diretório temporário) e _streams_ falsos; o `bin.ts` (poucas linhas, fora da cobertura) só foi exercitado à mão. `workspaces` lista `core`, `sandbox` e `cli` por ordem de dependência: o `build` do `cli` usa o `dist` do `core`.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| D-63 | Que dependências e que fronteira tem o playground?                                                                                                                                                | `apps/playground` (`@vortex-lang/playground`, privado): React 19, Vite, Tailwind 4 (`@tailwindcss/vite`) e `lucide-react` (ícones). Ferramentas: `@vitejs/plugin-react`, `eslint-plugin-react-hooks` (regras dos _hooks_) e, para testar componentes sem browser, `jsdom` + `@testing-library/react`. Usa só a API pública do `core` e do `sandbox` (`.`, `/web`, `/web-worker`); como no `cli`, Vite, Vitest e `tsconfig` resolvem esses nomes para as fontes, por isso o `typecheck` não precisa de `dist`. Sem `@types/node` no código da aplicação (só os testes que leem ficheiros declaram o que usam). `index.css` só tem `@import "tailwindcss"`, variáveis de cor (tema e realce) e animações: o resto são classes utilitárias.                                                                                                                                                                                             |
| D-64 | Como se executa um programa no browser e como entram os módulos?                                                                                                                                  | Cada execução cria um _Web Worker_ novo (`sandbox.worker.ts` só importa `@vortex-lang/sandbox/web-worker`) através de `createSandbox(createWebWorkerFactory(...))`, com `timeoutMs` 5000 e os limites por omissão (D-55 vale: no browser não há limite de memória total). Os ficheiros do projeto entram em `files` (D-56) e o **ficheiro ativo** é o programa de entrada (`file` = o seu nome): `importar "./util"` resolve para `util.vx`. Nomes: sem diretórios, `[A-Za-z0-9_-][A-Za-z0-9_.-]*` com `.vx` (acrescentado se faltar), únicos, no máximo 8 ficheiros e 100 000 caracteres no total (limites do estado do playground, não do `core`). A saída chega em _streaming_; a UI agrupa as escritas por _frame_ e guarda no máximo 200 000 caracteres (depois avisa que cortou). **Cancelar** termina o Worker (`cancelled`) e uma execução nova cancela a anterior.                                                          |
| D-65 | Como é o editor?                                                                                                                                                                                  | Um `<textarea>` real (acessível, com IME, seleção e _undo_ do browser) sobre uma camada de realce `aria-hidden` desenhada com `tokenize` do `core` (sem dependência de editor externo): palavras-chave, literais, números, textos (as expressões `{…}` ficam realçadas por dentro), operadores, chamadas e comentários. O que o lexer não devolve como _token_ (espaços e comentários) preenche-se do texto original, por isso o realce nunca perde nem duplica caracteres. Números de linha, posição `linha:coluna` (colunas em unidades UTF-16, como o `core`, §2.1), `Tab`/`Shift+Tab` indentam (2 espaços) e `Esc` seguido de `Tab` sai do editor (não prende o teclado). `Enter` mantém a indentação e acrescenta um nível depois de `{`. Sem quebra automática de linhas, para os números alinharem. Editar por `Tab`/`Enter` substitui o valor do `textarea`, o que reinicia o _undo_ nativo nesses casos (limitação aceite). |
| D-66 | O que mostra o painel de erros e como se vai à posição do erro?                                                                                                                                   | Cada `VortexError` de uma execução vira um cartão: um botão `ficheiro:linha:coluna` com o código e o texto de `formatError` (cabeçalho, excerto com cursor, mensagem, dica e pilha, já em pt/en). Clicar muda para o separador do `file` do erro (se existir), foca o editor e seleciona `length` unidades a partir de `line`/`column`, limitadas à linha; uma posição para lá do fim vai para o fim. O cálculo é uma função pura (`errorSelection`) que usa as mesmas quebras de linha do lexer (`\n`, `\r\n`, `\r`).                                                                                                                                                                                                                                                                                                                                                                                                               |
| D-67 | Como se atualizam as vistas de Tokens e AST?                                                                                                                                                      | Com _debounce_ de 250 ms sobre o ficheiro ativo e só enquanto o separador está visível. Tokens: `tokenize` (tabela com tipo, texto e `linha:coluna`, com os erros léxicos por cima). AST: `printProgram(parse(...).program)` (o `parse` devolve sempre uma árvore) com os erros de sintaxe por cima. Um erro nunca rebenta a vista. Mostram-se no máximo 2 000 _tokens_ e 2 000 linhas de AST, com aviso quando se corta.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D-68 | Como funcionam a língua e o tema?                                                                                                                                                                 | A língua (`pt`/`en`) só muda os diagnósticos (a interface está em pt-PT) e vai no URL de partilha. O tema é `system` (por omissão, segue `prefers-color-scheme`), `light` ou `dark`, guardado em `localStorage` quando existe; a classe `dark` no `<html>` é posta antes da primeira pintura. As cores são variáveis CSS e um teste mede o contraste (≥ 4,5:1) de cada cor de texto e de realce nos dois temas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D-69 | Onde vivem os exemplos e como se testam?                                                                                                                                                          | Na raiz do repositório: `examples/<nome>.vx` com `<nome>.out` ao lado (saída esperada, escrita à mão), ou `examples/<pasta>/` com `main.vx`, os módulos e `expected.out`. O título é o comentário da primeira linha (`// Título`). O playground importa-os com `import.meta.glob(..., { query: "?raw" })` (um exemplo de pasta abre com vários separadores). `packages/core/tests/examples.test.ts` corre cada um com o `run` e compara com a saída esperada; um teste do playground confirma que ele lista exatamente os mesmos exemplos.                                                                                                                                                                                                                                                                                                                                                                                           |
| D-70 | Qual é o formato do URL de partilha?                                                                                                                                                              | `#v1=<base64url>` com o JSON `{ "l": "pt"\|"en", "a": índice do ficheiro ativo, "f": [[nome, texto], …] }` em UTF-8 e `base64url` sem _padding_ (escrito à mão com `btoa`/`atob` sobre bytes, sem dependências). Não se comprime: a descodificação fica síncrona e testável e o prefixo `v1` deixa espaço para um `z1=` se o limite apertar. Ao **criar**, mais de 16 000 caracteres no valor do _hash_ não gera o link (avisa-se); ao **ler**, mais de 64 000 ignora-se. Depois de descodificar valida-se tudo (versão, língua, nomes, 8 ficheiros, 100 000 caracteres). Qualquer falha dá um `main.vx` vazio e o aviso "o link é inválido" (nunca lança). Sem _hash_ abre o primeiro exemplo; `hashchange` volta a carregar.                                                                                                                                                                                                       |
| D-71 | Como é o layout responsivo e o que garante a acessibilidade?                                                                                                                                      | A partir de 1024 px: editor à esquerda e à direita os separadores Consola, Erros, Tokens e AST, com um separador `role="separator"` redimensionável por rato, toque e teclado (setas ±2 %, Home/End). Abaixo disso o editor passa a ser mais um separador. Os separadores usam `role="tablist"` com setas, Home/End e _roving tabindex_; o estado da execução é anunciado em `aria-live="polite"`; há _skip link_, foco visível em tudo e `prefers-reduced-motion` respeitado. Uma execução que termina com erros passa para o separador Erros. O _build_ usa `base: "./"` para servir em qualquer prefixo (GitHub Pages).                                                                                                                                                                                                                                                                                                           |
| D-72 | A v0.1.0 publica-se no npm?                                                                                                                                                                       | Não. Os pacotes ficam `private: true`: o âmbito `@vortex-lang` não está reservado por nós e uma publicação é irreversível. A CLI usa-se a partir do repositório (`npm run build` e `node packages/cli/dist/bin.js`, ou `npm link` em `packages/cli`). Nenhum fluxo publica automaticamente; publicar é uma decisão manual futura, que exige reservar o âmbito, remover `private` e acrescentar `repository`/`files`/`provenance`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D-73 | Como se versiona a v0.1.0?                                                                                                                                                                        | Todos os `package.json` (raiz, `core`, `sandbox`, `cli`, `playground`) passam a `0.1.0`. `VERSION` em `packages/core/src/index.ts` é a única constante no código e o teste `metadata.test.ts` falha se divergir do `package.json` do `core`; os testes da CLI usam `VERSION` em vez de um literal. A etiqueta `v0.1.0` é criada à mão pelo autor (não há automação de _tag_ nem de _release_).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D-74 | Como se garante que o README não mente?                                                                                                                                                           | `packages/core/tests/readme.test.ts` executa **todos** os blocos ` ```vortex ` do README: um bloco normal tem de correr sem erros e imprimir a saída escrita à mão no teste; ` ```vortex erro ` tem de falhar com o diagnóstico mostrado no bloco ` ```text ` seguinte (comparado com `formatErrors`); um bloco cuja primeira linha é `// nome.vx` é um ficheiro de um projeto e o bloco `// main.vx` é a entrada. Um bloco novo sem saída esperada faz o teste falhar. Os blocos `ts`/`bash` não são executados.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D-75 | Como são a integração contínua e o _deploy_ do playground?                                                                                                                                        | `ci.yml` corre em Node 22 (a versão mínima suportada e a única verificada) com `CI=1` e `npm run validate`. `pages.yml` constrói o playground (`npm run build -w @vortex-lang/playground`, `base: "./"`, por isso funciona em `https://<utilizador>.github.io/<repositório>/`) e publica `apps/playground/dist` com `actions/upload-pages-artifact` e `actions/deploy-pages` em _push_ para `main`, com permissões mínimas. O teste de browser (`e2e`) não corre na CI: precisa de Playwright e de um Chromium e fica como verificação manual documentada em `CONTRIBUTING.md`.                                                                                                                                                                                                                                                                                                                                                      |
| D-76 | A CI testa só em Linux?                                                                                                                                                                           | Não: `ci.yml` corre `npm run validate` em `ubuntu-latest` e `windows-latest` (Node 22, `CI=1`), porque o autor trabalha em PowerShell e os _scripts_ e _snapshots_ têm de funcionar com _checkouts_ em Windows (`.gitattributes` força `eol=lf`). O resultado real da CI é a evidência; um falhanço em Windows corrige-se no código, não se retira o sistema da matriz.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| D-77 | Como se testa a robustez do `core` com entradas estranhas?                                                                                                                                        | `packages/core/tests/fuzz.test.ts` gera 1500 programas a partir de uma semente fixa (`0x5eedc0de`): os exemplos mutados, os exemplos com literais e operadores trocados (para chegar ao _runtime_) e sopa de _tokens_. Para todos, `tokenize`, `parse`, `check` e `run` (com limites pequenos) nunca lançam e todo o erro cumpre as invariantes de `VortexError` (linha, coluna e tamanho >= 1, mensagem não vazia); `formatErrors` também não lança, em pt e en. A semente é fixa para que uma falha seja reproduzível.                                                                                                                                                                                                                                                                                                                                                                                                             |
| D-78 | O playground guarda o programa entre visitas?                                                                                                                                                     | Sim, em `localStorage` (chave `vortex-project`), com o mesmo JSON `{ l, a, f }` da ligação de partilha (`projectToPayload`/`projectFromPayload`, validado por `isValidProject`). Grava 500 ms depois da última alteração e ainda em `pagehide`. Ao abrir, a ordem é: ligação de partilha válida, depois o programa guardado, depois o primeiro exemplo; uma ligação inválida continua a abrir um programa vazio com aviso (nunca recorre ao guardado em silêncio). Nada lança: armazenamento bloqueado = não guarda, sem aviso; escrita recusada (cheio) = um único aviso por página a sugerir descarregar. Escolher um exemplo continua a substituir o programa atual (e, por isso, o guardado).                                                                                                                                                                                                                                    |
| D-79 | Como se abrem e descarregam ficheiros `.vx`?                                                                                                                                                      | **Descarregar** grava o ficheiro ativo (`<nome>.vx`, `text/plain`) por um `blob:` URL. **Abrir** aceita vários `.vx` (`<input type="file">`): lê só ficheiros até 400 000 bytes, tira o BOM, e `importFiles` (função pura) decide: nome igual substitui o texto, nome novo acrescenta (máximo 8 ficheiros e 100 000 caracteres no total), e tudo o que não cabe volta com a razão (`invalid_name`, `too_large`, `full`) num aviso; nada se descarta em silêncio. O último ficheiro aceite fica ativo. Nomes seguem as regras de ficheiros do projeto (`.vx`, sem espaços).                                                                                                                                                                                                                                                                                                                                                           |
| D-80 | O teste de browser corre na CI?                                                                                                                                                                   | Sim, a partir da v0.2, num _job_ próprio (`e2e`, Ubuntu, Node 22) de `ci.yml`: constrói o playground, instala o Chromium com `npx playwright install --with-deps chromium` e corre `npm run e2e -w @vortex-lang/playground`. O `playwright` é _devDependency_ do playground com versão exata (1.63.0), para a CI e o ambiente local usarem o mesmo browser; é a única dependência nova e só serve ao teste. O `validate` continua sem browser e é independente do _job_ `e2e`. Isto substitui a parte de D-75 que deixava o teste de browser fora da CI.                                                                                                                                                                                                                                                                                                                                                                             |
| D-81 | Que erros dá uma chave de mapa sem aspas (`{ nome: 1 }`)?                                                                                                                                         | Um só, `invalid_map_key`, por chave. Quando o _token_ onde devia estar a chave é um nome, uma palavra-chave ou um número **e** a seguir vem `:`, o parser regista o erro, lê a entrada como se a chave tivesse aspas e continua; assim o mapa não gera um segundo erro falso e os erros seguintes do programa aparecem. Sem `:` a seguir (`{ a }`) mantém-se a recuperação por instrução (um erro e descarta até ao fim da instrução). A linguagem não muda: o programa continua inválido.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
