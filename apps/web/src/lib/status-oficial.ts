/**
 * Status oficial na web: a contagem do painel e as opções do filtro da lista de consultoras. A regra (ativas = A1 +
 * A2 + A3) vem de `@central/contratos`, confirmada pela diretora em 05/12/2026.
 */
import { STATUS_ATIVOS, STATUS_OFICIAIS, type ResumoConsultoras } from '@central/contratos';

/** Valor do filtro que traz as ativas (`A1,A2,A3`): a API aceita vários códigos separados por vírgula. */
export const FILTRO_DAS_ATIVAS = STATUS_ATIVOS.join(',');

/** Soma as consultoras com algum dos status pedidos. Quem está sem status não entra. */
export function contarComStatus(porStatus: ResumoConsultoras['porStatus'], codigos: readonly string[]): number {
  return porStatus.reduce(
    (soma, linha) => (linha.status !== null && codigos.includes(linha.status) ? soma + linha.quantidade : soma),
    0,
  );
}

/** Filtro vindo da URL em maiúsculas e sem espaços (" a1, a2 " vira "A1,A2"). Quem valida os códigos é a API. */
export function normalizarFiltroDeStatus(texto: string): string {
  return texto.toUpperCase().replace(/\s+/g, '').slice(0, 250);
}

export interface OpcaoDeStatus {
  valor: string;
  rotulo: string;
}

/**
 * Opções do filtro de status: todos, ativas, a confirmar e cada status confirmado. Um filtro que veio pela URL e não
 * está na lista (ex.: "T2", ou outra combinação de códigos) entra como opção própria, para o campo mostrar o que
 * está filtrado.
 */
export function opcoesDoFiltroDeStatus(atual: string): OpcaoDeStatus[] {
  const opcoes: OpcaoDeStatus[] = [
    { valor: '', rotulo: 'Todos' },
    { valor: FILTRO_DAS_ATIVAS, rotulo: 'Ativas (A1 a A3)' },
    { valor: 'A_CONFIRMAR', rotulo: 'A confirmar' },
    ...STATUS_OFICIAIS.map((codigo) => ({ valor: codigo, rotulo: codigo })),
  ];
  if (atual && !opcoes.some((opcao) => opcao.valor === atual)) {
    opcoes.push({ valor: atual, rotulo: atual.split(',').join(', ') });
  }
  return opcoes;
}
