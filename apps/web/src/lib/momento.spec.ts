import { describe, expect, it } from 'vitest';
import { formatarMomento } from './momento';

describe('formatarMomento', () => {
  it('mostra o instante no fuso da unidade (São Paulo), não no do servidor', () => {
    const texto = formatarMomento('2026-12-05T01:30:00Z');
    expect(texto).toContain('04/12/2026');
    expect(texto).toContain('22:30');
  });

  it('sem instante, mostra um traço', () => {
    expect(formatarMomento(null)).toBe('—');
    expect(formatarMomento(undefined)).toBe('—');
  });
});
