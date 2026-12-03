/**
 * Contas de calendário da agenda: semana de domingo a sábado, grade do mês, navegação entre períodos (inclusive
 * na virada do mês e do ano), endereço digitado errado e junção das páginas buscadas.
 */
import type { Compromisso, Pagina } from '@central/contratos';
import { describe, expect, it } from 'vitest';
import {
  consultaDoPeriodo,
  deslocar,
  diasDoPeriodo,
  enderecoDaAgenda,
  formatarHorario,
  juntarPaginas,
  lerFiltrosDaAgenda,
  paginasParaBuscar,
  periodoDaVisao,
  porDia,
  rotuloDoDia,
  rotuloDoPeriodo,
  type FiltrosDaAgenda,
} from './agenda';

const HOJE = '2026-12-03';
const padrao: FiltrosDaAgenda = { visao: 'semana', dia: HOJE, estado: 'agendado', tipo: null, meus: false };

describe('lerFiltrosDaAgenda', () => {
  it('sem nada na URL: semana de hoje, só os agendados', () => {
    expect(lerFiltrosDaAgenda({}, HOJE)).toEqual(padrao);
  });

  it('lê visão, dia e filtros', () => {
    expect(
      lerFiltrosDaAgenda(
        { visao: 'mes', dia: '2027-01-15', estado: 'todos', tipo: 'retorno', responsavel: 'eu' },
        HOJE,
      ),
    ).toEqual({ visao: 'mes', dia: '2027-01-15', estado: 'todos', tipo: 'retorno', meus: true });
  });

  it.each(['10/12/2026', '2026-02-30', '2026-13-01', '0202-12-10', '1999-12-31', '2100-01-01', 'amanhã'])(
    'dia digitado errado abre em hoje: %s',
    (dia) => {
      expect(lerFiltrosDaAgenda({ dia }, HOJE).dia).toBe(HOJE);
    },
  );

  it('valor desconhecido ou repetido na URL vira o padrão', () => {
    expect(lerFiltrosDaAgenda({ visao: 'ano', estado: 'adiado', tipo: 'festa', responsavel: 'ela' }, HOJE)).toEqual(
      padrao,
    );
    expect(lerFiltrosDaAgenda({ visao: ['dia', 'mes'] }, HOJE).visao).toBe('semana');
  });
});

describe('enderecoDaAgenda', () => {
  it('deixa os padrões fora da URL', () => {
    expect(enderecoDaAgenda({ ...padrao, dia: undefined })).toBe('/agenda');
    expect(enderecoDaAgenda({ ...padrao, visao: 'dia', tipo: 'reuniao', meus: true, estado: 'todos' })).toBe(
      `/agenda?visao=dia&dia=${HOJE}&estado=todos&tipo=reuniao&responsavel=eu`,
    );
  });
});

describe('períodos', () => {
  it('semana de domingo a sábado, mesmo cruzando o mês', () => {
    expect(periodoDaVisao('semana', '2026-12-10')).toEqual({ de: '2026-12-06', ate: '2026-12-12' });
    expect(periodoDaVisao('semana', '2026-12-06')).toEqual({ de: '2026-12-06', ate: '2026-12-12' });
    expect(periodoDaVisao('semana', '2026-12-01')).toEqual({ de: '2026-11-29', ate: '2026-12-05' });
  });

  it('mês: a grade inteira, de domingo a sábado, com 4 a 6 semanas', () => {
    // Dezembro de 2026 começa numa terça e acaba numa quinta.
    expect(periodoDaVisao('mes', '2026-12-10')).toEqual({ de: '2026-11-29', ate: '2027-01-02' });
    // Fevereiro de 2026 começa num domingo e acaba num sábado: quatro semanas exatas.
    expect(diasDoPeriodo(periodoDaVisao('mes', '2026-02-14'))).toHaveLength(28);
    // Agosto de 2026 começa num sábado e tem 31 dias: seis semanas.
    expect(diasDoPeriodo(periodoDaVisao('mes', '2026-08-20'))).toHaveLength(42);
    // Ano bissexto.
    expect(periodoDaVisao('mes', '2028-02-10').ate).toBe('2028-03-04');
  });

  it('dia é o próprio dia', () => {
    expect(periodoDaVisao('dia', HOJE)).toEqual({ de: HOJE, ate: HOJE });
    expect(diasDoPeriodo({ de: HOJE, ate: HOJE })).toEqual([HOJE]);
  });

  it('anterior e próximo, na virada do mês e do ano', () => {
    expect(deslocar('dia', '2026-12-31', 1)).toBe('2027-01-01');
    expect(deslocar('semana', '2026-12-03', -1)).toBe('2026-11-26');
    expect(deslocar('mes', '2026-12-31', 1)).toBe('2027-01-01');
    expect(deslocar('mes', '2027-01-31', 1)).toBe('2027-02-01');
    expect(deslocar('mes', '2026-01-15', -1)).toBe('2025-12-01');
  });
});

