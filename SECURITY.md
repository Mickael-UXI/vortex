# Segurança

## Reportar uma vulnerabilidade

Não abras um _issue_ público para falhas de segurança. Usa a opção **Report a vulnerability**
(_Security advisories_) do repositório no GitHub e inclui o programa Vortex (ou os passos) que
reproduz o problema, a versão e o ambiente (Node ou browser).

## O que é e não é uma falha

A Vortex foi desenhada para correr programas **não confiáveis**, com estes limites:

- O `core` não tem acesso a ficheiros, rede, `eval` nem a outros globais do anfitrião: só vê o que o
  anfitrião injeta (`output`, `resolver`, `random`, `clock`). Limita passos, profundidade de chamadas,
  saída e o tamanho de cada lista ou texto.
- O pacote `@vortex-lang/sandbox` corre cada execução num _Worker_ que pode ser terminado
  (_timeout_ e cancelamento).
- **Limite conhecido:** num browser não há como limitar a memória total de um _Worker_; só valem o
  limite de cada coleção e o _timeout_ (ver `docs/spec.md` §9.2).

São falhas: sair destes limites (aceder a algo que o anfitrião não injetou, um programa que o
`timeout` não consegue terminar, execução de código fora do programa), ou um ataque a partir de um link
de partilha do playground. Um programa que simplesmente demora ou gasta CPU dentro dos limites não é.

## Versões suportadas

Só a última versão publicada no ramo `main` recebe correções.
