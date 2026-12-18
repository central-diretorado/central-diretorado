/**
 * Eliminação a pedido da titular na manutenção do desenvolvimento (ADR 0032, PR 5b-2), direto no banco com os papéis
 * reais. A tarefa roda só nas unidades deste arquivo: os testes de consumo, em paralelo, anotam pendências em outras.
 *
 * Confere: as observações dos registros de curso, o objetivo, as observações do plano e as de cada etapa ficam vazios,
 * e o resto fica; o histórico perde o conteúdo copiado; o registro de exclusões, a conclusão e a pendência; o gatilho
 * do histórico e a verificação de partida.
 */
import { randomUUID } from 'node:crypto';
import {
  AUTOR_DA_MANUTENCAO,
  Banco,
  ConfiguracaoDoBancoInsegura,
  criarDrizzle,
  criarPool,
  tarefaDeEliminacaoDeTitular,
  verificarSegurancaDoBanco,
} from '@central/nucleo/banco';
import { fromDrizzle, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import * as esquema from '../src/banco/esquema.js';
import { regrasDeEliminacaoDoDesenvolvimento } from '../src/manutencao/eliminacao.js';
import { RegistroEmMemoria } from './registro-em-memoria.js';

const OBSERVACAO = 'Comentou que a Consultora Titular vai se mudar';

let app: pg.Pool;
let manutencao: pg.Pool;
let migrador: pg.Pool;
let poolDaManutencao: pg.Pool;
let banco: Banco;
let caixaDeSaida: PostgresOutboxStore;

const diretora = randomUUID();

/** Transação com a unidade e o autor definidos, como o serviço faz (Banco.naUnidade). */
async function naUnidade<T>(pool: pg.Pool, unidade: string, trabalho: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query('begin');
    await cliente.query(
      `select set_config('app.unidade_id', $1, true), set_config('app.usuario_id', $2, true),
              set_config('app.usuario_nome', 'Diretora de teste', true)`,
      [unidade, diretora],
    );
    const resultado = await trabalho(cliente);
    await cliente.query('commit');
    return resultado;
  } catch (erro) {
    await cliente.query('rollback');
    throw erro;
  } finally {
    cliente.release();
  }
}

async function inserir(unidade: string, comando: string, valores: unknown[]) {
  const r = await naUnidade(app, unidade, (c) => c.query<{ id: string }>(`${comando} returning id`, valores));
  return r.rows[0]!.id;
}

async function ler<T extends pg.QueryResultRow>(unidade: string, comando: string, valores: unknown[] = []) {
  return (await naUnidade(migrador, unidade, (c) => c.query<T>(comando, valores))).rows;
}

const etapa = (tema: string, observacoes: string | null) => ({
  id: randomUUID(),
  tema,
  conteudo: 'Vídeo da semana',
  tarefa: null,
  link: null,
  assistidoEm: '2026-12-01',
  executadoEm: null,
  observacoes,
});

