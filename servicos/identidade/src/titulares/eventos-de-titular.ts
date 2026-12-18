/**
 * `titular.eliminacao_pedida` para os outros serviços (contrato: packages/contratos/src/eventos.ts; ADR 0032).
 *
 * `registrar` grava o evento NA MESMA TRANSAÇÃO do pedido (caixa de saída). `avisar` acorda o relay depois do commit.
 * Só IDs e o protocolo: nenhum dado da pessoa trafega no barramento.
 */
import { Injectable } from '@nestjs/common';
import { type CargaDeEvento, type DadosDeEliminacaoPedida, EVENTOS_DE_TITULAR } from '@central/contratos';
import type { Transacao } from '@central/nucleo/banco';
import { Outbox } from '@nestjs/outbox';

/** A versão que os consumidores aceitam (`tratadorDaEliminacaoPedida`, no núcleo). */
export const VERSAO_DOS_EVENTOS_DE_TITULAR = 1;

@Injectable()
export class EventosDeTitular {
  constructor(private readonly outbox: Outbox<Transacao>) {}

  async registrarEliminacaoPedida(tx: Transacao, unidadeId: string, dados: DadosDeEliminacaoPedida): Promise<void> {
    const carga: CargaDeEvento<DadosDeEliminacaoPedida> = { versao: VERSAO_DOS_EVENTOS_DE_TITULAR, unidadeId, dados };
    await this.outbox.add(tx, [{ topic: EVENTOS_DE_TITULAR.eliminacaoPedida, key: dados.pedidoId, payload: carga }]);
  }

  avisar(): void {
    this.outbox.notify();
  }
}
