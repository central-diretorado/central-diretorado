import {
  ROTULOS_DAS_ETAPAS_DA_REATIVACAO,
  ROTULOS_DAS_SITUACOES_DA_REATIVACAO,
  type EtapaDaReativacao,
  type SituacaoDaReativacao,
} from '@central/contratos';
import ui from './ui.module.css';

const CORES_DA_SITUACAO: Record<SituacaoDaReativacao, string | undefined> = {
  em_andamento: ui.chipDestaque,
  reativada: ui.chipSucesso,
  encerrada: ui.chipNeutro,
};

/** Chip da situação do acompanhamento de reativação (em andamento, reativada ou encerrada). */
export function SituacaoDoAcompanhamento({ situacao }: { situacao: SituacaoDaReativacao }) {
  return (
    <span className={`${ui.chip} ${CORES_DA_SITUACAO[situacao]}`}>{ROTULOS_DAS_SITUACOES_DA_REATIVACAO[situacao]}</span>
  );
}

/** Chip da etapa do plano de ação (contato, retorno, orientação de pedido, treinamento, acompanhamento). */
export function EtapaDoAcompanhamento({ etapa }: { etapa: EtapaDaReativacao }) {
  return <span className={`${ui.chip} ${ui.chipNeutro}`}>{ROTULOS_DAS_ETAPAS_DA_REATIVACAO[etapa]}</span>;
}
