# 0003 — TypeScript estrito em todo o código

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Boa parte das falhas de segurança nasce de dados que "não deveriam" ser nulos, campos inesperados e
conversões silenciosas. O compilador pode pegar muitos desses casos antes de chegarem à produção.

## Decisão

- `tsconfig.base.json` com `strict`, `noUncheckedIndexedAccess` (acesso a lista/objeto pode ser
  `undefined`), `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`.
- TypeScript **6.0** (a última linha compatível com o typescript-eslint/oxlint e o Nest CLI; a 7.x, nativa
  em Go, ainda não é suportada por todo o ecossistema).
- `any` explícito é erro de lint; promessas soltas também (`no-floating-promises`, `no-misused-promises`).
- Dados de fora (HTTP, eventos, variáveis de ambiente) são validados com Zod antes de entrar no sistema
  ([0017](0017-contratos-zod.md)); tipos sozinhos não protegem em tempo de execução.

## Consequências

- Código um pouco mais verboso (checagens de `undefined`), em troca de menos erros em produção.
- `npm run typecheck` e o lint rodam na CI e bloqueiam o merge.
