# Eventos entre serviços (RabbitMQ)

Regras que cruzam áreas do PDF — por exemplo, "um início confirmado entra no cadastro de consultoras e
nas metas do mês" — envolvem serviços diferentes. Em vez de um serviço chamar o outro (acoplamento: um
fora do ar trava o outro), o dono do dado **publica um evento** e quem se interessa **consome**.
Decisão: [ADR 0015](../adr/0015-mensageria-rabbitmq-outbox.md).

## Topologia

| Elemento                       | Tipo                  | Para quê                                                        |
| ------------------------------ | --------------------- | --------------------------------------------------------------- |
| `central.eventos`              | troca _topic_         | Todos os eventos. A routing key é o tipo (`consultora.criada`). |
| `central.eventos.nao-roteados` | troca _fanout_ + fila | Evento que nenhuma fila assinou fica aqui (no máx. 10 000).     |
| `<servico>.eventos` (futuro)   | fila durável          | Uma por serviço consumidor, ligada aos padrões que ele assina.  |

Tudo é criado pela **infraestrutura** ([infra/rabbitmq/definicoes.json](../../infra/rabbitmq/definicoes.json)),
não pelos serviços. Cada serviço tem **usuário próprio** com o mínimo de permissão:

| Usuário  | configure | write (publicar)     | read (consumir)     |
| -------- | --------- | -------------------- | ------------------- |
| `equipe` | nada      | `^central\.eventos$` | nada (por enquanto) |

Um serviço comprometido não consegue criar filas, apagar a topologia nem ler eventos que não são dele
(teste: `servicos/equipe/test/eventos.e2e-spec.ts`).

## Publicação sem perder evento: caixa de saída

```mermaid
sequenceDiagram
  participant S as Serviço (equipe)
  participant BD as PostgreSQL (equipe)
  participant R as Relay (@nestjs/outbox)
  participant MQ as RabbitMQ
  S->>BD: BEGIN; UPDATE consultora...; INSERT nest_outbox.messages; COMMIT
  S->>R: notify() (acorda o relay)
  R->>BD: reivindica mensagens pendentes (lease, SKIP LOCKED)
  R->>MQ: publish persistente em canal de CONFIRMAÇÃO
  MQ-->>R: confirmado
  R->>BD: marca como publicada
```

- Dado e evento nascem **na mesma transação**: ou existem os dois, ou nenhum (teste: alteração recusada
  não publica evento).
- O relay só marca como publicado depois da **confirmação do broker** (`TransporteRabbitMq`, em
  `packages/nucleo/src/mensageria`). Broker fora do ar: novas tentativas com espera crescente (1 s a
  5 min); após 20, o evento vai para `nest_outbox.dead_letters` para análise.
- Eventos da mesma consultora saem na ordem em que aconteceram (chave de ordenação = ID da consultora).
- Garantia: **pelo menos uma vez**. Duplicatas são possíveis e o consumidor deve descartá-las.

## Contrato (envelope)

Definido em `packages/contratos/src/eventos.ts`:

```jsonc
{
  "id": "0197...", // único: use para descartar entregas repetidas
  "tipo": "consultora.criada", // = routing key
  "versao": 1, // muda quando `dados` muda de forma incompatível
  "origem": "equipe",
  "unidadeId": "uuid", // o consumidor aplica o RLS com esta unidade
  "ocorridoEm": "2026-12-01T12:00:00.000Z",
  "dados": {
    "consultoraId": "uuid",
    "nome": "...",
    "codigoMk": "...",
    "statusOficial": "A3",
    "dataInicio": null,
    "iniciadoraId": null,
    "arquivada": false,
  },
}
```

Propriedades AMQP: `persistent`, `messageId` = `id`, `type` = `tipo`, `appId` = origem.

**Minimização de dados (LGPD):** telefone, e-mail e observações **não** trafegam no barramento.

Eventos publicados hoje (serviço de equipe): `consultora.criada`, `consultora.atualizada`,
`consultora.arquivada`, `consultora.reativada` (desarquivamento do cadastro), `potencial.convertido` (início
confirmado, só com ids e datas: é por ele que o serviço de metas vai contar os inícios do mês) e
`reativacao.confirmada` (o status oficial de uma consultora em acompanhamento passou a ativo; leva ids, o status e a
data, para metas e painel; [ADR 0025](../adr/0025-reativacao-confirmada-pelo-status-oficial.md)).

Contratos definidos, ainda sem publicador nem consumidor ([ADR 0032](../adr/0032-pedidos-de-titulares.md)):
`titular.eliminacao_pedida` (identidade: a diretora registrou um pedido de eliminação ou uma oposição aceita) e
`titular.eliminacao_concluida` (cada serviço: a parte dele terminou). Levam só IDs e contagens. Serão os primeiros
eventos consumidos: cada serviço com dado de titular terá a sua fila.

## Como escrever o primeiro consumidor (serviço de desenvolvimento, por exemplo)

1. Peça à infraestrutura: fila `desenvolvimento.eventos` ligada a `central.eventos` com os padrões que
   interessam (ex.: `consultora.*`), fila de mortos `desenvolvimento.eventos.dlq` e usuário
   `desenvolvimento` com `read` só na fila dele.
2. Consuma com confirmação manual (prefetch baixo). Para cada mensagem:
   - valide o envelope com `envelopeDeEventoSchema` e os `dados` com o schema do tipo;
   - abra a transação **com a unidade do envelope** (`naUnidade`) e grave o efeito **junto** com o registro
     de "já processado" (`OutboxInbox.processInTransaction(tx, consumidor, envelope.id, ...)` do
     `@nestjs/outbox`): processamento exatamente uma vez para os dados do banco;
   - confirme (ack) só depois do commit; erro inesperado → rejeite sem reenfileirar (vai para a DLQ).
3. Versões: aceite as `versao` que você conhece; desconhecida → DLQ e alerta.
4. Teste com RabbitMQ real (Testcontainers), incluindo a mesma mensagem entregue duas vezes.

## Operação

- Painel do RabbitMQ local: http://localhost:15672 (`admin` / `admin-dev`, só desenvolvimento).
- Eventos não publicados: `select count(*) from nest_outbox.messages` no banco do serviço.
- Eventos mortos: `nest_outbox.dead_letters` (o pacote oferece `OutboxDeadLetters` para listar/reenfileirar).
