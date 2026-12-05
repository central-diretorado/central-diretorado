/**
 * Eventos da reativação publicados para os outros serviços (contrato: packages/contratos/src/eventos.ts).
 * Mesmo padrão das consultoras: grava NA MESMA TRANSAÇÃO (caixa de saída) e o relay publica depois do commit.
 * Minimização de dados: só ids, o status que confirmou e a data.
 */
import { Injectable } from '@nestjs/common';
import { EVENTOS_DE_REATIVACAO, type CargaDeEvento, type DadosDeReativacaoConfirmada } from '@central/contratos';
import type { Transacao } from '@central/nucleo/banco';
import { Outbox } from '@nestjs/outbox';

export const VERSAO_DOS_EVENTOS_DE_REATIVACAO = 1;

@Injectable()
export class EventosDeReativacao {
  constructor(private readonly outbox: Outbox<Transacao>) {}

  async confirmada(tx: Transacao, unidadeId: string, dados: DadosDeReativacaoConfirmada): Promise<void> {
    const carga: CargaDeEvento<DadosDeReativacaoConfirmada> = {
      versao: VERSAO_DOS_EVENTOS_DE_REATIVACAO,
      unidadeId,
      dados,
    };
    // A chave de ordenação é a consultora, como nos eventos de consultora: os dela saem na ordem em que aconteceram.
    await this.outbox.add(tx, [{ topic: EVENTOS_DE_REATIVACAO.confirmada, key: dados.consultoraId, payload: carga }]);
  }

  avisar(): void {
    this.outbox.notify();
  }
}
