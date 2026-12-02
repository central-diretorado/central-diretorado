/**
 * Eventos de consultora publicados para os outros serviços (contrato: packages/contratos/src/eventos.ts).
 *
 * `registrar` grava o evento NA MESMA TRANSAÇÃO da alteração (caixa de saída). `avisar` acorda o relay
 * depois do commit, para o evento sair na hora em vez de esperar o próximo ciclo.
 * Minimização de dados: telefone, e-mail e observações não vão no evento.
 */
import { Injectable } from '@nestjs/common';
import type {
  CargaDeEvento,
  Consultora,
  DadosDeConsultoraNoEvento,
  TipoDeEventoDeConsultora,
} from '@central/contratos';
import type { Transacao } from '@central/nucleo/banco';
import { Outbox } from '@nestjs/outbox';

export const VERSAO_DOS_EVENTOS_DE_CONSULTORA = 1;

export function dadosDoEvento(consultora: Consultora): DadosDeConsultoraNoEvento {
  return {
    consultoraId: consultora.id,
    nome: consultora.nome,
    codigoMk: consultora.codigoMk,
    statusOficial: consultora.statusOficial,
    dataInicio: consultora.dataInicio,
    iniciadoraId: consultora.iniciadora?.id ?? null,
    arquivada: consultora.arquivadaEm !== null,
  };
}

@Injectable()
export class EventosDeConsultora {
  constructor(private readonly outbox: Outbox<Transacao>) {}

  async registrar(
    tx: Transacao,
    tipo: TipoDeEventoDeConsultora,
    unidadeId: string,
    consultora: Consultora,
  ): Promise<void> {
    const carga: CargaDeEvento<DadosDeConsultoraNoEvento> = {
      versao: VERSAO_DOS_EVENTOS_DE_CONSULTORA,
      unidadeId,
      dados: dadosDoEvento(consultora),
    };
    // A chave de ordenação é a consultora: eventos da mesma consultora saem na ordem em que aconteceram.
    await this.outbox.add(tx, [{ topic: tipo, key: consultora.id, payload: carga }]);
  }

  avisar(): void {
    this.outbox.notify();
  }
}
