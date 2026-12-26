# Serviço: gateway

Código: `servicos/gateway`. Porta padrão: 3333. Sem banco. Decisão: [ADR 0013](../adr/0013-gateway-e-token-de-contexto.md).

## Responsabilidades

- Única porta pública da API (`/api/*`), atrás do proxy reverso.
- Proteções de borda: cabeçalhos de segurança, CSRF, só JSON até 100 KB, limite de 300 requisições/min por IP real.
- Roteamento pela tabela `src/roteamento/rotas.ts` (fora dela: 404).
- Troca do cookie por token de contexto (rotas protegidas) e repasse com listas de cabeçalhos permitidos.
- `GET /api/saude` (vivo) e `GET /api/saude/pronto` (identidade, equipe, execução e desenvolvimento respondem).

## Tabela de rotas

| Prefixo                          | Destino         | Modo                                                                |
| -------------------------------- | --------------- | ------------------------------------------------------------------- |
| `/api/auth`                      | identidade      | autenticação (cookie, origem, chave do gateway; devolve Set-Cookie) |
| `/api/convites`                  | identidade      | pública (sem sessão; chave do gateway)                              |
| `/api/consultoras`               | equipe          | protegida (token de contexto, sem cookie)                           |
| `/api/potenciais`                | equipe          | protegida (token de contexto, sem cookie)                           |
| `/api/reativacao`                | equipe          | protegida (token de contexto, sem cookie)                           |
| `/api/tarefas`                   | execução        | protegida (token de contexto, sem cookie)                           |
| `/api/agenda`                    | execução        | protegida (token de contexto, sem cookie)                           |
| `/api/clientes`                  | execução        | protegida (token de contexto, sem cookie)                           |
| `/api/produtos`                  | execução        | protegida (token de contexto, sem cookie)                           |
| `/api/vendas`                    | execução        | protegida (token de contexto, sem cookie)                           |
| `/api/roteiros`                  | execução        | protegida (token de contexto, sem cookie)                           |
| `/api/cursos`                    | desenvolvimento | protegida (token de contexto, sem cookie)                           |
| `/api/metas`                     | desenvolvimento | protegida (token de contexto, sem cookie)                           |
| `/api/trilhas`                   | desenvolvimento | protegida (token de contexto, sem cookie)                           |
| `/api/titulares/equipe`          | equipe          | protegida (token de contexto, sem cookie)                           |
| `/api/titulares/execucao`        | execução        | protegida (token de contexto, sem cookie)                           |
| `/api/titulares/desenvolvimento` | desenvolvimento | protegida (token de contexto, sem cookie)                           |

Os pedidos de titulares têm um prefixo por serviço, porque cada serviço exporta o que é dele
([ADR 0032](../adr/0032-pedidos-de-titulares.md)). O prefixo da identidade entra junto com os pedidos.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#gateway).

## Adicionando rota para um serviço novo

1. Acrescente o prefixo em `rotas.ts`. Serviço novo: o destino entra em `Destino`, com variável de ambiente
   para a URL interna e o endereço no mapa `enderecos` do `gateway.controller.ts` (o tipo exige todos os
   destinos, então esquecer o endereço não compila) e na verificação de saúde (`app.module.ts`).
2. Teste em `test/gateway.e2e-spec.ts` (roteamento e cabeçalhos) e na suíte ponta a ponta.
3. Documente aqui e em [api/referencia.md](../api/referencia.md).
