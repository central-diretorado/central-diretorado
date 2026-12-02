# 0015 — RabbitMQ com caixa de saída transacional

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Regras do PDF cruzam serviços (ex.: início confirmado entra no cadastro e nas metas). Publicar um evento
"depois do commit" perde eventos se o processo cair entre o commit e a publicação; publicar "antes" publica
eventos de alterações que deram errado.

## Decisão

- **RabbitMQ 4** (escolha da pessoa responsável): troca _topic_ `central.eventos`, routing key = tipo do evento.
- **Caixa de saída** com `@nestjs/outbox` (pacote oficial do NestJS): o evento é gravado na **mesma transação**
  do dado (`nest_outbox.messages`) e um relay publica depois, com novas tentativas e fila de mortos.
- Publicação com **confirmação do broker** (canal de confirmação via `amqp-connection-manager`; transporte
  próprio `TransporteRabbitMq` no `@central/nucleo`). O transporte padrão do Nest para RabbitMQ não confirma.
- Mensagens persistentes; **usuário por serviço** com permissão mínima; topologia criada pela infraestrutura.
- Consumidores (quando existirem) descartam duplicatas pelo `id` do envelope, gravando "já processado" na mesma
  transação do efeito (`OutboxInbox.processInTransaction`).
- Envelope versionado e com **dados mínimos** (sem contato pessoal).

Detalhes: [arquitetura/eventos.md](../arquitetura/eventos.md).

## Alternativas consideradas

- **NATS JetStream**: mais leve, integração com Nest menos pronta.
- **Kafka**: dimensionado para volumes muito maiores; operação pesada.
- **Só HTTP entre serviços**: um serviço fora do ar trava o outro e não há reenvio.

## Consequências

- `@nestjs/outbox` é recente (0.1.x): atualizações precisam de atenção (migração do schema dele vem com
  `PostgresOutboxStore.migrationSql()` e deve ser revisada como as nossas).
- Mais uma peça para operar (RabbitMQ) — com painel, alarme de fila de mortos e backup de definições.
