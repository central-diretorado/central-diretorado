# syntax=docker/dockerfile:1
# Imagem da web (build a partir da RAIZ do monorepo: docker build -f apps/web/Dockerfile .)
# Usa a saída "standalone" do Next: só os arquivos rastreados como necessários vão para a imagem.
ARG IMAGEM_NODE=node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb

FROM ${IMAGEM_NODE} AS dependencias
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
RUN --mount=type=cache,target=/root/.npm npm ci --fetch-retries=6 --fetch-retry-mintimeout=5000 --fetch-retry-maxtimeout=60000 --workspace @central/contratos --workspace @central/web --ignore-scripts --no-audit --no-fund

FROM dependencias AS compilacao
# Telemetria do Next desligada (nada sai da nossa infraestrutura sem necessidade).
ENV NEXT_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY packages/contratos packages/contratos
COPY apps/web apps/web
RUN npm run build -w @central/contratos && npm run build -w @central/web

FROM ${IMAGEM_NODE} AS producao
# O npm (e o npx) só servem no build: a web roda com `node`. O apk upgrade traz as correções do Alpine que a imagem
# base ainda não incorporou. Motivos dos dois em servicos/Dockerfile e na ADR 0011.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
  && apk upgrade --no-cache
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=compilacao /app/apps/web/.next/standalone ./
COPY --from=compilacao /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=compilacao /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/icone.svg || exit 1
CMD ["node", "apps/web/server.js"]
