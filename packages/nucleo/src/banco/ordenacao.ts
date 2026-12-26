/**
 * Peças do ORDER BY das listas ordenáveis pelo cabeçalho. A coluna vem sempre de um mapa fixo no repositório, a
 * partir do enum do contrato (`ordenacaoQuerySchema`): nada que vem da URL é escrito no SQL.
 */
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { SentidoDeOrdenacao } from '@central/contratos';

/** A expressão no sentido pedido, com os vazios no fim nos dois sentidos (quem não tem prazo não abre a lista). */
export function ordenarPela(expressao: SQLWrapper, sentido: SentidoDeOrdenacao): SQL {
  return sentido === 'decrescente' ? sql`${expressao} desc nulls last` : sql`${expressao} asc nulls last`;
}

/**
 * A posição do valor numa lista fechada (as etapas do funil, as prioridades), para ordenar na ordem do negócio e não
 * na alfabética. Os valores vão como parâmetros.
 */
export function posicaoNaLista(expressao: SQLWrapper, valores: readonly string[]): SQL {
  const casos = valores.map((valor, posicao) => sql`when ${valor} then ${sql.raw(String(posicao))}`);
  return sql`case ${expressao} ${sql.join(casos, sql` `)} end`;
}
