import { describe, expect, it } from 'vitest';
import { foraDoAr, temDados } from './painel';

describe('temDados', () => {
  it('o serviço respondeu: tem dado', () => {
    expect(temDados({ total: 0 })).toBe(true);
    expect(temDados([])).toBe(true);
  });

  it('dado que parece vazio continua sendo dado (não é truthiness)', () => {
    expect(temDados(0)).toBe(true);
    expect(temDados('')).toBe(true);
    expect(temDados(false)).toBe(true);
  });

  it('serviço fora do ar e falta de permissão não têm dado', () => {
    expect(temDados(null)).toBe(false);
    expect(temDados(undefined)).toBe(false);
  });
});

describe('foraDoAr', () => {
  it('só o nulo é serviço fora do ar', () => {
    expect(foraDoAr(null)).toBe(true);
  });

  it('sem permissão não é fora do ar: a tela não mostra aviso nenhum', () => {
    expect(foraDoAr(undefined)).toBe(false);
  });

  it('com dado não é fora do ar, nem quando o dado parece vazio', () => {
    expect(foraDoAr({ total: 0 })).toBe(false);
    expect(foraDoAr(0)).toBe(false);
    expect(foraDoAr('')).toBe(false);
  });
});
