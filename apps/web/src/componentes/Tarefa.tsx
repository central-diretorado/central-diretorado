import {
  ROTULOS_DAS_PRIORIDADES,
  ROTULOS_DOS_ESTADOS,
  type EstadoDaTarefa,
  type PrioridadeDaTarefa,
} from '@central/contratos';
import ui from './ui.module.css';

const CORES_DOS_ESTADOS: Record<EstadoDaTarefa, string | undefined> = {
  pendente: ui.chipNeutro,
  em_andamento: ui.chipDestaque,
  em_espera: ui.chipAlerta,
  concluida: ui.chipSucesso,
  cancelada: ui.chipNeutro,
};

const CORES_DAS_PRIORIDADES: Record<PrioridadeDaTarefa, string | undefined> = {
  alta: ui.chipDestaque,
  media: ui.chipNeutro,
  baixa: ui.chipNeutro,
};

/** Chip do estado da tarefa (pendente, em andamento, em espera, concluída, cancelada). */
export function ChipDoEstado({ estado }: { estado: EstadoDaTarefa }) {
  return <span className={`${ui.chip} ${CORES_DOS_ESTADOS[estado]}`}>{ROTULOS_DOS_ESTADOS[estado]}</span>;
}

/** Chip da prioridade. Só a alta ganha cor: o destaque serve para achar o urgente na lista. */
export function ChipDaPrioridade({ prioridade }: { prioridade: PrioridadeDaTarefa }) {
  return (
    <span className={`${ui.chip} ${CORES_DAS_PRIORIDADES[prioridade]}`}>{ROTULOS_DAS_PRIORIDADES[prioridade]}</span>
  );
}

/** Selo de tarefa vencida (prazo antes de hoje, ainda aberta). */
export function SeloVencida() {
  return <span className={`${ui.chip} ${ui.chipAlerta}`}>Vencida</span>;
}
