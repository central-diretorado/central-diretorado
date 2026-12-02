# 0010 — Web Next.js no mesmo domínio da API, CSP com nonce

- Situação: Aceita
- Data: 2026-12-01

## Contexto

A web (Next.js em container) consome a API. Se a API ficasse em outro domínio, precisaríamos de CORS com
credenciais e cookies compartilhados entre subdomínios, o que amplia a superfície de ataque.

## Decisão

- **Um único domínio público.** O proxy reverso manda `/api/*` para o gateway e o resto para a web. Em
  desenvolvimento, o próprio Next encaminha `/api/*` para o gateway (só em dev). Cookies de primeira parte,
  **sem CORS**.
- Leituras nas páginas são feitas no **servidor** do Next (SSR), chamando o gateway pela rede interna com o
  cookie do usuário; formulários usam `fetch` para `/api/...` no mesmo domínio.
- **CSP com nonce por requisição** (`proxy.ts`): só executam scripts com o nonce da resposta; sem
  `unsafe-inline` nem `unsafe-eval` em produção; `frame-ancestors 'none'`. Por isso **toda página é dinâmica**.
- Demais cabeçalhos no `next.config.ts` (HSTS em produção, nosniff, `X-Frame-Options`, `Permissions-Policy`).
- `?voltar=` do login só aceita caminho interno (bloqueia open redirect; testado).
- Saída `standalone`, telemetria do Next desligada.

## Consequências

- Regra para o time: **nada de `style={{...}}`, `<script>` inline ou `dangerouslySetInnerHTML`** (o lint
  bloqueia o último). Use CSS Modules. Ver [web/estilo.md](../web/estilo.md).
- Em `next dev`, a ferramenta de desenvolvimento do Next gera avisos de CSP no console (estilos inline do
  próprio painel de dev); não acontece no build de produção.
- Verificação de 2026-12-02 no compose completo (build de produção atrás do Caddy): nenhuma violação de
  estilo. A única violação encontrada era o teste de `eval` do Zod nas telas com formulário, resolvido pela
  [ADR 0020](0020-zod-sem-compilacao.md).
