import { describe, expect, it } from 'vitest';
import {
  dadosDeEliminacaoConcluidaSchema,
  dadosDeEliminacaoPedidaSchema,
  EVENTOS_DE_TITULAR,
  envelopeDeEventoSchema,
  SERVICOS,
} from './eventos.js';
import {
  ASSUNTOS_DA_EXPORTACAO,
  DECLARACAO_DOS_ASSUNTOS,
  RETIDOS_POR_OBRIGACAO_LEGAL,
  ASSUNTOS_POR_SERVICO,
  exportacaoDoServicoSchema,
  exportarDadosDoTitularQuerySchema,
  pedidoDeTitularSchema,
  protocoloSchema,
  registrarPedidoDeTitularSchema,
  registrarRespostaDoPedidoSchema,
  SERVICOS_COM_DADOS_DE_TITULAR,
} from './titulares.js';

const consultoraId = '00000000-0000-4000-8000-000000000001';
const potencialId = '00000000-0000-4000-8000-000000000002';
const contaId = '00000000-0000-4000-8000-000000000003';
const pedidoId = '00000000-0000-4000-8000-000000000004';

/** Mensagens dos problemas encontrados (para conferir o que a tela mostra). */
function mensagens(resultado: { success: boolean; error?: { issues: { message: string }[] } }) {
  return resultado.error?.issues.map((problema) => problema.message) ?? [];
}

describe('registrarPedidoDeTitularSchema', () => {
  const valido = { tipo: 'eliminacao', pessoa: { consultoraId, potencialId }, identidadeConfirmada: true };

  it('aceita um pedido com os cadastros da mesma pessoa', () => {
    expect(registrarPedidoDeTitularSchema.parse(valido)).toEqual(valido);
  });

  it('aceita um pedido só da conta de acesso (pessoa sem cadastro na unidade)', () => {
    const soConta = { tipo: 'acesso', pessoa: { contaId }, identidadeConfirmada: true };
    expect(registrarPedidoDeTitularSchema.parse(soConta)).toEqual(soConta);
  });

  it('exige ao menos um cadastro ou a conta', () => {
    const resultado = registrarPedidoDeTitularSchema.safeParse({ ...valido, pessoa: {} });
    expect(mensagens(resultado)).toContain('Escolha ao menos um cadastro ou a conta da pessoa.');
  });

  it('exige a confirmação de identidade', () => {
    for (const identidadeConfirmada of [false, undefined, 'sim']) {
      const resultado = registrarPedidoDeTitularSchema.safeParse({ ...valido, identidadeConfirmada });
      expect(mensagens(resultado)).toContain(
        'Confirme que quem pediu é a titular, pelo contato que já está no cadastro.',
      );
    }
  });

  it('recusa tipo desconhecido, ID inválido e campo a mais (o nome da pessoa nunca entra no pedido)', () => {
    expect(mensagens(registrarPedidoDeTitularSchema.safeParse({ ...valido, tipo: 'apagar' }))).toContain(
      'Tipo de pedido inválido.',
    );
    expect(mensagens(registrarPedidoDeTitularSchema.safeParse({ ...valido, tipo: undefined }))).toContain(
      'Escolha o tipo do pedido.',
    );
    expect(registrarPedidoDeTitularSchema.safeParse({ ...valido, pessoa: { consultoraId: 'nao-e-id' } }).success).toBe(
      false,
    );
    expect(registrarPedidoDeTitularSchema.safeParse({ ...valido, nome: 'Pessoa Exemplo' }).success).toBe(false);
    expect(
      registrarPedidoDeTitularSchema.safeParse({ ...valido, pessoa: { consultoraId, nome: 'Pessoa Exemplo' } }).success,
    ).toBe(false);
  });
});

describe('exportarDadosDoTitularQuerySchema', () => {
  it('usa os mesmos IDs da pessoa e exige ao menos um', () => {
    expect(exportarDadosDoTitularQuerySchema.parse({ consultoraId })).toEqual({ consultoraId });
    expect(exportarDadosDoTitularQuerySchema.safeParse({}).success).toBe(false);
  });
});

describe('protocoloSchema', () => {
  it('aceita a data e 6 caracteres sem 0, O, 1 e I', () => {
    expect(protocoloSchema.safeParse('20261210-K7QX2M').success).toBe(true);
    for (const invalido of ['20261210-K7QX2', '20261210-K7QX0M', '20261210-k7qx2m', '2026121-K7QX2M', '']) {
      expect(protocoloSchema.safeParse(invalido).success).toBe(false);
    }
  });
});

describe('registrarRespostaDoPedidoSchema', () => {
  it('aceita só uma data', () => {
    expect(registrarRespostaDoPedidoSchema.parse({ respondidoEm: '2026-12-11' })).toEqual({
      respondidoEm: '2026-12-11',
    });
    expect(registrarRespostaDoPedidoSchema.safeParse({ respondidoEm: '11/12/2026' }).success).toBe(false);
    expect(registrarRespostaDoPedidoSchema.safeParse({ respondidoEm: '2026-12-11', texto: 'x' }).success).toBe(false);
  });
});

