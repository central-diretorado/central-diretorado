# syntax=docker/dockerfile:1
# Imagem de QUALQUER serviço NestJS do monorepo (gateway, identidade, equipe, execucao, desenvolvimento...).
# Build a partir da RAIZ:  docker build -f servicos/Dockerfile --build-arg SERVICO=equipe -t central-equipe .
# Decisões de segurança: docs/adr/0011-containers.md
#
# Imagem base fixada por digest: o mesmo build hoje e daqui a um mês usa exatamente o mesmo sistema.
# O Dependabot abre PR quando sair atualização (inclusive de segurança) da imagem.
ARG IMAGEM_NODE=node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb

# ---- 1. Manifestos de todos os workspaces (o npm ci confere o lockfile contra todos eles) ---------
FROM ${IMAGEM_NODE} AS manifestos
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/contratos/package.json packages/contratos/
COPY packages/nucleo/package.json packages/nucleo/
COPY servicos/gateway/package.json servicos/gateway/
COPY servicos/identidade/package.json servicos/identidade/
COPY servicos/equipe/package.json servicos/equipe/
COPY servicos/execucao/package.json servicos/execucao/
COPY servicos/desenvolvimento/package.json servicos/desenvolvimento/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY testes/ponta-a-ponta/package.json testes/ponta-a-ponta/

# ---- 2. Compilação (com dependências de desenvolvimento) ------------------------------------------
FROM manifestos AS compilacao
ARG SERVICO
RUN test -n "$SERVICO" || (echo "Informe --build-arg SERVICO=<gateway|identidade|equipe|execucao|desenvolvimento>" && exit 1)
# --ignore-scripts: nenhum script de instalação de dependência roda dentro do build.
# O cache do npm (--mount=type=cache) é compartilhado entre estágios e builds: menos download, menos falha de rede.
RUN --mount=type=cache,target=/root/.npm npm ci --fetch-retries=6 --fetch-retry-mintimeout=5000 --fetch-retry-maxtimeout=60000 --workspace @central/contratos --workspace @central/nucleo --workspace @central/${SERVICO} --ignore-scripts --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages/contratos packages/contratos
COPY packages/nucleo packages/nucleo
COPY servicos/${SERVICO} servicos/${SERVICO}
RUN npm run build -w @central/contratos && npm run build -w @central/nucleo && npm run build -w @central/${SERVICO} \
    && mkdir -p servicos/${SERVICO}/drizzle

# ---- 2b. Seed da demonstração: só para o alvo "demo" (docs/guias/demonstracao.md) -----------------
# O seed (servicos/<serviço>/demo/) compila junto com o src numa pasta à parte (dist-demo), fora do dist. Este
# estágio só é construído quando o alvo é "demo": a imagem de produção não leva o código do seed.
FROM compilacao AS compilacao-demo
ARG SERVICO
RUN test -f "servicos/${SERVICO}/tsconfig.demo.json" || (echo "O serviço ${SERVICO} não tem seed de demonstração." && exit 1)
RUN node node_modules/typescript/bin/tsc -p servicos/${SERVICO}/tsconfig.demo.json

# ---- 3. Só dependências de produção --------------------------------------------------------------
FROM manifestos AS dependencias-de-producao
ARG SERVICO
RUN --mount=type=cache,target=/root/.npm npm ci --fetch-retries=6 --fetch-retry-mintimeout=5000 --fetch-retry-maxtimeout=60000 --workspace @central/contratos --workspace @central/nucleo --workspace @central/${SERVICO} --omit=dev --ignore-scripts --no-audit --no-fund \
    && mkdir -p servicos/${SERVICO}/node_modules
# O --omit=dev mantém os peers opcionais que já estão no lockfile (next, react, vitest, drizzle-kit e o que eles
# trazem, pelo better-auth). Aqui sai tudo o que os três workspaces não alcançam pelas dependências obrigatórias:
# a imagem leva só o que o serviço usa (docs/seguranca/dependencias.md).
COPY scripts/podar-dependencias.mjs scripts/
RUN node scripts/podar-dependencias.mjs . packages/contratos packages/nucleo servicos/${SERVICO}

# ---- 4. Base das imagens finais: só o necessário para rodar ---------------------------------------
FROM ${IMAGEM_NODE} AS base-de-execucao
ARG SERVICO
ENV NODE_ENV=production
# O npm (e o npx) só servem no build: o serviço roda com `node`. Sem eles, a imagem final não leva as dependências
# do próprio npm, que chegam com a imagem base e atrasam as correções em relação a ela.
# O apk upgrade traz as correções do Alpine que a imagem base ainda não incorporou (ADR 0011: esta camada deixa de ser
# fixada pelo digest; dois builds em dias diferentes podem ter versões diferentes dos pacotes do sistema).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
  && apk upgrade --no-cache
WORKDIR /app
# Arquivos pertencem ao root e o processo roda como "node": o próprio serviço não consegue se alterar.
COPY --from=dependencias-de-producao /app/node_modules ./node_modules
COPY --from=dependencias-de-producao /app/package.json ./
# Dependências que o npm instala dentro do próprio serviço, e não na raiz, quando outro workspace usa o mesmo pacote
# (ex.: @better-auth/expo, também no app mobile). Sem esta cópia, o serviço não acha o pacote e não sobe.
COPY --from=dependencias-de-producao /app/servicos/${SERVICO}/node_modules servicos/${SERVICO}/node_modules
COPY --from=compilacao /app/packages/contratos/package.json packages/contratos/
COPY --from=compilacao /app/packages/contratos/dist packages/contratos/dist
COPY --from=compilacao /app/packages/nucleo/package.json packages/nucleo/
COPY --from=compilacao /app/packages/nucleo/dist packages/nucleo/dist
COPY --from=compilacao /app/servicos/${SERVICO}/package.json servicos/${SERVICO}/
COPY --from=compilacao /app/servicos/${SERVICO}/dist servicos/${SERVICO}/dist
# Migrações SQL (vazio nos serviços sem banco, como o gateway).
COPY --from=compilacao /app/servicos/${SERVICO}/drizzle servicos/${SERVICO}/drizzle
WORKDIR /app/servicos/${SERVICO}
USER node
EXPOSE 3333
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORTA:-3333}/api/saude" || exit 1
CMD ["node", "dist/main.js"]

# ---- 5. Demonstração: a imagem de produção + o seed (só com --target demo, no infra/demo/compose.demo.yml) -----
FROM base-de-execucao AS demo
ARG SERVICO
COPY --from=compilacao-demo /app/servicos/${SERVICO}/dist-demo dist-demo

# ---- 6. Produção: o ÚLTIMO estágio, que é o padrão do `docker build` sem --target (CI e compose) ----------
FROM base-de-execucao AS producao
