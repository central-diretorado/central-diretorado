/**
 * Contas das telas das Trilhas individuais (tela 10): situação de cada etapa do plano, texto do progresso, prazo
 * vencido e o registro rápido "assistiu hoje" / "executou hoje". Funções puras, testadas em trilhas.spec.ts.
 */
import {
  progressoDoPlano,
  type EtapaDoPlano,
  type PlanoIndividual,
  type RegistrarEtapaDoPlano,
} from '@central/contratos';

export type SituacaoDaEtapa = 'executada' | 'assistida' | 'pendente';

/** Executou vale mais que assistiu: quem fez a tarefa terminou a etapa, mesmo sem marcar o conteúdo. */
export function situacaoDaEtapa(etapa: Pick<EtapaDoPlano, 'assistidoEm' | 'executadoEm'>): SituacaoDaEtapa {
  if (etapa.executadoEm !== null) return 'executada';
  if (etapa.assistidoEm !== null) return 'assistida';
  return 'pendente';
}

export const ROTULOS_DAS_SITUACOES_DA_ETAPA: Readonly<Record<SituacaoDaEtapa, string>> = {
  executada: 'Executou',
  assistida: 'Só assistiu',
  pendente: 'Pendente',
};

/** Ex.: "3 de 10 etapas executadas · 5 assistidas". */
export function textoDoProgresso(plano: Pick<PlanoIndividual, 'etapas'>): string {
  const { total, assistidas, executadas } = progressoDoPlano(plano);
  if (total === 0) return 'Sem etapas';
  const etapas = total === 1 ? 'etapa executada' : 'etapas executadas';
  return `${executadas} de ${total} ${etapas} · ${assistidas} ${assistidas === 1 ? 'assistida' : 'assistidas'}`;
}

/** Prazo passou e ainda há etapa sem executar. Datas AAAA-MM-DD comparam certo como texto. */
export function prazoVencido(plano: Pick<PlanoIndividual, 'prazo' | 'etapas'>, hoje: string): boolean {
  if (plano.prazo === null || plano.prazo >= hoje) return false;
  return plano.etapas.some((etapa) => etapa.executadoEm === null);
}

/**
 * Corpo do registro rápido: marca hoje no campo pedido e repete o resto como está, porque o registro substitui o
 * anterior (campo ausente ficaria vazio).
 */
export function registroComHoje(
  etapa: Pick<EtapaDoPlano, 'assistidoEm' | 'executadoEm' | 'observacoes'>,
  campo: 'assistidoEm' | 'executadoEm',
  hoje: string,
): RegistrarEtapaDoPlano {
  return {
    assistidoEm: etapa.assistidoEm,
    executadoEm: etapa.executadoEm,
    observacoes: etapa.observacoes,
    [campo]: hoje,
  };
}
