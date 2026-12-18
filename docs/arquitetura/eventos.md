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
| `<servico>.eventos`            | fila durável          | Uma por serviço consumidor, ligada aos tipos que ele trata.     |
| `<servico>.eventos.dlq`        | fila durável          | Fila de mortos: o que o consumidor recusa fica aqui 30 dias.    |

Tudo é criado pela **infraestrutura** ([infra/rabbitmq/definicoes.json](../../infra/rabbitmq/definicoes.json)),
não pelos serviços. Cada serviço tem **usuário próprio** com o mínimo de permissão:

| Usuário           | configure | write (publicar)                                      | read (consumir)              |
| ----------------- | --------- | ----------------------------------------------------- | ---------------------------- |
| `equipe`          | nada      | `^central\.eventos$`                                  | `^equipe\.eventos$`          |
| `execucao`        | nada      | `^central\.eventos$`                                  | `^execucao\.eventos$`        |
| `desenvolvimento` | nada      | `^central\.eventos$`                                  | `^desenvolvimento\.eventos$` |
| `identidade`      | nada      | `^central\.eventos# Eventos entre serviços (RabbitMQ) |

Regras que cruzam áreas do PDF — por exemplo, "um início confirmado entra no cadastro de consultoras e
nas metas do mês" — envolvem serviços diferentes. Em vez de um serviço chamar o outro (acoplamento: um
fora do ar trava o outro), o dono do dado **publica um evento** e quem se interessa **consome**.
Decisão: [ADR 0015](../adr/0015-mensageria-rabbitmq-outbox.md).

## Topologia

| Elemento                       | Tipo                  | Para quê                                                        |
| ------------------------------ | --------------------- | --------------------------------------------------------------- |
| `central.eventos`              | troca _topic_         | Todos os eventos. A routing key é o tipo (`consultora.criada`). |
| `central.eventos.nao-roteados` | troca _fanout_ + fila | Evento que nenhuma fila assinou fica aqui (no máx. 10 000).     |
| `<servico>.eventos`            | fila durável          | Uma por serviço consumidor, ligada aos tipos que ele trata.     |
| `<servico>.eventos.dlq`        | fila durável          | Fila de mortos: o que o consumidor recusa fica aqui 30 dias.    |

Tudo é criado pela **infraestrutura** ([infra/rabbitmq/definicoes.json](../../infra/rabbitmq/definicoes.json)),
não pelos serviços. Cada serviço tem **usuário próprio** com o mínimo de permissão:

| Usuário                                                  | configure | write (publicar)     | read (consumir)              |
| -------------------------------------------------------- | --------- | -------------------- | ---------------------------- |
| `equipe`                                                 | nada      | `^central\.eventos$` | `^equipe\.eventos$`          |
| `execucao`                                               | nada      | `^central\.eventos$` | `^execucao\.eventos$`        |
| `desenvolvimento`                                        | nada      | `^central\.eventos$` | `^desenvolvimento\.eventos$` |
| `^identidade\.eventos# Eventos entre serviços (RabbitMQ) |

Regras que cruzam áreas do PDF — por exemplo, "um início confirmado entra no cadastro de consultoras e
nas metas do mês" — envolvem serviços diferentes. Em vez de um serviço chamar o outro (acoplamento: um
fora do ar trava o outro), o dono do dado **publica um evento** e quem se interessa **consome**.
Decisão: [ADR 0015](../adr/0015-mensageria-rabbitmq-outbox.md).

## Topologia

| Elemento                       | Tipo                  | Para quê                                                        |
| ------------------------------ | --------------------- | --------------------------------------------------------------- |
| `central.eventos`              | troca _topic_         | Todos os eventos. A routing key é o tipo (`consultora.criada`). |
| `central.eventos.nao-roteados` | troca _fanout_ + fila | Evento que nenhuma fila assinou fica aqui (no máx. 10 000).     |
| `<servico>.eventos`            | fila durável          | Uma por serviço consumidor, ligada aos tipos que ele trata.     |
| `<servico>.eventos.dlq`        | fila durável          | Fila de mortos: o que o consumidor recusa fica aqui 30 dias.    |

Tudo é criado pela **infraestrutura** ([infra/rabbitmq/definicoes.json](../../infra/rabbitmq/definicoes.json)),
não pelos serviços. Cada serviço tem **usuário próprio** com o mínimo de permissão:

| Usuário           | configure | write (publicar)     | read (consumir)              |
| ----------------- | --------- | -------------------- | ---------------------------- |
| `equipe`          | nada      | `^central\.eventos$` | `^equipe\.eventos$`          |
| `execucao`        | nada      | `^central\.eventos$` | `^execucao\.eventos$`        |
| `desenvolvimento` | nada      | `^central\.eventos$` | `^desenvolvimento\.eventos$` |

      |

Um serviço comprometido não consegue criar filas, apagar a topologia nem ler a fila de outro serviço (testes:
`servicos/equipe/test/eventos.e2e-spec.ts` e `servicos/*/test/consumo.e2e-spec.ts`). Hoje as filas de equipe,
execução e desenvolvimento recebem só `titular.eliminacao_pedida`, e a da identidade só
`titular.eliminacao_concluida` (ADR 0032).

Os testes de integração carregam o mesmo `definicoes.json` no RabbitMQ do Testcontainers: o que eles testam é a
topologia do ambiente local.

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

Propriedades AMQP: `persistent`, `messageId` = `id`, `type` = `tipo`, `appId` = origem e `userId` = usuário do
serviço no RabbitMQ. O broker recusa a publicação cujo `userId` não é o do login, então ele prova quem publicou.

**Minimização de dados (LGPD):** telefone, e-mail e observações **não** trafegam no barramento.

