# Criar um módulo ou um serviço

## Módulo novo dentro de um serviço existente (ex.: potenciais na equipe)

1. **Contrato** em `packages/contratos/src/<modulo>.ts`: schemas de entrada (`z.strictObject`), de resposta e
   tipos. Exporte no `index.ts`.
2. **Permissões** em `packages/contratos/src/permissoes.ts`: recurso + ações, e conceda aos papéis.
3. **Tabela** em `servicos/<servico>/src/<modulo>/<modulo>.schema.ts`:
   - `id: uuid().default(sql\`uuidv7()\`)`, `unidade_id uuid not null`;
   - `politicaDeIsolamentoPorUnidade('<tabela>')` e `.enableRLS()`;
   - FKs compostas `(unidade_id, x_id)` para referências dentro do serviço.
     Exporte em `src/banco/esquema.ts`.
4. **Migração**: gerada + manual com `FORCE ROW LEVEL SECURITY`, `GRANT` mínimo e gatilho de auditoria
   ([dados/migracoes.md](../dados/migracoes.md)). O serviço não sobe se faltar o RLS.
5. **Repositório** com operações que recebem `tx` (dentro de `naUnidade`), **filtrando também por
   `unidade_id`**; **serviço** com as regras; **controlador** com `@ExigePermissao` em toda rota e
   `@Contexto()` para unidade/usuário (nunca do corpo). As consultas de uma transação vão **uma depois da
   outra**, nunca com `Promise.all`: a transação tem uma conexão só, e o driver pg não aceita consultas
   simultâneas na mesma conexão (avisa no 8 e recusa no 9). Os testes de integração falham se isso acontecer
   ([testes.md](testes.md#regras)).
6. **Eventos** (se outra área precisar): tipo em `contratos/src/eventos.ts`, `outbox.add(tx, ...)` na mesma
   transação, dados mínimos.
7. **Gateway**: prefixo em `servicos/gateway/src/roteamento/rotas.ts`.
8. **Testes**: caminho feliz, validação, 401/403, 404 de outra unidade, RLS direto no banco, evento publicado.
9. **Documentação**: serviço, API, dados, controles de segurança, CHANGELOG; ADR se houve decisão.

## Serviço novo

O exemplo mais recente e mais enxuto é `servicos/desenvolvimento` (sem mensageria), criado a partir da execução.

1. Copie a estrutura de `servicos/desenvolvimento` (sem os cursos): `ambiente.ts`, `app.ts`, `app.module.ts`
   (com `provedoresGlobaisDoServico(GuardaDeContexto)`), `main.ts`, `banco/`, configs (`tsconfig*`, `nest-cli.json`,
   `vitest.config.ts`, `drizzle.config.ts`), `test/recusar-consultas-simultaneas.ts` e `package.json`
   (`@central/<servico>`).
2. Banco e papéis próprios: acrescente o nome na lista de `infra/postgres/init/01-papeis-e-bancos.sql` e nos
   testes (`test/preparar-ambiente.ts` do serviço e `testes/ponta-a-ponta`). Quem já tem o ambiente roda
   `npm run infra:atualizar-bancos`, que cria só o que falta.
3. Se publicar ou consumir eventos: usuário próprio no RabbitMQ (`infra/rabbitmq/definicoes.json`) com o
   mínimo: fila própria para ler, `central.eventos` para publicar, nada de `configure`.
4. Gateway: URL interna nova (`<SERVICO>_URL` no ambiente e no `.env.exemplo`), destino no mapa
   `enderecos` do controlador, rotas na tabela e saúde em `app.module.ts`.
5. Compose: serviço + migração (mesma imagem), rede `interna`, mesmos endurecimentos. Os Dockerfiles
   (`servicos/Dockerfile` e `apps/web/Dockerfile`) copiam o `package.json` de todo workspace: acrescente o novo.
6. Scripts da raiz: `servicos:compilar` e `banco:migrar` (`package.json`), `scripts/dev.mjs` e
   `scripts/configurar-ambiente.mjs` (o `.env` do serviço).
7. CI: incluir na matriz de imagens; testes ponta a ponta cobrindo o fluxo principal.
8. ADR se a divisão ou a tecnologia fugir do padrão; documentação em `docs/servicos/<servico>.md`.