describe('pedidoDeTitularSchema', () => {
  it('descreve um pedido de eliminação com o andamento de cada serviço, sem dado da pessoa', () => {
    const pedido = pedidoDeTitularSchema.parse({
      id: pedidoId,
      protocolo: '20261210-K7QX2M',
      tipo: 'eliminacao',
      pessoa: { consultoraId, potencialId, clienteId: null, contaId: null },
      situacao: 'em_andamento',
      recebidoEm: '2026-12-10T13:00:00.000Z',
      prazoEm: '2026-12-25',
      registradoPor: contaId,
      andamento: SERVICOS_COM_DADOS_DE_TITULAR.map((servico) => ({
        servico,
        concluidoEm: null,
        anonimizados: 0,
        apagados: 0,
      })),
      respondidoEm: null,
      respondidoPor: null,
    });
    expect(pedido.andamento).toHaveLength(4);
  });
});

describe('exportacaoDoServicoSchema', () => {
  it('aceita registros com histórico, inclusive o autor de conta removida', () => {
    const exportacao = {
      servico: 'equipe',
      geradoEm: '2026-12-10T13:00:00.000Z',
      secoes: [
        {
          assunto: 'cadastro_de_consultora',
          registros: [
            {
              id: consultoraId,
              dados: { nome: 'Consultora Exemplo', codigoMk: 'AB1234', telefone: null, ativa: true, notas: ['a'] },
              historico: [
                {
                  operacao: 'UPDATE',
                  ocorridoEm: '2026-12-01T10:00:00.000Z',
                  autorPapel: 'diretora',
                  dadosAnteriores: { nome: 'Consultora' },
                  dadosNovos: { nome: 'Consultora Exemplo' },
                },
              ],
            },
          ],
        },
      ],
    };
    expect(exportacaoDoServicoSchema.parse(exportacao)).toEqual(exportacao);
  });

  it('recusa assunto e serviço desconhecidos', () => {
    const base = { servico: 'equipe', geradoEm: '2026-12-10T13:00:00.000Z', secoes: [] };
    expect(exportacaoDoServicoSchema.safeParse({ ...base, servico: 'gateway' }).success).toBe(false);
    expect(
      exportacaoDoServicoSchema.safeParse({ ...base, secoes: [{ assunto: 'senha', registros: [] }] }).success,
    ).toBe(false);
  });
});

describe('ASSUNTOS_POR_SERVICO', () => {
  it('cada assunto é de um só serviço; só faltam os da identidade, que entram depois', () => {
    const distribuidos = Object.values(ASSUNTOS_POR_SERVICO).flat();
    expect(new Set(distribuidos).size).toBe(distribuidos.length);
    const faltando = ASSUNTOS_DA_EXPORTACAO.filter((assunto) => !(distribuidos as string[]).includes(assunto));
    expect(faltando).toEqual(['conta_de_acesso', 'registro_de_acesso']);
    expect(Object.keys(ASSUNTOS_POR_SERVICO).sort()).toEqual([...SERVICOS_COM_DADOS_DE_TITULAR].sort());
  });
});

describe('eventos de titular', () => {
  it('os serviços com dado de titular são os mesmos que publicam eventos', () => {
    expect([...SERVICOS_COM_DADOS_DE_TITULAR].sort()).toEqual([...SERVICOS].sort());
  });

  it('os tipos seguem o formato de routing key do envelope', () => {
    for (const tipo of Object.values(EVENTOS_DE_TITULAR)) {
      expect(
        envelopeDeEventoSchema.safeParse({
          id: 'evt-1',
          tipo,
          versao: 1,
          origem: 'identidade',
          unidadeId: pedidoId,
          ocorridoEm: '2026-12-10T13:00:00.000Z',
          dados: {},
        }).success,
      ).toBe(true);
    }
  });

  it('eliminacao_pedida leva só IDs, o protocolo e o motivo', () => {
    const dados = {
      pedidoId,
      protocolo: '20261217-K7QX2M',
      motivo: 'oposicao',
      pessoa: { consultoraId, potencialId: null, clienteId: null, contaId },
    };
    expect(dadosDeEliminacaoPedidaSchema.parse(dados)).toEqual(dados);
    expect(dadosDeEliminacaoPedidaSchema.safeParse({ ...dados, motivo: 'acesso' }).success).toBe(false);
    expect(dadosDeEliminacaoPedidaSchema.safeParse({ ...dados, protocolo: 'sem-formato' }).success).toBe(false);
    expect(dadosDeEliminacaoPedidaSchema.safeParse({ ...dados, protocolo: undefined }).success).toBe(false);
  });

  it('eliminacao_concluida leva só as contagens', () => {
    expect(dadosDeEliminacaoConcluidaSchema.parse({ pedidoId, anonimizados: 3, apagados: 1 })).toEqual({
      pedidoId,
      anonimizados: 3,
      apagados: 1,
    });
    expect(dadosDeEliminacaoConcluidaSchema.safeParse({ pedidoId, anonimizados: -1, apagados: 0 }).success).toBe(false);
  });
});

describe('declaração completa', () => {
  it('todo assunto da exportação tem os textos da declaração preenchidos', () => {
    for (const assunto of ASSUNTOS_DA_EXPORTACAO) {
      const declaracao = DECLARACAO_DOS_ASSUNTOS[assunto];
      for (const texto of Object.values(declaracao)) expect(texto.trim(), assunto).not.toBe('');
    }
  });

  it('o que fica por obrigação legal tem prazo e motivo', () => {
    expect(RETIDOS_POR_OBRIGACAO_LEGAL.length).toBeGreaterThan(0);
    for (const retido of RETIDOS_POR_OBRIGACAO_LEGAL) {
      expect(retido.prazo).not.toBe('');
      expect(retido.motivo).not.toBe('');
    }
  });
});
