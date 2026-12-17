import { describe, expect, it } from 'vitest';
import { AVISO_DA_DEMONSTRACAO, avisoDoAmbiente } from './ambiente';

describe('avisoDoAmbiente', () => {
  it('mostra o aviso na demonstração', () => {
    expect(avisoDoAmbiente('demo')).toBe(AVISO_DA_DEMONSTRACAO);
    expect(avisoDoAmbiente(' DEMO ')).toBe(AVISO_DA_DEMONSTRACAO);
  });

  it('não mostra nada fora da demonstração', () => {
    expect(avisoDoAmbiente(undefined)).toBeNull();
    expect(avisoDoAmbiente('')).toBeNull();
    expect(avisoDoAmbiente('producao')).toBeNull();
    expect(avisoDoAmbiente('demonstracao')).toBeNull();
  });
});
