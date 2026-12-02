/**
 * Eventos do funil publicados para os outros serviços (contrato: packages/contratos/src/eventos.ts).
 * Mesmo padrão das consultoras: grava NA MESMA TRANSAÇÃO (caixa de saída) e avisa o relay depois do commit.
 * Minimização de dados: só ids e datas; nome e contato do potencial não vão para o barramento.
 */
import { Injectable } from '@nestjs/common';
import { EVENTOS_DE_POTENCIAL, type CargaDeEvento, type DadosDePotencialConvertido } from '@central/contratos';
import type { Transacao } from '@central/nucleo/banco';
import { Outbox } from '@nestjs/outbox';

export const VERSAO_DOS_EVENTOS_DE_POTENCIAL = 1;

@Injectable()
export class EventosDePotencial {
  constructor(private readonly outbox: Outbox<Transacao>) {}

  async convertido(tx: Transacao, unidadeId: string, dados: DadosDePotencialConvertido): Promise<void> {
    const carga: CargaDeEvento<DadosDePotencialConvertido> = {
      versao: VERSAO_DOS_EVENTOS_DE_POTENCIAL,
      unidadeId,
      dados,
    };
    await this.outbox.add(tx, [{ topic: EVENTOS_DE_POTENCIAL.convertido, key: dados.potencialId, payload: carga }]);
  }

  avisar(): void {
    this.outbox.notify();
  }
}
