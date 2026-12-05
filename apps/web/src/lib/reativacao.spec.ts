import { salvarConfiguracaoDaReativacaoSchema } from '@central/contratos';
import { describe, expect, it } from 'vitest';
import { formatarMomento, lerListaDeStatus } from './reativacao';

describe('lerListaDeStatus', () => {
  it('separa por vírgula, ponto e vírgula ou espaço e ignora vazios', () => {
    expect(lerListaDeStatus('P1, p2;P3   A1')).toEqual(['P1', 'p2', 'P3', 'A1']);
    expect(lerListaDeStatus('  , ; ')).toEqual([]);
    expect(lerListaDeStatus('')).toEqual([]);
  });

  it('com o schema do contrato, vira a lista que a API grava', () => {
    expect(
      salvarConfiguracaoDaReativacaoSchema.parse({
        statusElegiveis: lerListaDeStatus('p3, P1 p1'),
        statusAtivos: lerListaDeStatus('a1'),
      }),
    ).toEqual({ statusElegiveis: ['P1', 'P3'], statusAtivos: ['A1'] });
  });
});

describe('formatarMomento', () => {
  it('mostra o instante no fuso da unidade (São Paulo), não no do servidor', () => {
    const texto = formatarMomento('2026-12-05T01:30:00Z');
    expect(texto).toContain('04/12/2026');
    expect(texto).toContain('22:30');
  });

  it('sem instante, mostra um traço', () => {
    expect(formatarMomento(null)).toBe('—');
  });
});