describe('busca na API', () => {
  it('período com os filtros da tela, cortado nos anos que a agenda aceita', () => {
    const filtros: FiltrosDaAgenda = { ...padrao, tipo: 'treinamento', meus: true, estado: 'todos' };
    const consulta = new URL(consultaDoPeriodo(filtros, { de: '2026-11-29', ate: '2027-01-02' }, 2), 'http://x');
    expect(Object.fromEntries(consulta.searchParams)).toEqual({
      de: '2026-11-29',
      ate: '2027-01-02',
      estado: 'todos',
      pagina: '2',
      tamanhoPagina: '100',
      tipo: 'treinamento',
      responsavel: 'eu',
    });
    // Janeiro de 2000 começa num sábado: a grade pegaria dezembro de 1999, que a API recusa.
    const borda = new URL(consultaDoPeriodo(padrao, periodoDaVisao('mes', '2000-01-10'), 1), 'http://x');
    expect(borda.searchParams.get('de')).toBe('2000-01-01');
  });

  it('busca até 5 páginas de 100 e avisa quando ficou faltando', () => {
    expect([0, 1, 100, 101, 500, 501, 5000].map(paginasParaBuscar)).toEqual([1, 1, 1, 2, 5, 5, 5]);
    const item = (id: string) => ({ id, data: HOJE }) as Compromisso;
    const pagina = (itens: Compromisso[], total: number): Pagina<Compromisso> => ({
      itens,
      total,
      pagina: 1,
      tamanhoPagina: 100,
    });
    // O "b" reaparece na segunda página (alguém criou um compromisso entre as duas buscas): fica uma vez só.
    expect(juntarPaginas([pagina([item('a'), item('b')], 3), pagina([item('b'), item('c')], 3)])).toEqual({
      itens: [item('a'), item('b'), item('c')],
      incompleto: false,
    });
    expect(juntarPaginas([pagina([item('a')], 501)]).incompleto).toBe(true);
    expect(juntarPaginas([])).toEqual({ itens: [], incompleto: false });
  });

  it('agrupa por dia mantendo a ordem da API', () => {
    const grupos = porDia([
      { id: '1', data: '2026-12-06' },
      { id: '2', data: '2026-12-08' },
      { id: '3', data: '2026-12-06' },
    ]);
    expect([...grupos.keys()]).toEqual(['2026-12-06', '2026-12-08']);
    expect(grupos.get('2026-12-06')?.map((item) => item.id)).toEqual(['1', '3']);
  });
});

describe('rótulos', () => {
  it('título do período, em português, sem depender do fuso do servidor', () => {
    expect(rotuloDoPeriodo('dia', '2026-12-10')).toBe('Quinta-feira, 10 de dezembro de 2026');
    expect(rotuloDoPeriodo('semana', '2026-12-10')).toBe('6 a 12 de dezembro de 2026');
    expect(rotuloDoPeriodo('semana', '2026-12-01')).toBe('29 de novembro a 5 de dezembro de 2026');
    expect(rotuloDoPeriodo('semana', '2026-12-31')).toBe('27 de dezembro de 2026 a 2 de janeiro de 2027');
    expect(rotuloDoPeriodo('mes', '2026-12-10')).toBe('Dezembro de 2026');
    expect(rotuloDoDia('2026-12-06')).toBe('Domingo, 6 de dezembro');
  });

  it('horário: início e término, só início ou sem horário', () => {
    expect(formatarHorario({ horaInicio: '14:00', horaFim: '15:30' })).toBe('14:00 às 15:30');
    expect(formatarHorario({ horaInicio: '09:00', horaFim: null })).toBe('09:00');
    expect(formatarHorario({ horaInicio: null, horaFim: null })).toBe('Sem horário');
  });
});
