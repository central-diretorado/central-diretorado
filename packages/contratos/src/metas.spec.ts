import { describe, expect, it } from 'vitest';
import {
  atualizarMarcoSchema,
  criarMarcoSchema,
  fecharMesSchema,
  gravarMesDeMetasSchema,
  listarMesesDeMetasQuerySchema,
  MAXIMO_DE_UM_INDICADOR,
  mesDeMetasSchema,
  mesDeMetasVazio,
  mesDoDia,
  mesSchema,
  somarMeses,
} from './metas.js';

describe('mesSchema', () => {
  it('aceita AAAA-MM entre 2000 e 2099 e recusa o resto', () => {
    for (const mes of ['2000-01', '2026-12', '2099-12']) expect(mesSchema.safeParse(mes).success, mes).toBe(true);
    for (const mes of ['1999-12', '2100-01', '2026-13', '2026-00', '2026-1', '2026-12-01', '']) {
      expect(mesSchema.safeParse(mes).success, mes).toBe(false);
    }
  });
});

describe('mesDoDia e somarMeses', () => {
  it('tiram o mês do dia e somam meses atravessando o ano', () => {
    expect(mesDoDia('2026-12-08')).toBe('2026-12');
    expect(somarMeses('2026-12', 1)).toBe('2027-01');
    expect(somarMeses('2027-01', -1)).toBe('2026-12');
    expect(somarMeses('2026-12', -11)).toBe('2026-01');
    expect(somarMeses('2026-12', -12)).toBe('2025-12');
    expect(somarMeses('2026-06', 0)).toBe('2026-06');
  });
});

describe('gravarMesDeMetasSchema', () => {
  it('aceita números inteiros, vazio e observações; ausente vira vazio', () => {
    expect(gravarMesDeMetasSchema.parse({ metaPontos: 10_000, metaInicios: 10, pontos: null })).toEqual({
      metaPontos: 10_000,
      metaInicios: 10,
      pontos: null,
    });
    expect(gravarMesDeMetasSchema.parse({ observacoes: '  ' })).toEqual({ observacoes: null });
    expect(gravarMesDeMetasSchema.parse({})).toEqual({});
  });

  it('recusa negativo, fração, texto, número grande demais e campo a mais', () => {
    for (const corpo of [
      { metaPontos: -1 },
      { metaInicios: 1.5 },
      { metaAtivas: '10' },
      { pontos: MAXIMO_DE_UM_INDICADOR + 1 },
      { metaA3: 1, unidadeId: 'x' },
      { inicios: 3 },
    ]) {
      expect(gravarMesDeMetasSchema.safeParse(corpo).success, JSON.stringify(corpo)).toBe(false);
    }
  });
});

describe('fecharMesSchema', () => {
  it('exige inícios, ativas e A3; pontos podem ficar sem dado', () => {
    expect(fecharMesSchema.parse({ inicios: 3, ativas: 25, a3: 4 })).toEqual({ inicios: 3, ativas: 25, a3: 4 });
    expect(fecharMesSchema.parse({ inicios: 0, ativas: 0, a3: 0, pontos: null })).toMatchObject({ pontos: null });
    expect(fecharMesSchema.safeParse({ inicios: 3, ativas: 25 }).success).toBe(false);
    expect(fecharMesSchema.safeParse({ inicios: 3, ativas: 25, a3: null }).success).toBe(false);
    expect(fecharMesSchema.safeParse({ inicios: 3, ativas: 25, a3: 4, metaA3: 1 }).success).toBe(false);
  });
});

describe('listarMesesDeMetasQuerySchema', () => {
  it('aceita o intervalo em ordem e recusa o invertido', () => {
    expect(listarMesesDeMetasQuerySchema.parse({})).toEqual({});
    expect(listarMesesDeMetasQuerySchema.parse({ de: '2026-01', ate: '2026-12' })).toEqual({
      de: '2026-01',
      ate: '2026-12',
    });
    expect(listarMesesDeMetasQuerySchema.safeParse({ de: '2026-12', ate: '2026-01' }).success).toBe(false);
    expect(listarMesesDeMetasQuerySchema.safeParse({ de: '2026-1' }).success).toBe(false);
  });
});

describe('mesDeMetasVazio', () => {
  it('é um mês válido, sem nada gravado', () => {
    const vazio = mesDeMetasVazio('2026-12');
    expect(mesDeMetasSchema.parse(vazio)).toEqual(vazio);
    expect(vazio).toMatchObject({ mes: '2026-12', metaPontos: null, fechadoEm: null, atualizadoEm: null });
  });
});

describe('criarMarcoSchema e atualizarMarcoSchema', () => {
  it('normaliza o texto e aceita datas opcionais', () => {
    expect(
      criarMarcoSchema.parse({ nome: ' Carro Rosa ', criterio: ' A validar no regulamento ', dataAlvo: '2027-06-20' }),
    ).toEqual({ nome: 'Carro Rosa', criterio: 'A validar no regulamento', dataAlvo: '2027-06-20' });
    expect(criarMarcoSchema.parse({ nome: 'Diretoria', criterio: '', alcancadoEm: null })).toEqual({
      nome: 'Diretoria',
      criterio: null,
      alcancadoEm: null,
    });
  });

  it('recusa nome curto, data inválida, campo a mais e edição vazia', () => {
    expect(criarMarcoSchema.safeParse({ nome: 'D' }).success).toBe(false);
    expect(criarMarcoSchema.safeParse({ nome: 'Diretoria', dataAlvo: '20/06/2027' }).success).toBe(false);
    expect(criarMarcoSchema.safeParse({ nome: 'Diretoria', elegivel: true }).success).toBe(false);
    expect(atualizarMarcoSchema.safeParse({}).success).toBe(false);
    expect(atualizarMarcoSchema.parse({ alcancadoEm: '2026-12-01' })).toEqual({ alcancadoEm: '2026-12-01' });
  });
});