beforeAll(async () => {
  app = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  manutencao = new pg.Pool({ connectionString: inject('bancoUrlManutencao'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  poolDaManutencao = criarPool({
    url: inject('bancoUrlManutencao'),
    maximo: 1,
    nomeDaAplicacao: 'desenvolvimento-manutencao-teste',
  });
  const drizzle = criarDrizzle(poolDaManutencao, esquema);
  banco = new Banco(drizzle);
  caixaDeSaida = new PostgresOutboxStore({ executor: fromDrizzle(drizzle), migrate: false });
});

afterAll(async () => {
  await app?.end();
  await manutencao?.end();
  await migrador?.end();
  await poolDaManutencao?.end();
});

describe('eliminação de uma consultora', () => {
  const unidade = randomUUID();
  const consultora = randomUUID();
  const outraConsultora = randomUUID();
  const registro = new RegistroEmMemoria();
  const ids: Record<string, string> = {};
  const etapas = [etapa('Boas-vindas', OBSERVACAO), etapa('Primeira venda', null)];
  let pedidoId = '';
  let mensagens: { topic: string; key: string | null; payload: unknown }[] = [];
  let tocados = 0;

  beforeAll(async () => {
    const curso = await inserir(
      unidade,
      `insert into curso (unidade_id, titulo, categoria) values ($1, 'Curso de teste', 'digital')`,
      [unidade],
    );
    ids['registroDeCurso'] = await inserir(
      unidade,
      `insert into registro_de_curso (unidade_id, curso_id, consultora_id, status, concluido_em, observacoes)
       values ($1, $2, $3, 'concluido', current_date, $4)`,
      [unidade, curso, consultora, OBSERVACAO],
    );
    ids['registroDeOutra'] = await inserir(
      unidade,
      `insert into registro_de_curso (unidade_id, curso_id, consultora_id, status, observacoes)
       values ($1, $2, $3, 'sem_registro', 'Não mexer')`,
      [unidade, curso, outraConsultora],
    );
    const trilha = await inserir(unidade, `insert into trilha (unidade_id, nome, etapas) values ($1, 'Trilha', $2)`, [
      unidade,
      JSON.stringify(etapas.map(({ id, tema, conteudo, tarefa, link }) => ({ id, tema, conteudo, tarefa, link }))),
    ]);
    ids['plano'] = await inserir(
      unidade,
      `insert into plano_individual (unidade_id, consultora_id, trilha_id, objetivo, inicio, observacoes, etapas)
       values ($1, $2, $3, 'Chegar a diretora', current_date, $4, $5)`,
      [unidade, consultora, trilha, OBSERVACAO, JSON.stringify(etapas)],
    );

    pedidoId = randomUUID();
    await naUnidade(app, unidade, (c) =>
      c.query(
        `insert into anonimizacao_pendente (unidade_id, pedido_id, protocolo, motivo, consultora_id)
         values ($1, $2, '20261217-K7QX2M', 'oposicao', $3)`,
        [unidade, pedidoId, consultora],
      ),
    );

    const tarefa = tarefaDeEliminacaoDeTitular({
      servico: 'desenvolvimento',
      regras: regrasDeEliminacaoDoDesenvolvimento,
      registro,
      caixaDeSaida,
    });
    const adicionar = vi.spyOn(caixaDeSaida, 'add');
    tocados = await banco.naUnidade({ unidadeId: unidade, usuarioId: '', ...AUTOR_DA_MANUTENCAO }, (tx) =>
      tarefa.executar(tx, unidade),
    );
    mensagens = adicionar.mock.calls.flatMap(([, lista]) => [...lista]);
    adicionar.mockRestore();
  });

  it('limpa as observações do curso e do plano, o objetivo e as observações de cada etapa; o resto fica', async () => {
    expect(tocados).toBe(2);
    const [registroDeCurso] = await ler(unidade, 'select status, observacoes from registro_de_curso where id = $1', [
      ids['registroDeCurso'],
    ]);
    expect(registroDeCurso).toEqual({ status: 'concluido', observacoes: null });
    const [plano] = await ler<{ objetivo: unknown; observacoes: unknown; etapas: unknown }>(
      unidade,
      'select objetivo, observacoes, etapas from plano_individual where id = $1',
      [ids['plano']],
    );
    expect(plano).toEqual({
      objetivo: null,
      observacoes: null,
      etapas: etapas.map((e) => ({ ...e, observacoes: null })),
    });
    const [deOutra] = await ler(unidade, 'select observacoes from registro_de_curso where id = $1', [
      ids['registroDeOutra'],
    ]);
    expect(deOutra).toEqual({ observacoes: 'Não mexer' });
  });

  it('apaga o conteúdo copiado no histórico, grava a exclusão, publica a conclusão e apaga a pendência', async () => {
    const historico = await ler<{ dados_anteriores: unknown; dados_novos: unknown }>(
      unidade,
      'select dados_anteriores, dados_novos from registro_auditoria where registro_id = any($1)',
      [[ids['registroDeCurso'], ids['plano']]],
    );
    expect(historico.length).toBeGreaterThanOrEqual(4);
    for (const linha of historico) expect(linha).toEqual({ dados_anteriores: null, dados_novos: null });
    expect(
      await ler(
        unidade,
        `select 1 from registro_auditoria where concat_ws(' ', dados_anteriores, dados_novos) like $1`,
        ['%Consultora Titular%'],
      ),
    ).toEqual([]);

    const [gravado] = registro.da('exclusoes');
    expect(gravado?.chave).toMatch(/-20261217-K7QX2M-desenvolvimento\.json$/);
    expect(gravado?.conteudo).toMatchObject({
      servico: 'desenvolvimento',
      motivo: 'oposicao',
      consultoraId: consultora,
    });
    expect(mensagens).toEqual([
      expect.objectContaining({
        topic: 'titular.eliminacao_concluida',
        key: pedidoId,
        payload: { versao: 1, unidadeId: unidade, dados: { pedidoId, anonimizados: 2, apagados: 0 } },
      }),
    ]);
    expect(await ler(unidade, 'select 1 from anonimizacao_pendente')).toEqual([]);
  });
});

describe('gatilho de limpeza do histórico e verificação de partida', () => {
  const unidade = randomUUID();
  const recusa = { code: '23514', constraint: 'registro_auditoria_so_limpeza' };

  it('o gatilho só aceita "Conta removida" e o conteúdo apagado', async () => {
    const r = await naUnidade(app, unidade, (c) =>
      c.query<{ id: string }>(
        `insert into registro_auditoria (unidade_id, tabela, registro_id, operacao, usuario_nome, dados_novos)
         values ($1, 'plano_individual', $2, 'INSERT', 'Fulana de Tal', '{"objetivo":"x"}') returning id`,
        [unidade, randomUUID()],
      ),
    );
    const id = r.rows[0]!.id;
    for (const comando of [
      `update registro_auditoria set usuario_nome = 'Outra pessoa' where id = $1`,
      `update registro_auditoria set dados_novos = '{"objetivo":"y"}' where id = $1`,
    ]) {
      await expect(
        naUnidade(manutencao, unidade, (c) => c.query(comando, [id])),
        comando,
      ).rejects.toMatchObject(recusa);
    }
    await naUnidade(manutencao, unidade, (c) =>
      c.query(`update registro_auditoria set usuario_nome = 'Conta removida', dados_novos = null where id = $1`, [id]),
    );
  });

  it('a verificação de partida aceita a manutenção com o gatilho e recusa sem ele', async () => {
    await expect(verificarSegurancaDoBanco(manutencao, 'manutencao')).resolves.toBeUndefined();
    await expect(verificarSegurancaDoBanco(manutencao, 'aplicacao')).rejects.toThrow(ConfiguracaoDoBancoInsegura);
    await migrador.query('alter table registro_auditoria disable trigger registro_auditoria_so_limpeza');
    try {
      await expect(verificarSegurancaDoBanco(manutencao, 'manutencao')).rejects.toThrow(
        /registro_auditoria_so_limpeza não existe ou está desligado/,
      );
    } finally {
      await migrador.query('alter table registro_auditoria enable trigger registro_auditoria_so_limpeza');
    }
  });
});
