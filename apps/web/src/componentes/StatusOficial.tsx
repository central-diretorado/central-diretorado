import ui from './ui.module.css';

/** Chip do status oficial. Vazio = "A confirmar" (a lista oficial ainda será validada; ver pendências). */
export function StatusOficial({ status }: { status: string | null }) {
  if (!status) return <span className={`${ui.chip} ${ui.chipNeutro}`}>A confirmar</span>;
  const ativa = /^A\d$/.test(status);
  return <span className={`${ui.chip} ${ativa ? ui.chipSucesso : ui.chipDestaque}`}>{status}</span>;
}
