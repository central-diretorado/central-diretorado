import { ROTULOS_DAS_ETAPAS, type EtapaDoPotencial as Etapa } from '@central/contratos';
import ui from './ui.module.css';

const CORES: Record<Etapa, string | undefined> = {
  novo_contato: ui.chipNeutro,
  abordado: ui.chipNeutro,
  interessado: ui.chipDestaque,
  apresentacao: ui.chipDestaque,
  follow_up: ui.chipAlerta,
  inicio: ui.chipSucesso,
  arquivado: ui.chipNeutro,
};

/** Chip da etapa do funil de potenciais. */
export function EtapaDoPotencial({ etapa }: { etapa: Etapa }) {
  return <span className={`${ui.chip} ${CORES[etapa]}`}>{ROTULOS_DAS_ETAPAS[etapa]}</span>;
}

/** Selo de retorno atrasado (próximo contato antes de hoje, com o funil em andamento). */
export function SeloAtrasado() {
  return <span className={`${ui.chip} ${ui.chipAlerta}`}>Retorno atrasado</span>;
}
