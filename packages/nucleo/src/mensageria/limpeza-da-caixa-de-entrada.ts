/**
 * Limpeza do registro de "já processado" do consumidor (`nest_outbox.inbox`, docs/arquitetura/eventos.md).
 *
 * Cada evento consumido deixa uma linha (consumidor e ID do evento, sem dado pessoal) para reconhecer a reentrega da
 * mesma mensagem. O pacote @nestjs/outbox não a apaga sozinho: sem limpeza, a tabela cresce sem limite. A linha
 * precisa durar mais que qualquer reentrega: o RabbitMQ devolve a mensagem em minutos, a fila de mortos a guarda por
 * 30 dias (quem a move de volta mantém o ID) e um evento morto na caixa de saída do publicador pode ser reenfileirado
 * depois. Por isso 90 dias, com folga (ADR 0015, atualização de 18/12/2026).
 *
 * Roda no próprio serviço, com o papel da aplicação (DELETE no inbox): pouco depois da partida e a cada 6 horas. Com
 * mais de uma réplica, cada uma limpa; o DELETE repetido não faz mal.
 */
import { type BeforeApplicationShutdown, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { OutboxInbox } from '@nestjs/outbox';
import { descreverErroParaLog } from '../erros/filtro-de-erros.js';

/** Quanto tempo a linha de "já processado" fica (formato do @nestjs/outbox). */
export const RETENCAO_DA_CAIXA_DE_ENTRADA = '90d';
export const INTERVALO_DA_LIMPEZA_MS = 6 * 60 * 60 * 1_000;
/** Espera antes da primeira limpeza, para não disputar a partida com as migrações e o consumidor. */
export const ESPERA_DA_PRIMEIRA_LIMPEZA_MS = 60 * 1_000;

export interface OpcoesDaLimpezaDaCaixaDeEntrada {
  caixaDeEntrada: Pick<OutboxInbox, 'prune'>;
  retencao?: Parameters<OutboxInbox['prune']>[0];
  intervaloMs?: number;
  esperaInicialMs?: number;
}

export class LimpezaDaCaixaDeEntrada implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('LimpezaDaCaixaDeEntrada');
  private temporizador: NodeJS.Timeout | undefined;
  private emAndamento: Promise<void> | undefined;
  private parada = false;

  constructor(private readonly opcoes: OpcoesDaLimpezaDaCaixaDeEntrada) {}

  onApplicationBootstrap(): void {
    this.agendar(this.opcoes.esperaInicialMs ?? ESPERA_DA_PRIMEIRA_LIMPEZA_MS);
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.parada = true;
    clearTimeout(this.temporizador);
    // A rodada em andamento termina antes de o pool do banco fechar (onApplicationShutdown do BancoModule).
    await this.emAndamento;
  }

  /** Uma rodada. Falha vai para o log e não derruba o serviço: a próxima rodada tenta de novo. */
  async limpar(): Promise<void> {
    try {
      const removidos = await this.opcoes.caixaDeEntrada.prune(this.opcoes.retencao ?? RETENCAO_DA_CAIXA_DE_ENTRADA);
      if (removidos > 0) this.logger.log('Caixa de entrada limpa', { removidos });
    } catch (erro) {
      this.logger.warn('Falha na limpeza da caixa de entrada', { erro: descreverErroParaLog(erro) });
    }
  }

  private agendar(esperaMs: number): void {
    if (this.parada) return;
    this.temporizador = setTimeout(() => {
      this.emAndamento = this.limpar().finally(() => {
        this.emAndamento = undefined;
        this.agendar(this.opcoes.intervaloMs ?? INTERVALO_DA_LIMPEZA_MS);
      });
    }, esperaMs);
    // O temporizador não segura o processo aberto.
    this.temporizador.unref();
  }
}
