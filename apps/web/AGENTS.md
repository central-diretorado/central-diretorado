<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Regras deste projeto

Este trecho fica fora do bloco gerado pelo Next e não é regravado. As regras gerais estão no `AGENTS.md`
da raiz do repositório. Na web, valem também:

- Os dados das páginas são lidos pelo servidor (`buscarNaApi`, em `src/lib/api-servidor.ts`).
- Dado de outro serviço que não é o assunto da página (nomes, um resumo no painel, uma seção do perfil) usa
  `buscarNaApiSeDisponivel`: se aquele serviço cair, a página abre com um aviso no lugar dessa parte
  (ADR 0021).
- Formulários enviam com `enviarParaApi` (`src/lib/api-cliente.ts`). O navegador só fala com `/api` do
  mesmo domínio, nunca com serviços internos.
- Sem `style={{...}}`, `<script>` inline nem `dangerouslySetInnerHTML`, porque a CSP com nonce
  (`src/proxy.ts` e `src/lib/csp.ts`) os bloqueia. Use CSS Modules.
- Destino de redirecionamento vindo de fora (parâmetro de URL) só passa por `destinoSeguro`
  (`src/lib/destino-seguro.ts`).
- Esconder um botão por papel é só conveniência: quem decide o acesso é a API.
- Detalhes em `docs/web/estilo.md` e na ADR 0010.
