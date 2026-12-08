import { ROTULOS_DOS_STATUS_DO_CURSO, type StatusDoCurso } from '@central/contratos';
import ui from './ui.module.css';

const CORES_DOS_STATUS: Record<StatusDoCurso, string | undefined> = {
  sem_registro: ui.chipNeutro,
  nao_realizado: ui.chipAlerta,
  concluido: ui.chipSucesso,
};

/** Chip do status de um curso para uma consultora (sem registro, não realizado, concluído). */
export function ChipDoStatusDoCurso({ status }: { status: StatusDoCurso }) {
  return <span className={`${ui.chip} ${CORES_DOS_STATUS[status]}`}>{ROTULOS_DOS_STATUS_DO_CURSO[status]}</span>;
}

/** Selo de curso arquivado: fica fora do catálogo e somente leitura. */
export function SeloArquivado() {
  return <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivado</span>;
}
