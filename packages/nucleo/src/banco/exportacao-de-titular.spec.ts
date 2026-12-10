import { randomUUID } from 'node:crypto';
import { alteracaoExportadaSchema, registroExportadoSchema } from '@central/contratos';
import { describe, expect, it } from 'vitest';
import { paraAlteracaoExportada, paraDadosExportados } from './exportacao-de-titular.js';

describe('exportação de titular: conversão dos registros', () => {
  it('tira a unidade e os IDs de quem criou ou alterou, e passa as datas para ISO 8601', () => {
    const dados = paraDadosExportados({
      id: randomUUID(),
      unidadeId: randomUUID(),
      nome: '[teste] Consultora',
      telefone: null,
      dataInicio: '2026-01-10',
      criadoEm: new Date('2026-01-10T12:00:00Z'),
      criadoPor: randomUUID(),
      atualizadoPor: randomUUID(),
    });

    expect(dados).toEqual({
      id: expect.any(String),
      nome: '[teste] Consultora',
      telefone: null,
      dataInicio: '2026-01-10',
      criadoEm: '2026-01-10T12:00:00.000Z',
    });
  });

  it('a cópia do histórico (snake_case) sai em camelCase, sem os campos internos', () => {
    expect(
      paraDadosExportados({
        codigo_mk: 'AB1234',
        unidade_id: randomUUID(),
        criado_por: randomUUID(),
        etapa: 'contato',
      }),
    ).toEqual({ codigoMk: 'AB1234', etapa: 'contato' });
  });

  it('o que não é objeto vira null', () => {
    expect(paraDadosExportados(null)).toBeNull();
    expect(paraDadosExportados('texto')).toBeNull();
    expect(paraDadosExportados([1, 2])).toBeNull();
  });

  it('quem registrou ou alterou (ID e nome) fica fora: não é dado da titular', () => {
    expect(
      paraDadosExportados({
        consente: true,
        registradoEm: '2026-12-10T12:00:00.000Z',
        registradoPor: randomUUID(),
        registradoPorNome: 'Diretora Teste',
        maioridade_confirmada_por_nome: 'Diretora Teste',
        iniciadoraNome: '[teste] Iniciadora',
      }),
    ).toEqual({ consente: true, registradoEm: '2026-12-10T12:00:00.000Z', iniciadoraNome: '[teste] Iniciadora' });
  });

  it('uma linha do histórico vira uma alteração com o papel de quem alterou, sem o nome', () => {
    const alteracao = paraAlteracaoExportada({
      registro_id: randomUUID(),
      operacao: 'UPDATE',
      usuario_papel: 'diretora',
      dados_anteriores: { nome: '[teste] Antes', unidade_id: randomUUID() },
      dados_novos: { nome: '[teste] Depois', unidade_id: randomUUID() },
      ocorrido_em: new Date('2026-02-01T09:30:00Z'),
    });

    expect(alteracao).toEqual({
      operacao: 'UPDATE',
      ocorridoEm: '2026-02-01T09:30:00.000Z',
      autorPapel: 'diretora',
      dadosAnteriores: { nome: '[teste] Antes' },
      dadosNovos: { nome: '[teste] Depois' },
    });
    expect(alteracaoExportadaSchema.safeParse(alteracao).success).toBe(true);
  });

  it('o registro montado passa no schema do contrato', () => {
    const id = randomUUID();
    const registro = { id, dados: paraDadosExportados({ id, nome: '[teste] Cliente' }) ?? {}, historico: [] };
    expect(registroExportadoSchema.safeParse(registro).success).toBe(true);
  });
});
