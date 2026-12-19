# 0011 — Containers endurecidos

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Web e serviços rodam em container. Um container mal configurado transforma uma falha de aplicação em
controle do servidor.

## Decisão

- Um Dockerfile para todos os serviços (`servicos/Dockerfile`, `--build-arg SERVICO=...`) e um para a web.
- **Multi-stage**: a imagem final só tem `dist/`, migrações e dependências de produção.
- Imagem base `node:26-alpine` **fixada por digest**; o Dependabot propõe atualização.
- A imagem final **não tem npm nem npx** (apagados no estágio final; o processo roda com `node`). Desde 21/12/2026:
  o npm da imagem base traz dependências próprias, que recebem correção depois da imagem.
- O estágio final roda **`apk upgrade --no-cache`**. Desde 21/12/2026: o Alpine publica correções de pacotes do sistema
  antes de a imagem `node` ser reconstruída com elas, e o Trivy barrava as imagens por falhas que já tinham correção.
  Custo aceito pelo responsável: essa camada deixa de ser fixada pelo digest, e dois builds em dias diferentes podem
  sair com versões diferentes dos pacotes do Alpine (só correções, dentro da mesma versão do Alpine). O que foi para
  a imagem aparece na varredura do Trivy de cada build. Alternativas descartadas: esperar a imagem base (sem
  prazo, e com mais 7 dias de idade mínima) e exceção no `.trivyignore`, que esconde a falha.
- Processo roda como usuário **`node`** (sem root); arquivos da aplicação pertencem ao root (o processo não
  consegue alterá-los).
- `npm ci --ignore-scripts` no build; cache do npm compartilhado entre estágios (`--mount=type=cache`).
- No compose: `read_only: true`, `tmpfs` só onde precisa, `cap_drop: [ALL]`, `no-new-privileges`, redes
  **borda** e **interna** separadas, portas publicadas só em `127.0.0.1`.
- `HEALTHCHECK` em todas as imagens; migração roda como etapa separada (mesma imagem, outro comando).

## Consequências

- Imagens menores e com menos superfície; build reprodutível.
- Escrever em disco exige um `tmpfs` declarado (ex.: cache do Next).
- Varredura de vulnerabilidades das imagens: Trivy na CI e toda semana, desde 19/12/2026
  ([ADR 0034](0034-trivy-nas-imagens.md)).

## Atualização de 19/12/2026: dependências de produção são só as que o serviço alcança

"Dependências de produção" não bastava: o `npm ci --omit=dev` mantém os peers opcionais que já estão no lockfile, e
o better-auth declara o Next.js, o React, o vitest e o drizzle-kit (o `@better-auth/expo`, o Expo). A imagem de cada
serviço levava esses pacotes sem que nada os executasse. Agora o estágio de dependências de produção do
`servicos/Dockerfile` roda o `scripts/podar-dependencias.mjs`, que apaga o que os workspaces da imagem não alcançam
pelas dependências obrigatórias e falha se faltar uma delas. Detalhes e medidas:
[dependências](../seguranca/dependencias.md#imagens-de-produção-só-o-que-o-serviço-alcança).

Alternativas descartadas: `--omit=peer` e `npm prune`, que não tiram esses pacotes (testado com o npm 11); apagar
uma lista fixa de pastas, que fica velha a cada dependência nova; `--omit=optional`, que tiraria também os binários
por plataforma de que algumas dependências precisam.
