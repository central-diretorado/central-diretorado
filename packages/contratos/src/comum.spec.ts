import { describe, expect, it } from 'vitest';
import { idsQuerySchema } from './comum.js';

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
