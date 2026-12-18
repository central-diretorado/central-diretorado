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

### Limpeza do "já processado" (atualização de 18/12/2026)

O `@nestjs/outbox` não apaga as linhas de `nest_outbox.inbox`: sem limpeza, a tabela cresce sem limite. Cada
serviço que consome eventos apaga, com o papel da aplicação, as linhas com mais de **90 dias**: um minuto depois da
partida e a cada 6 horas (`LimpezaDaCaixaDeEntrada`, `OutboxInbox.prune`).

- A linha é o que reconhece a reentrega, então precisa durar mais que qualquer reentrega. O RabbitMQ devolve a
  mensagem em minutos. A fila de mortos a guarda por 30 dias, e quem a move de volta mantém o ID. Um evento morto
  na caixa de saída do publicador também pode ser reenfileirado depois. 90 dias cobrem isso com folga.
- A linha só tem o nome do consumidor e o ID do evento, sem dado pessoal: o prazo é de volume, não de LGPD.
- No serviço, e não no comando de manutenção: o papel da aplicação já tem DELETE no inbox, e a manutenção roda
  unidade a unidade, enquanto o inbox não tem unidade. Com várias réplicas, cada uma limpa; repetir o DELETE não
  faz mal.

## Alternativas consideradas

- **NATS JetStream**: mais leve, integração com Nest menos pronta.
- **Kafka**: dimensionado para volumes muito maiores; operação pesada.
- **Só HTTP entre serviços**: um serviço fora do ar trava o outro e não há reenvio.

## Consequências

- `@nestjs/outbox` é recente (0.1.x): atualizações precisam de atenção (migração do schema dele vem com
  `PostgresOutboxStore.migrationSql()` e deve ser revisada como as nossas).
- Mais uma peça para operar (RabbitMQ) — com painel, alarme de fila de mortos e backup de definições.
