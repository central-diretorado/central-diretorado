/**
 * A regra central da tela 04: a reativação é CONFIRMADA pelo status oficial, "não apenas por uma conversa"
 * (critério de aceite do PDF; docs/adr/0025-reativacao-confirmada-pelo-status-oficial.md).
 *
 * Roda sempre DENTRO da transação que muda o dado oficial, para a confirmação e a mudança acontecerem juntas
 * (ou nenhuma das duas):
 * - `aoMudarStatusOficial`: chamada pelo cadastro de consultoras quando o status oficial é gravado (e, no
 *   futuro, pela importação do Em Sintonia);
 * - `confirmarPendentes`: chamada ao salvar a configuração. Quem já estava com um status que PASSOU a contar
 *   como ativo tem o acompanhamento confirmado agora; sem isso, ele ficaria aberto até alguém regravar o status.
 *
 * Quem chama avisa o relay de eventos DEPOIS do commit.
 */
import { Injectable } from '@nestjs/common';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { EventosDeReativacao } from './eventos-de-reativacao.js';
import { ReativacaoRepository } from './reativacao.repository.js';

@Injectable()
export class ConfirmacaoDeReativacao {
  constructor(
    private readonly repositorio: ReativacaoRepository,
    private readonly eventos: EventosDeReativacao,
  ) {}

  /** Devolve true se confirmou uma reativação (há evento novo na caixa de saída). */
  async aoMudarStatusOficial(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    consultora: { id: string; statusOficial: string | null },
  ): Promise<boolean> {
    if (!consultora.statusOficial) return false;
    const { statusAtivos } = await this.repositorio.configuracao(tx, contexto);
    if (!statusAtivos.includes(consultora.statusOficial)) return false;
    const emAndamento = await this.repositorio.bloquearEmAndamentoDaConsultora(tx, contexto, consultora.id);
    if (!emAndamento) return false;
    await this.confirmar(tx, contexto, emAndamento.id, consultora.id, consultora.statusOficial);
    return true;
  }

  /** Confirma os acompanhamentos em andamento de quem já está com status ativo. Devolve quantos confirmou. */
  async confirmarPendentes(tx: Transacao, contexto: ContextoDaUnidade, statusAtivos: string[]): Promise<number> {
    const pendentes = await this.repositorio.emAndamentoComStatusAtivo(tx, contexto, statusAtivos);
    // Um de cada vez na mesma transação (nada de consultas paralelas no mesmo cliente).
    for (const pendente of pendentes) {
      await this.confirmar(tx, contexto, pendente.id, pendente.consultoraId, pendente.statusOficial);
    }
    return pendentes.length;
  }

  private async confirmar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    acompanhamentoId: string,
    consultoraId: string,
    statusOficial: string,
  ): Promise<void> {
    const reativadaEm = await this.repositorio.marcarReativada(tx, contexto, acompanhamentoId, statusOficial);
    await this.eventos.confirmada(tx, contexto.unidadeId, {
      acompanhamentoId,
      consultoraId,
      statusOficial,
      reativadaEm: reativadaEm.toISOString(),
    });
  }
}
