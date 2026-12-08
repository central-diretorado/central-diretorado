import { listarConsultorasQuerySchema, STATUS_ATIVOS } from '@central/contratos';
import { describe, expect, it } from 'vitest';
import { contarComStatus, FILTRO_DAS_ATIVAS, normalizarFiltroDeStatus, opcoesDoFiltroDeStatus } from './status-oficial';

describe('contarComStatus', () => {
  const porStatus = [
    { status: 'A1', quantidade: 1 },
    { status: 'A2', quantidade: 4 },
    { status: 'A3', quantidade: 5 },
    { status: 'P1', quantidade: 2 },
    { status: null, quantidade: 3 },
  ];

  it('ativas = A1 + A2 + A3; quem está sem status ou inativa não entra', () => {
    expect(contarComStatus(porStatus, STATUS_ATIVOS)).toBe(10);
    expect(contarComStatus(porStatus, ['A3'])).toBe(5);
  });

  it('sem consultoras, ou sem nenhuma com esses status, dá zero', () => {
    expect(contarComStatus([], STATUS_ATIVOS)).toBe(0);
    expect(contarComStatus([{ status: 'T', quantidade: 2 }], STATUS_ATIVOS)).toBe(0);
  });
});

describe('filtro de status da lista de consultoras', () => {
  it('o filtro das ativas é aceito pela API como a lista A1, A2 e A3', () => {
    expect(listarConsultorasQuerySchema.parse({ status: FILTRO_DAS_ATIVAS }).status).toEqual(['A1', 'A2', 'A3']);
  });

  it('normaliza o que veio da URL', () => {
    expect(normalizarFiltroDeStatus(' a1, a2 ')).toBe('A1,A2');
    expect(normalizarFiltroDeStatus('')).toBe('');
  });

  it('oferece todos, ativas, a confirmar e os status confirmados', () => {
    expect(opcoesDoFiltroDeStatus('').map((opcao) => opcao.valor)).toEqual([
      '',
      'A1,A2,A3',
      'A_CONFIRMAR',
      'A1',
      'A2',
      'A3',
      'P1',
      'P2',
      'P3',
      'T',
      'N',
    ]);
  });

  it('um filtro fora da lista vira opção própria, para o campo mostrar o que está filtrado', () => {
    const opcoes = opcoesDoFiltroDeStatus('T2,T7');
    expect(opcoes.at(-1)).toEqual({ valor: 'T2,T7', rotulo: 'T2, T7' });
    expect(opcoesDoFiltroDeStatus('A3').filter((opcao) => opcao.valor === 'A3')).toHaveLength(1);
  });
});
