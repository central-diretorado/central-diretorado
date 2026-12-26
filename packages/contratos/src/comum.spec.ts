import { describe, expect, it } from 'vitest';
import { idsQuerySchema, ordenacaoQuerySchema } from './comum.js';

describe('ordenacaoQuerySchema', () => {
  const schema = ordenacaoQuerySchema(['nome', 'prazo']);

  it('aceita só as colunas da lista, nos dois sentidos, com crescente como padrão', () => {
    expect(schema.parse({ ordenarPor: 'prazo', sentido: 'decrescente' })).toEqual({
      ordenarPor: 'prazo',
      sentido: 'decrescente',
    });
    expect(schema.parse({ ordenarPor: 'nome' })).toEqual({ ordenarPor: 'nome', sentido: 'crescente' });
  });

  it('sem ordenarPor, a lista fica na ordem de sempre', () => {
    expect(schema.parse({}).ordenarPor).toBeUndefined();
  });

  it('recusa coluna fora da lista e sentido desconhecido (nada da URL vai direto para o ORDER BY)', () => {
    expect(schema.safeParse({ ordenarPor: 'senha' }).success).toBe(false);
    expect(schema.safeParse({ ordenarPor: 'nome; drop table consultora' }).success).toBe(false);
    expect(schema.safeParse({ ordenarPor: 'nome', sentido: 'desc' }).success).toBe(false);
  });
});

describe('idsQuerySchema', () => {
  it('separa os IDs por vírgula', () => {
    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
    expect(idsQuerySchema.parse(`${a},${b}`)).toEqual([a, b]);
  });

  it('recusa lista vazia, ID inválido e mais de 100 IDs', () => {
    const id = crypto.randomUUID();
    expect(idsQuerySchema.safeParse('').success).toBe(false);
    expect(idsQuerySchema.safeParse(`${id},`).success).toBe(false);
    expect(idsQuerySchema.safeParse(`${id};${id}`).success).toBe(false);
    expect(idsQuerySchema.safeParse(Array.from({ length: 100 }, () => id).join(',')).success).toBe(true);
    expect(idsQuerySchema.safeParse(Array.from({ length: 101 }, () => id).join(',')).success).toBe(false);
  });
});
