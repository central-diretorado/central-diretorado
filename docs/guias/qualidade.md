# Qualidade e CI

`npm run verificar` roda localmente o mesmo que a CI.

| Etapa              | Ferramenta                                    | Por quê                                                                                            |
| ------------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Formato            | Prettier (`.prettierrc.json`, 120 colunas)    | Diferenças de PR só com o que importa                                                              |
| Lint               | oxlint com regras de tipos (`.oxlintrc.json`) | Pega promessas soltas, `any`, `eval`, `dangerouslySetInnerHTML`, regex de controle, acessibilidade |
| Tipos              | TypeScript 6 estrito em todos os pacotes      | [ADR 0003](../adr/0003-typescript-estrito.md)                                                      |
| Testes             | Vitest + Testcontainers; `node --test`        | [ADR 0019](../adr/0019-testes.md). Os scripts de `scripts/` são testados sem dependências          |
| Lockfile           | `scripts/verificar-lockfile.mjs`              | Versão nova com menos de 7 dias ou pacote fora do registro bloqueia; o `npm ci` não confere        |
| Auditoria          | `npm audit --audit-level=high`                | Vulnerabilidade alta/crítica conhecida bloqueia, inclusive em dependência de desenvolvimento       |
| Segurança estática | Nenhuma por ora (lacuna)                      | O CodeQL exige licença paga em repositório privado ([ADR 0022](../adr/0022-seguranca-da-ci.md))    |
| Imagens            | Build Docker de cada serviço e da web         | O Dockerfile não quebra sem ninguém ver                                                            |

`lint`, `typecheck` e `test` compilam antes os pacotes e os serviços (`npm run compilar`). Eles exportam o
`dist`, de onde vêm os tipos e o código que os outros importam; os testes ponta a ponta, por exemplo, importam o
`app` de cada serviço. Sem essa compilação, num checkout limpo como o da CI, o lint com tipos enxergava `any` no
lugar dos tipos importados e o typecheck não achava os serviços. Cada comando compila de novo (cerca de meio
minuto): é o preço de cada um funcionar sozinho.

Regras de lint ligadas de propósito (não desligue sem ADR): `no-floating-promises`, `no-misused-promises`,
`no-explicit-any`, `no-eval`, `no-implied-eval`, `no-new-func`, `react/no-danger`, `react/jsx-no-script-url`.
Exceção pontual: comentário `// oxlint-disable-next-line <regra> -- motivo`.

Workflows em `.github/workflows`: ações fixadas por SHA, permissões mínimas (`contents: read`), sem segredos.
Dependabot semanal com espera de 7 dias e grupos (NestJS, Better Auth, Expo, Next/React, Drizzle, testes). Versões
maiores de TypeScript e PostgreSQL ficam de fora até avaliação
([dependências](../seguranca/dependencias.md#versões-maiores-que-exigem-avaliação)). Os alertas e as correções de
segurança do Dependabot estão ligados no repositório. Os PRs de correção não esperam os 7 dias, e a verificação
do lockfile pode recusá-los ([o que fazer](../seguranca/dependencias.md#correções-de-segurança-do-dependabot)).

## Ao abrir um PR

Siga o checklist do modelo de PR (`.github/pull_request_template.md`).
