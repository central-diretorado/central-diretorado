/**
 * Data e hora de um instante nas telas, sempre no fuso da unidade (`FUSO_HORARIO_DA_UNIDADE`), nunca no do
 * servidor nem no do navegador: o mesmo registro precisa aparecer igual para quem abre a tela de qualquer lugar.
 *
 * É o ÚNICO lugar da web que monta esse formato. Quando o fuso passar a ser por unidade
 * (docs/requisitos/pendencias.md, "Fuso horário por unidade"), muda só aqui.
 *
 * Não confunda com o dia sem hora: "AAAA-MM-DD" se formata pelo texto, com `formatarDia` de
 * `@central/contratos`, e a agenda guarda dia e hora no relógio da unidade, que `lib/agenda.ts` formata em UTC
 * de propósito (ADR 0024).
 */
import { FUSO_HORARIO_DA_UNIDADE } from '@central/contratos';

const formatoDeMomento = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: FUSO_HORARIO_DA_UNIDADE,
});

/** "2026-12-05T01:30:00Z" -> "04/12/2026, 22:30". Sem instante, um traço. */
export function formatarMomento(instante: string | null | undefined): string {
  return instante ? formatoDeMomento.format(new Date(instante)) : '—';
}
