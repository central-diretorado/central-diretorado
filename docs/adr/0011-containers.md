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
- Processo roda como usuário **`node`** (sem root); arquivos da aplicação pertencem ao root (o processo não
  consegue alterá-los).
- `npm ci --ignore-scripts` no build; cache do npm compartilhado entre estágios (`--mount=type=cache`).
- No compose: `read_only: true`, `tmpfs` só onde precisa, `cap_drop: [ALL]`, `no-new-privileges`, redes
  **borda** e **interna** separadas, portas publicadas só em `127.0.0.1`.
- `HEALTHCHECK` em todas as imagens; migração roda como etapa separada (mesma imagem, outro comando).

## Consequências

- Imagens menores e com menos superfície; build reprodutível.
- Escrever em disco exige um `tmpfs` declarado (ex.: cache do Next).
- Varredura de vulnerabilidades das imagens (Trivy ou equivalente) é pendência para a CI.
