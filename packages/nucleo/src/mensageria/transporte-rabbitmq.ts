/**
 * Transporte da caixa de saída (@nestjs/outbox) para o RabbitMQ, COM confirmação do broker.
 *
 * Como um evento chega ao RabbitMQ sem se perder (docs/arquitetura/eventos.md):
 *   1. O serviço grava o dado de negócio E o evento na MESMA transação do PostgreSQL (caixa de saída).
 *      Se a transação falhar, nem o dado nem o evento existem; se der certo, os dois existem.
 *   2. O "relay" do @nestjs/outbox lê os eventos pendentes e chama `publish` deste transporte.
 *   3. Publicamos num canal de CONFIRMAÇÃO: só consideramos publicado quando o RabbitMQ confirma que
 *      recebeu e gravou (mensagem persistente). Sem confirmação, o relay tenta de novo depois.
 * Resultado: entrega "pelo menos uma vez". O consumidor descarta repetições pelo `id` do envelope.
 *
 * O serviço NÃO declara filas nem trocas: a topologia é criada pela infraestrutura
 * (infra/rabbitmq/definicoes.json). O usuário do serviço só tem permissão de PUBLICAR na troca de eventos.
 */
import type { CargaDeEvento, EnvelopeDeEvento, Servico } from '@central/contratos';
import { OutboxTransport, type OutboxMessage } from '@nestjs/outbox';
import amqp, { type AmqpConnectionManager, type ChannelWrapper } from 'amqp-connection-manager';

export const TROCA_DE_EVENTOS = 'central.eventos';

export interface OpcoesDoTransporteRabbitMq {
  /** amqp(s)://usuario:senha@host:5672/central — usuário próprio do serviço, com permissão só de publicar. */
  url: string;
  origem: Servico;
  troca?: string;
  /** Tempo máximo esperando a confirmação do broker. */
  tempoLimiteMs?: number;
}

export function montarEnvelope(mensagem: OutboxMessage, origem: Servico): EnvelopeDeEvento {
  const carga = mensagem.payload as CargaDeEvento;
  return {
    id: mensagem.id,
    tipo: mensagem.topic,
    versao: carga.versao,
    origem,
    unidadeId: carga.unidadeId,
    ocorridoEm: new Date(mensagem.createdAt).toISOString(),
    dados: carga.dados,
  };
}

export class TransporteRabbitMq extends OutboxTransport {
  private readonly conexao: AmqpConnectionManager;
  private readonly canal: ChannelWrapper;

  constructor(private readonly opcoes: OpcoesDoTransporteRabbitMq) {
    super();
    this.conexao = amqp.connect([opcoes.url], { heartbeatIntervalInSeconds: 15, reconnectTimeInSeconds: 5 });
    this.canal = this.conexao.createChannel({
      name: `publicador-${opcoes.origem}`,
      confirm: true,
      publishTimeout: opcoes.tempoLimiteMs ?? 5_000,
    });
  }

  async publish(mensagem: OutboxMessage, { signal }: { signal: AbortSignal }): Promise<void> {
    signal.throwIfAborted();
    const envelope = montarEnvelope(mensagem, this.opcoes.origem);
    await this.canal.publish(
      this.opcoes.troca ?? TROCA_DE_EVENTOS,
      mensagem.topic,
      Buffer.from(JSON.stringify(envelope)),
      {
        persistent: true,
        contentType: 'application/json',
        messageId: mensagem.id,
        type: mensagem.topic,
        appId: this.opcoes.origem,
        timestamp: Math.floor(mensagem.createdAt / 1000),
      },
    );
  }

  /** Espera a conexão abrir (útil na partida e nos testes). */
  async aguardarConexao(tempoLimiteMs = 10_000): Promise<void> {
    await this.canal.waitForConnect();
    void tempoLimiteMs;
  }

  async fechar(): Promise<void> {
    await this.canal.close();
    await this.conexao.close();
  }
}
