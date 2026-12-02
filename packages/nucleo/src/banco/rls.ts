/**
 * Peças comuns do isolamento por unidade (Row-Level Security do PostgreSQL).
 *
 * Como funciona (detalhes em docs/adr/0006-isolamento-por-unidade-com-rls.md):
 * 1. Toda tabela de negócio tem a coluna `unidade_id` e a política abaixo.
 * 2. A API abre uma transação por operação e grava a unidade da sessão em `app.unidade_id`
 *    (set_config com escopo de TRANSAÇÃO; some no commit/rollback, não vaza entre conexões do pool).
 * 3. O PostgreSQL só devolve/aceita linhas cuja `unidade_id` é a da transação.
 *    Sem a variável definida, a comparação dá NULL e NADA aparece (falha fechada).
 *
 * Mesmo que alguém esqueça um `where unidade_id = ...` no código, o banco não entrega dados de outra unidade.
 */
import { sql } from 'drizzle-orm';
import { pgPolicy } from 'drizzle-orm/pg-core';

/** Unidade da transação atual, ou NULL quando não definida. */
export const UNIDADE_DA_TRANSACAO = sql`nullif(current_setting('app.unidade_id', true), '')::uuid`;

/** Política padrão: só enxerga e só grava linhas da unidade da transação. */
export function politicaDeIsolamentoPorUnidade(tabela: string) {
  return pgPolicy(`${tabela}_isolamento_por_unidade`, {
    as: 'permissive',
    for: 'all',
    to: 'public',
    using: sql`unidade_id = ${UNIDADE_DA_TRANSACAO}`,
    withCheck: sql`unidade_id = ${UNIDADE_DA_TRANSACAO}`,
  });
}
