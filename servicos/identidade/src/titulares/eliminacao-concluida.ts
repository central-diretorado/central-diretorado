/**
 * Tratador de `titular.eliminacao_concluida` (ADR 0032, passo 4 da eliminação): equipe, execução e desenvolvimento
 * avisam que terminaram a parte deles, e a identidade anota o andamento do pedido (`registrarConclusao`).
 *
 * O serviço que concluiu é a `origem` do envelope. O consumidor só aceita a mensagem cujo `user-id` do RabbitMQ é o
 * mesmo serviço da origem, e só desses três: um serviço não conclui pelo outro, e a identidade não conclui por eles.
 */
import {
  dadosDeEliminacaoConcluidaSchema,
  EVENTOS_DE_TITULAR,
  type ServicoComDadosDeTitular,
} from '@central/contratos';
import { definirTratador } from '@central/nucleo/mensageria';
import type { TitularesService } from './titulares.service.js';

export const SERVICOS_QUE_CONCLUEM = ['equipe', 'execucao', 'desenvolvimento'] as const satisfies readonly Exclude<
  ServicoComDadosDeTitular,
  'identidade'
>[];

export function tratadorDaEliminacaoConcluida(titulares: Pick<TitularesService, 'registrarConclusao'>) {
  return definirTratador({
    tipo: EVENTOS_DE_TITULAR.eliminacaoConcluida,
    versoes: [1],
    publicador: SERVICOS_QUE_CONCLUEM,
    dados: dadosDeEliminacaoConcluidaSchema,
    tratar: (tx, envelope) =>
      titulares.registrarConclusao(
        tx,
        envelope.unidadeId,
        envelope.origem as (typeof SERVICOS_QUE_CONCLUEM)[number],
        envelope.dados,
      ),
  });
}
