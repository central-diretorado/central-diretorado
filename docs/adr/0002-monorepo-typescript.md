# 0002 — Monorepo TypeScript com npm workspaces

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Stack definida pela pessoa responsável: **TypeScript** na web (Next.js), no app (Expo) e no back-end
(NestJS). Os três precisam concordar sobre formatos de dados, papéis e permissões. Com microsserviços
([0005](0005-microsservicos.md)), há ainda vários serviços compartilhando infraestrutura.

## Decisão

- Um único repositório (monorepo) com **npm workspaces**: `packages/*` (bibliotecas), `servicos/*`
  (back-end), `apps/*` (web e app) e `testes/*` (ponta a ponta).
- Ferramenta: o **npm** que já vem com o Node. O npm 11.20 já tem as defesas de cadeia de dependências
  de que precisamos (idade mínima, lista de scripts permitidos), ver [0004](0004-cadeia-de-dependencias.md).
- Bibliotecas internas são **compiladas** (`dist/`) e consumidas como pacotes (`@central/contratos`,
  `@central/nucleo`). Os scripts da raiz compilam na ordem certa.
- Node 26 (LTS) em todo lugar (`.nvmrc`, `engines`, imagens Docker).

## Alternativas consideradas

- **pnpm**: bom isolamento e defesas semelhantes, mas exige instalar mais uma ferramenta em cada máquina e
  na CI (o Node 26 não traz mais o Corepack). O npm atual cobre as defesas necessárias.
- **Repositórios separados por serviço**: autonomia máxima, mas duplica configuração e torna difícil mudar
  um contrato em todos os consumidores de uma vez. Pode ser revisto se os times crescerem (ver 0005).
- **Turborepo/Nx**: cache e orquestração de tarefas; desnecessários no tamanho atual (mais uma dependência).

## Consequências

- Uma mudança de contrato aparece em um único pull request, com todos os consumidores compilando juntos.
- Cada serviço continua com build e imagem próprios (deploy independente).
- `npm ci` na raiz instala tudo; o Dockerfile de cada serviço instala só o necessário (`--workspace`).
