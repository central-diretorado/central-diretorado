# 0001 — Registrar decisões em ADRs

- Situação: Aceita
- Data: 2026-12-01

## Contexto

O sistema será desenvolvido por mais de uma pessoa, e a prioridade declarada é segurança. Decisões de
segurança sem explicação costumam ser desfeitas por quem não conhece o motivo ("por que não posso
simplesmente conectar com o usuário postgres?"). A pessoa responsável pediu que **tudo seja documentado
com o porquê**.

## Decisão

- Toda decisão de arquitetura, segurança ou tecnologia vira um ADR curto em `docs/adr/`.
- O código importante tem comentários explicando o **porquê** (não o "o quê"), apontando para o ADR ou
  documento correspondente.
- Pull request que muda comportamento atualiza a documentação na mesma mudança (checklist do PR).

## Alternativas consideradas

- Wiki externa: separa documentação do código e envelhece sem ninguém perceber.
- Só comentários no código: não dão a visão de conjunto nem registram alternativas descartadas.

## Consequências

- Mais texto para manter; em troca, quem chega entende o sistema sem depender de memória oral.
- Revisão de PR também revisa documentação.
