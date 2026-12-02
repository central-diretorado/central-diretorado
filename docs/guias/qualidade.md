# Qualidade e CI

`npm run verificar` roda localmente o mesmo que a CI.

| Etapa              | Ferramenta                                     | Por quê                                                                                            |
| ------------------ | ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Formato            | Prettier (`.prettierrc.json`, 120 colunas)     | Diferenças de PR só com o que importa                                                              |
| Lint               | oxlint com regras de tipos (`.oxlintrc.json`)  | Pega promessas soltas, `any`, `eval`, `dangerouslySetInnerHTML`, regex de controle, acessibilidade |
| Tipos              | TypeScript 6 estrito em todos os pacotes       | [ADR 0003](../adr/0003-typescript-estrito.md)                                                      |
| Testes             | Vitest + Testcontainers                        | [ADR 0019](../adr/0019-testes.md)                                                                  |
| Auditoria          | `npm audit --omit=dev --audit-level=high`      | Vulnerabilidade alta/crítica conhecida bloqueia                                                    |
| Dependências       | Revisão de dependências (PR)                   | Bloqueia pacote novo com vulnerabilidade alta                                                      |
| Segurança estática | CodeQL `security-extended` (PR, main, semanal) | Injeção, XSS, SSRF, criptografia fraca                                                             |
| Imagens            | Build Docker de cada serviço e da web          | O Dockerfile não quebra sem ninguém ver                                                            |

Regras de lint ligadas de propósito (não desligue sem ADR): `no-floating-promises`, `no-misused-promises`,
`no-explicit-any`, `no-eval`, `no-implied-eval`, `no-new-func`, `react/no-danger`, `react/jsx-no-script-url`.
Exceção pontual: comentário `// oxlint-disable-next-line <regra> -- motivo`.

Workflows em `.github/workflows`: ações fixadas por SHA, permissões mínimas (`contents: read`), sem segredos.
Dependabot semanal com espera de 7 dias e grupos (NestJS, Better Auth, Expo, Next/React, Drizzle, testes). Versões
maiores de TypeScript e PostgreSQL ficam de fora até avaliação
([dependências](../seguranca/dependencias.md#versões-maiores-que-exigem-avaliação)).

## Ao abrir um PR

Siga o checklist do modelo de PR (`.github/pull_request_template.md`).
