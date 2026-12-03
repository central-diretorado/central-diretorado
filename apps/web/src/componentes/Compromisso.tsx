import { ROTULOS_DOS_TIPOS_DE_COMPROMISSO, type TipoDeCompromisso } from '@central/contratos';
import ui from './ui.module.css';

/** Chip do tipo do compromisso. Todos na mesma cor: são cinco tipos, e a cor sozinha não diria qual é qual. */
export function ChipDoTipo({ tipo }: { tipo: TipoDeCompromisso }) {
  return <span className={`${ui.chip} ${ui.chipNeutro}`}>{ROTULOS_DOS_TIPOS_DE_COMPROMISSO[tipo]}</span>;
}

/** Selo de compromisso cancelado (aparece quando o filtro inclui os cancelados, e na página dele). */
export function SeloCancelado() {
  return <span className={`${ui.chip} ${ui.chipAlerta}`}>Cancelado</span>;
}
