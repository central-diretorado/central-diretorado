import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { ordenarPela, posicaoNaLista } from './ordenacao.js';

const dialeto = new PgDialect();
const coluna = sql.raw('"prazo"');

describe('ordenarPela', () => {
  it('põe os vazios no fim nos dois sentidos', () => {
    expect(dialeto.sqlToQuery(ordenarPela(coluna, 'crescente')).sql).toBe('"prazo" asc nulls last');
    expect(dialeto.sqlToQuery(ordenarPela(coluna, 'decrescente')).sql).toBe('"prazo" desc nulls last');
  });
});

describe('posicaoNaLista', () => {
  it('ordena pela posição numa lista fechada (o funil, a prioridade), com os valores como parâmetros', () => {
    const consulta = dialeto.sqlToQuery(posicaoNaLista(sql.raw('"prioridade"'), ['alta', 'media', 'baixa']));
    expect(consulta.sql).toBe('case "prioridade" when $1 then 0 when $2 then 1 when $3 then 2 end');
    expect(consulta.params).toEqual(['alta', 'media', 'baixa']);
  });
});
