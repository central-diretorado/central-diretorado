import {
  fecharMesSchema,
  mesDeMetasVazio,
  type MesDeMetas,
  type ResumoConsultoras,
  type ResumoPotenciais,
} from '@central/contratos';
import { describe, expect, it } from 'vitest';
import {
  formatarMes,
  formatarNumero,
  lerMesDaUrl,
  metaDe,
  numeroDoCampo,
  numerosDoMomento,
  porcentagemDaMeta,
  realizadosDoMes,
  temAlgumaMeta,
} from './metas';

describe('lerMesDaUrl e formatarMes', () => {
  it('aceita AAAA-MM e troca o resto pelo mês atual', () => {
    expect(lerMesDaUrl('2026-11', '2026-12')).toBe('2026-11');
    for (const texto of ['', '2026-13', '2026-1', 'dezembro', '1999-12']) {
      expect(lerMesDaUrl(texto, '2026-12'), texto).toBe('2026-12');
    }
  });

  it('escreve o mês por extenso', () => {
    expect(formatarMes('2026-12')).toBe('dezembro de 2026');
    expect(formatarMes('2027-03')).toBe('março de 2027');
  });
});

describe('numeroDoCampo e formatarNumero', () => {
  it('vazio vira nulo; aceita inteiro com ou sem separador de milhar', () => {
    expect(numeroDoCampo('')).toBeNull();
    expect(numeroDoCampo('  ')).toBeNull();
    expect(numeroDoCampo(undefined)).toBeNull();
    expect(numeroDoCampo('10000')).toBe(10_000);
    expect(numeroDoCampo(' 10.000 ')).toBe(10_000);
    expect(numeroDoCampo('1.234.567')).toBe(1_234_567);
  });

  it('o resto vira NaN, que o schema recusa', () => {
    for (const texto of ['2,5', '2.5', '-1', '10.00', 'dez', '1e3']) {
      expect(numeroDoCampo(texto), texto).toBeNaN();
    }
    expect(fecharMesSchema.safeParse({ inicios: numeroDoCampo('2,5'), ativas: 1, a3: 1 }).success).toBe(false);
  });

  it('formata com separador de milhar e mostra traço sem valor', () => {
    expect(formatarNumero(10_000)).toBe('10.000');
    expect(formatarNumero(0)).toBe('0');
    expect(formatarNumero(null)).toBe('—');
  });
});

describe('porcentagemDaMeta', () => {
  it('arredonda; sem meta, meta zero ou sem realizado não há porcentagem', () => {
    expect(porcentagemDaMeta(7, 10)).toBe(70);
    expect(porcentagemDaMeta(1, 3)).toBe(33);
    expect(porcentagemDaMeta(12, 10)).toBe(120);
    expect(porcentagemDaMeta(5, 0)).toBeNull();
    expect(porcentagemDaMeta(5, null)).toBeNull();
    expect(porcentagemDaMeta(null, 10)).toBeNull();
  });
});

describe('numerosDoMomento', () => {
  const consultoras: ResumoConsultoras = {
    total: 12,
    arquivadas: 0,
    porStatus: [
      { status: 'A1', quantidade: 2 },
      { status: 'A3', quantidade: 3 },
      { status: 'P1', quantidade: 4 },
      { status: null, quantidade: 3 },
    ],
  };
  const potenciais: ResumoPotenciais = {
    contatosHoje: 0,
    iniciosNoMes: 4,
    retornosAtrasados: 0,
    emAndamento: 0,
    porEtapa: [],
  };

  it('inícios do funil; ativas e A3 do cadastro, como no painel', () => {
    expect(numerosDoMomento(consultoras, potenciais)).toEqual({ inicios: 4, ativas: 5, a3: 3 });
  });

  it('sem um dos resumos, não há números do momento', () => {
    expect(numerosDoMomento(null, potenciais)).toBeNull();
    expect(numerosDoMomento(consultoras, undefined)).toBeNull();
  });
});

describe('realizadosDoMes', () => {
  const aberto: MesDeMetas = { ...mesDeMetasVazio('2026-12'), metaInicios: 10, pontos: 3_000 };
  const momento = { inicios: 4, ativas: 30, a3: 6 };

  it('mês aberto: pontos digitados e números de agora', () => {
    expect(realizadosDoMes(aberto, momento)).toEqual({
      pontos: { valor: 3_000, fonte: 'digitado' },
      inicios: { valor: 4, fonte: 'momento' },
      ativas: { valor: 30, fonte: 'momento' },
      a3: { valor: 6, fonte: 'momento' },
    });
  });

  it('mês aberto sem números de agora (mês passado ou equipe fora do ar): sem dado', () => {
    expect(realizadosDoMes({ ...aberto, pontos: null }, null)).toEqual({
      pontos: { valor: null, fonte: 'sem_dado' },
      inicios: { valor: null, fonte: 'sem_dado' },
      ativas: { valor: null, fonte: 'sem_dado' },
      a3: { valor: null, fonte: 'sem_dado' },
    });
  });

  it('mês fechado: o que foi confirmado, mesmo com números de agora diferentes', () => {
    const fechado: MesDeMetas = {
      ...aberto,
      inicios: 7,
      ativas: 31,
      a3: 5,
      fechadoEm: '2026-12-31T20:00:00.000Z',
    };
    expect(realizadosDoMes(fechado, momento)).toEqual({
      pontos: { valor: 3_000, fonte: 'fechamento' },
      inicios: { valor: 7, fonte: 'fechamento' },
      ativas: { valor: 31, fonte: 'fechamento' },
      a3: { valor: 5, fonte: 'fechamento' },
    });
  });
});

describe('metaDe e temAlgumaMeta', () => {
  it('lê a meta de cada indicador', () => {
    const mes: MesDeMetas = { ...mesDeMetasVazio('2026-12'), metaPontos: 10_000, metaA3: 8 };
    expect(metaDe(mes, 'pontos')).toBe(10_000);
    expect(metaDe(mes, 'a3')).toBe(8);
    expect(metaDe(mes, 'inicios')).toBeNull();
    expect(temAlgumaMeta(mes)).toBe(true);
    expect(temAlgumaMeta(mesDeMetasVazio('2026-12'))).toBe(false);
  });
});
