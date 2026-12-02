# Serviço: gateway

Código: `servicos/gateway`. Porta padrão: 3333. Sem banco. Decisão: [ADR 0013](../adr/0013-gateway-e-token-de-contexto.md).

## Responsabilidades

- Única porta pública da API (`/api/*`), atrás do proxy reverso.
- Proteções de borda: cabeçalhos de segurança, CSRF, só JSON até 100 KB, limite de 300 requisições/min por IP real.
- Roteamento pela tabela `src/roteamento/rotas.ts` (fora dela: 404).
- Troca do cookie por token de contexto (rotas protegidas) e repasse com listas de cabeçalhos permitidos.
- `GET /api/saude` (vivo) e `GET /api/saude/pronto` (identidade e equipe respondem).

## Tabela de rotas

| Prefixo            | Destino    | Modo                                                                |
| ------------------ | ---------- | ------------------------------------------------------------------- |
| `/api/auth`        | identidade | autenticação (cookie, origem, chave do gateway; devolve Set-Cookie) |
| `/api/convites`    | identidade | pública (sem sessão; chave do gateway)                              |
| `/api/consultoras` | equipe     | protegida (token de contexto, sem cookie)                           |
| `/api/potenciais`  | equipe     | protegida (token de contexto, sem cookie)                           |

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#gateway).

## Adicionando rota para um serviço novo

1. Acrescente o prefixo em `rotas.ts` (e o destino em `Destino` + variável de ambiente com a URL interna).
2. Teste em `test/gateway.e2e-spec.ts` (roteamento e cabeçalhos) e na suíte ponta a ponta.
3. Documente aqui e em [api/referencia.md](../api/referencia.md).