Eventos publicados hoje (serviço de equipe): `consultora.criada`, `consultora.atualizada`,
`consultora.arquivada`, `consultora.reativada` (desarquivamento do cadastro), `potencial.convertido` (início
confirmado, só com ids e datas: é por ele que o serviço de metas vai contar os inícios do mês) e
`reativacao.confirmada` (o status oficial de uma consultora em acompanhamento passou a ativo; leva ids, o status e a
data, para metas e painel; [ADR 0025](../adr/0025-reativacao-confirmada-pelo-status-oficial.md)).

Pedidos de titulares ([ADR 0032](../adr/0032-pedidos-de-titulares.md)), só com IDs, o protocolo e contagens:

- `titular.eliminacao_pedida` (identidade: a diretora registrou um pedido de eliminação ou uma oposição aceita). É o
  primeiro evento consumido: equipe, execução e desenvolvimento anotam a pendência em `anonimizacao_pendente`. A
  identidade o publica ao registrar o pedido (`POST /api/titulares/identidade/pedidos`), na transação do pedido. Leva o protocolo do pedido, que a pendência guarda e que
  entra na chave do registro de exclusões;
- `titular.eliminacao_concluida` (cada serviço: a parte dele terminou, com quantos registros anonimizou e apagou).
  Quem grava é a manutenção, na caixa de saída do serviço; o relay do serviço no ar publica, e a manutenção não tem
  credencial do RabbitMQ. Sai da equipe, da execução e do desenvolvimento. A identidade consome: anota o andamento
  do pedido e, com os quatro serviços concluídos, deixa o pedido pronto e grava a entrada "concluído" na lista de
  pedidos atendidos.

## Consumo

`ConsumidorRabbitMq` (`packages/nucleo/src/mensageria/consumidor-rabbitmq.ts`) consome a fila do serviço com
confirmação manual e uma mensagem por vez (prefetch 1). Para cada mensagem:

1. valida o envelope com `envelopeDeEventoSchema`, acha o tratador do tipo e confere a versão;
2. confere quem publicou: o `userId` da mensagem e a `origem` do envelope têm de ser o mesmo serviço, e um dos que
   publicam o evento (`titular.eliminacao_pedida`: só a identidade; `titular.eliminacao_concluida`: equipe, execução
   e desenvolvimento). O broker garante o `userId`, então um serviço comprometido não consegue pedir eliminação em
   nome da identidade nem concluir em nome de outro serviço;
3. valida os `dados` com o schema do tipo;
4. abre a transação **com a unidade do envelope** (`naUnidade`, sob o RLS, autor "Consumidor de eventos") e grava o
   efeito junto com o registro de "já processado" (`OutboxInbox.processInTransaction`, tabela `nest_outbox.inbox`):
   efeito exatamente uma vez no banco;
5. confirma (ack) só depois do commit.

| O que deu errado                                                                 | O que acontece                                                 |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Envelope, tipo, versão, publicador ou dados fora do contrato                     | Rejeita sem devolver: a mensagem vai para a fila de mortos     |
| Erro do banco que não passa sozinho (ex.: restrição violada, falta de permissão) | Idem                                                           |
| Banco fora do ar ou conexão que caiu (SQLSTATE 08xxx, 57P01 a 57P03, conflito)   | Espera 5 s e devolve à fila; o consumo para até o banco voltar |

O log diz o motivo, com o `id` e o `tipo` do evento. Os `dados` nunca vão para o log.

O consumidor começa depois da verificação de partida do banco (`BancoModule`, global, roda antes) e para antes de o
pool fechar. Mensagem em andamento no desligamento volta para a fila.

**Tratar um evento novo:**

1. no serviço dono, o contrato em `packages/contratos/src/eventos.ts`;
2. no consumidor, um tratador com `definirTratador({ tipo, versoes, publicador, dados, tratar })`, na lista do
   `ConsumidorRabbitMq` do `mensageria.module.ts`;
3. a ligação da troca com a fila do serviço em `infra/rabbitmq/definicoes.json` (e no RabbitMQ de produção);
4. um teste com o RabbitMQ real, incluindo a mesma mensagem entregue duas vezes e o publicador errado
   (modelo: `servicos/equipe/test/consumo.e2e-spec.ts`).

## Operação

- Painel do RabbitMQ local: http://localhost:15672 (`admin` / `admin-dev`, só desenvolvimento).
- Eventos não publicados: `select count(*) from nest_outbox.messages` no banco do serviço.
- Eventos mortos na publicação: `nest_outbox.dead_letters` (o pacote oferece `OutboxDeadLetters` para
  listar/reenfileirar).
- Mensagens recusadas no consumo: a fila `<servico>.eventos.dlq`, no painel do RabbitMQ. O log "Evento recusado" diz
  o motivo. Corrigida a causa, mova a mensagem de volta para `<servico>.eventos` pelo painel. A mensagem sai sozinha
  depois de 30 dias (policy `filas-de-mortos-30-dias` do `definicoes.json`, ADR 0032): um pedido de eliminação
  recusado leva os IDs da pessoa, e a fila não pode guardá-los para sempre. A policy, e não o argumento `x-message-ttl`
  da fila, porque o RabbitMQ recusa redeclarar uma fila existente com outro argumento; a policy muda sem recriar a fila.
- "Já processado": `nest_outbox.inbox`, uma linha por evento consumido. O próprio serviço apaga as linhas com mais
  de 90 dias, a cada 6 horas (`LimpezaDaCaixaDeEntrada`, no `mensageria.module.ts`;
  [ADR 0015](../adr/0015-mensageria-rabbitmq-outbox.md#limpeza-do-já-processado-atualização-de-18122026)). O log
  "Caixa de entrada limpa" diz quantas saíram; "Falha na limpeza da caixa de entrada", que a rodada falhou e a
  próxima tenta de novo.
