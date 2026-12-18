import { describe, expect, it } from 'vitest';
import { lerDesde } from './restaurar.js';

describe('lerDesde (data do backup na linha de comando)', () => {
  const agora = new Date('2026-12-18T12:00:00Z');

  it('aceita ISO 8601 com fuso, até agora', () => {
    expect(lerDesde(['--desde', '2026-12-01T03:00:00Z'], agora)).toEqual(new Date('2026-12-01T03:00:00Z'));
    expect(lerDesde(['--desde', '2026-12-01T00:00:00-03:00'], agora)).toEqual(new Date('2026-12-01T03:00:00Z'));
  });

  it('recusa a falta, o valor sem fuso ou inválido e a data no futuro', () => {
    for (const argumentos of [
      [],
      ['--desde'],
      ['--desde', '2026-12-01'],
      ['--desde', '2026-12-01T03:00:00'],
      ['--desde', 'ontem'],
      ['--desde', '2026-12-19T00:00:00Z'],
    ]) {
      expect(lerDesde(argumentos, agora), argumentos.join(' ')).toBeUndefined();
    }
  });
});
