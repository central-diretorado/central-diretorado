/**
 * Mensageria do serviço de identidade (docs/arquitetura/eventos.md):
 * - publicação: caixa de saída (@nestjs/outbox) no PostgreSQL deste serviço + transporte para o RabbitMQ com
 *   confirmação do broker. Publica titular.eliminacao_pedida (ADR 0032) com o usuário "identidade" do RabbitMQ, o
 *   único que os consumidores aceitam para esse evento;
 * - consumo: a fila identidade.eventos, com o registro de "já processado" na mesma caixa (nest_outbox.inbox). Só
 *   `titular.eliminacao_concluida`, que anota o andamento do pedido.
 */
import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Banco, DRIZZLE, type BancoDrizzle } from '@central/nucleo/banco';
import { ConsumidorRabbitMq, LimpezaDaCaixaDeEntrada, TransporteRabbitMq } from '@central/nucleo/mensageria';
import { OutboxInbox, OutboxModule, OutboxStorage } from '@nestjs/outbox';
import { fromDrizzle, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { AMBIENTE, type Ambiente } from '../ambiente.js';
import { tratadorDaEliminacaoConcluida } from '../titulares/eliminacao-concluida.js';
import { TitularesModule } from '../titulares/titulares.module.js';
import { TitularesService } from '../titulares/titulares.service.js';

export const TRANSPORTE_RABBITMQ = Symbol('TRANSPORTE_RABBITMQ');

/** Dono da conexão de publicação com o RabbitMQ: abre na partida e fecha no desligamento. */
@Global()
@Module({
  providers: [
    {
      provide: TRANSPORTE_RABBITMQ,
      inject: [AMBIENTE],
      useFactory: (ambiente: Ambiente) =>
        new TransporteRabbitMq({ url: ambiente.MENSAGERIA_URL, origem: 'identidade' }),
    },
  ],
  exports: [TRANSPORTE_RABBITMQ],
})
class ConexaoComRabbitMqModule implements OnApplicationShutdown {
  constructor(@Inject(TRANSPORTE_RABBITMQ) private readonly transporte: TransporteRabbitMq) {}

  async onApplicationShutdown(): Promise<void> {
    await this.transporte.fechar();
  }
}

@Module({
  imports: [
    ConexaoComRabbitMqModule,
    TitularesModule,
    OutboxModule.forRootAsync({
      imports: [ConexaoComRabbitMqModule],
      inject: [TRANSPORTE_RABBITMQ],
      useFactory: (transporte: TransporteRabbitMq) => ({
        transports: { rabbitmq: transporte },
        relay: { pollInterval: '1s', lease: '30s', publishTimeout: '10s', batchSize: 50 },
        // Broker fora do ar: tenta de novo com espera crescente (1 s, 2 s, 4 s... até 5 min). Depois de
        // 20 tentativas, o evento vai para a fila de mortos (nest_outbox.dead_letters) para análise.
        retry: { attempts: 20, backoff: { delay: '1s', maxDelay: '5m' } },
      }),
    }),
  ],
  providers: [
    {
      // Caixa de saída e registro de "já processado" no banco do serviço. "migrate: false": quem cria as tabelas é a
      // migração, rodada com o papel dono; o serviço não tem permissão de DDL.
      provide: PostgresOutboxStore,
      inject: [DRIZZLE, OutboxStorage],
      useFactory: (db: BancoDrizzle, armazenamento: OutboxStorage) =>
        new PostgresOutboxStore({ executor: fromDrizzle(db), migrate: false }, armazenamento),
    },
    {
      // Começa a consumir depois da verificação de partida do banco e para antes de o pool fechar.
      provide: ConsumidorRabbitMq,
      inject: [AMBIENTE, Banco, OutboxInbox, TitularesService],
      useFactory: (ambiente: Ambiente, banco: Banco, caixaDeEntrada: OutboxInbox, titulares: TitularesService) =>
        new ConsumidorRabbitMq({
          url: ambiente.MENSAGERIA_URL,
          fila: 'identidade.eventos',
          consumidor: 'identidade',
          banco,
          caixaDeEntrada,
          tratadores: [tratadorDaEliminacaoConcluida(titulares)],
        }),
    },
    {
      // Apaga o "já processado" com mais de 90 dias, a cada 6 horas (ADR 0015, atualização de 18/12/2026).
      provide: LimpezaDaCaixaDeEntrada,
      inject: [OutboxInbox],
      useFactory: (caixaDeEntrada: OutboxInbox) => new LimpezaDaCaixaDeEntrada({ caixaDeEntrada }),
    },
  ],
})
export class MensageriaModule {}
