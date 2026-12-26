import { describe, expect, it } from 'vitest';
import {
  atualizarAcompanhamentoSchema,
  encerrarAcompanhamentoSchema,
  iniciarAcompanhamentoSchema,
  listarBaseDaReativacaoQuerySchema,
  registrarContatoDeReativacaoSchema,
  REGRA_CONFIRMADA_DA_REATIVACAO,
  salvarConfiguracaoDaReativacaoSchema,
} from './reativacao.js';
import { MAXIMO_DE_STATUS_POR_LISTA } from './consultoras.js';

describe('salvarConfiguracaoDaReativacaoSchema', () => {
  it('normaliza os códigos: maiúsculas, sem repetição e em ordem', () => {
    expect(
      salvarConfiguracaoDaReativacaoSchema.parse({ statusElegiveis: ['p2', ' P1 ', 'P2'], statusAtivos: ['a3', 'A1'] }),
    ).toEqual({ statusElegiveis: ['P1', 'P2'], statusAtivos: ['A1', 'A3'] });
  });

  it('aceita a regra confirmada pela diretora como está (é ela que preenche o formulário)', () => {
    const regra = {
      statusElegiveis: [...REGRA_CONFIRMADA_DA_REATIVACAO.statusElegiveis],
      statusAtivos: [...REGRA_CONFIRMADA_DA_REATIVACAO.statusAtivos],
    };
    expect(salvarConfiguracaoDaReativacaoSchema.parse(regra)).toEqual(regra);
  });

  it('aceita listas vazias (a unidade ainda não salvou a regra)', () => {
    expect(salvarConfiguracaoDaReativacaoSchema.parse({ statusElegiveis: [], statusAtivos: [] })).toEqual({
      statusElegiveis: [],
      statusAtivos: [],
    });
  });

  it('recusa o mesmo status nas duas listas, mesmo escrito de outro jeito', () => {
    const resultado = salvarConfiguracaoDaReativacaoSchema.safeParse({
      statusElegiveis: ['P1', 'a1'],
      statusAtivos: ['A1'],
    });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.path).toEqual(['statusAtivos']);
  });

  it('recusa código fora do formato oficial, lista grande demais e campo desconhecido', () => {
    expect(salvarConfiguracaoDaReativacaoSchema.safeParse({ statusElegiveis: ['P 1'], statusAtivos: [] }).success).toBe(
      false,
    );
    const muitos = Array.from({ length: MAXIMO_DE_STATUS_POR_LISTA + 1 }, (_, i) => `P${i}`);
    expect(salvarConfiguracaoDaReativacaoSchema.safeParse({ statusElegiveis: muitos, statusAtivos: [] }).success).toBe(
      false,
    );
    expect(
      salvarConfiguracaoDaReativacaoSchema.safeParse({ statusElegiveis: [], statusAtivos: [], unidadeId: 'x' }).success,
    ).toBe(false);
  });
});

describe('acompanhamento', () => {
  it('começa na etapa "contato" e normaliza os textos', () => {
    const consultoraId = crypto.randomUUID();
    expect(iniciarAcompanhamentoSchema.parse({ consultoraId, proximaAcao: ' Ligar ', observacoes: '' })).toEqual({
      consultoraId,
      etapa: 'contato',
      proximaAcao: 'Ligar',
      observacoes: null,
    });
  });

  it('não deixa a situação ser escolhida pelo cliente (só encerramento ou status oficial a mudam)', () => {
    const consultoraId = crypto.randomUUID();
    expect(iniciarAcompanhamentoSchema.safeParse({ consultoraId, situacao: 'reativada' }).success).toBe(false);
    expect(atualizarAcompanhamentoSchema.safeParse({ situacao: 'reativada' }).success).toBe(false);
    expect(atualizarAcompanhamentoSchema.safeParse({ reativadaEm: '2026-12-01T00:00:00Z' }).success).toBe(false);
  });

  it('exige ao menos um campo ao alterar e motivo ao encerrar', () => {
    expect(atualizarAcompanhamentoSchema.safeParse({}).success).toBe(false);
    expect(atualizarAcompanhamentoSchema.parse({ etapa: 'treinamento' })).toEqual({ etapa: 'treinamento' });
    expect(encerrarAcompanhamentoSchema.safeParse({ motivo: '  ' }).success).toBe(false);
    expect(encerrarAcompanhamentoSchema.parse({ motivo: ' Sem interesse em voltar ' })).toEqual({
      motivo: 'Sem interesse em voltar',
    });
  });
});

describe('registrarContatoDeReativacaoSchema', () => {
  it('aceita o resultado do contato e recusa autor ou situação no corpo', () => {
    expect(
      registrarContatoDeReativacaoSchema.parse({ canal: 'whatsapp', resultado: 'pedido_confirmado', etapa: 'retorno' }),
    ).toEqual({ canal: 'whatsapp', resultado: 'pedido_confirmado', etapa: 'retorno' });
    expect(registrarContatoDeReativacaoSchema.safeParse({ canal: 'whatsapp', resultado: 'reativada' }).success).toBe(
      false,
    );
    expect(
      registrarContatoDeReativacaoSchema.safeParse({ canal: 'whatsapp', registradaPor: crypto.randomUUID() }).success,
    ).toBe(false);
  });
});

describe('listarBaseDaReativacaoQuerySchema', () => {
  it('ordena pelas colunas da tabela: nome, status, último contato ou próximo contato', () => {
    expect(listarBaseDaReativacaoQuerySchema.parse({ ordenarPor: 'ultimoContatoEm' }).ordenarPor).toBe(
      'ultimoContatoEm',
    );
    expect(listarBaseDaReativacaoQuerySchema.parse({ ordenarPor: 'statusOficial' }).ordenarPor).toBe('statusOficial');
    expect(listarBaseDaReativacaoQuerySchema.safeParse({ ordenarPor: 'codigoMk' }).success).toBe(false);
  });

  it('lista toda a base por padrão e aceita filtro de status e de atrasados', () => {
    expect(listarBaseDaReativacaoQuerySchema.parse({})).toMatchObject({ acompanhamento: 'todas', pagina: 1 });
    expect(listarBaseDaReativacaoQuerySchema.parse({ status: 'p2', atrasados: 'true' })).toMatchObject({
      status: 'P2',
      atrasados: true,
    });
  });
});
