/**
 * Datas sem hora vêm da API como "AAAA-MM-DD". Formatamos pelo texto, sem passar por `Date`: converter
 * para Date interpretaria a data como meia-noite UTC, e no Brasil ela apareceria como o dia anterior.
 */
export function formatarDia(dia: string | null | undefined): string {
  if (!dia) return '—';
  const [ano, mes, diaDoMes] = dia.split('-');
  return ano && mes && diaDoMes ? `${diaDoMes}/${mes}/${ano}` : dia;
}
