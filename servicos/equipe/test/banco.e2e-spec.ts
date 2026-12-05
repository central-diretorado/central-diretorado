/**
 * Garantias do BANCO da equipe, testadas direto com o papel da aplicação (equipe_app), sem a API.
 * Provam que, mesmo com um erro no código, o PostgreSQL não mistura unidades nem apaga histórico.
 */
import { randomUUID } from 'node:crypto';
import { verificarSegurancaDoBanco } from '@central/nucleo/banco';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

let app: pg.Pool;
let migrador: pg.Pool;
const unidadeA = randomUUID();
const unidadeB = randomUUID();
let consultoraDeA = '';

/** Executa numa transação com a unidade definida, como o serviço faz (Banco.naUnidade). */
async function naUnidade<T>(unidade: string | null, trabalho: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const cliente = await app.connect();
  try {
    await cliente.query('begin');
    if (unidade) await cliente.query(`select set_config('app.unidade_id', $1, true)`, [unidade]);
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

beforeAll(async () => {
  app = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  consultoraDeA = await naUnidade(unidadeA, async (c) => {
    const r = await c.query<{ id: string }>(
      `insert into consultora (unidade_id, nome) values ($1, 'Consultora da A') returning id`,
      [unidadeA],
    );
    return r.rows[0]!.id;
  });
});

afterAll(async () => {
  await app?.end();
  await migrador?.end();
});

describe('Row-Level Security', () => {
  it('sem unidade definida na transação, nenhuma linha aparece (falha fechada)', async () => {
    const r = await naUnidade(null, (c) => c.query('select count(*)::int as n from consultora'));
    expect(r.rows[0].n).toBe(0);
  });

  it('cada unidade só enxerga as próprias linhas', async () => {
    expect(
      (await naUnidade(unidadeA, (c) => c.query('select id from consultora where id = $1', [consultoraDeA]))).rowCount,
    ).toBe(1);
    expect(
      (await naUnidade(unidadeB, (c) => c.query('select id from consultora where id = $1', [consultoraDeA]))).rowCount,
    ).toBe(0);
  });

  it('não grava linha de outra unidade nem move uma linha para outra unidade', async () => {
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(`insert into consultora (unidade_id, nome) values ($1, 'Intrusa')`, [unidadeB]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query('update consultora set unidade_id = $1 where id = $2', [unidadeB, consultoraDeA]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('update vindo de outra unidade não afeta nada', async () => {
    const r = await naUnidade(unidadeB, (c) =>
      c.query(`update consultora set nome = 'Invadida' where id = $1`, [consultoraDeA]),
    );
    expect(r.rowCount).toBe(0);
  });
});

describe('menor privilégio do papel da aplicação', () => {
  it('não apaga consultoras (cadastro é arquivado, não excluído)', async () => {
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from consultora where id = $1', [consultoraDeA])),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('não altera nem apaga o histórico de auditoria', async () => {
    await expect(
      naUnidade(unidadeA, (c) => c.query(`update registro_auditoria set operacao = 'INSERT'`)),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(naUnidade(unidadeA, (c) => c.query('delete from registro_auditoria'))).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('não cria nem altera estrutura (sem DDL), nem na caixa de saída', async () => {
    await expect(app.query('create table invasora (id int)')).rejects.toMatchObject({ code: '42501' });
    await expect(app.query('alter table consultora disable row level security')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(app.query('drop table nest_outbox.messages')).rejects.toMatchObject({ code: '42501' });
  });

  it('cada alteração gera registro de auditoria com usuário e nome, na mesma transação', async () => {
    const r = await naUnidade(unidadeA, async (c) => {
      await c.query(`select set_config('app.usuario_id', $1, true), set_config('app.usuario_nome', 'Fulana', true)`, [
        randomUUID(),
      ]);
      await c.query(`update consultora set observacoes = 'nota' where id = $1`, [consultoraDeA]);
      return c.query(
        `select operacao, usuario_id, usuario_nome from registro_auditoria where registro_id = $1 order by ocorrido_em`,
        [consultoraDeA],
      );
    });
    expect(r.rows.map((linha) => linha.operacao)).toEqual(['INSERT', 'UPDATE']);
    expect(r.rows[1].usuario_nome).toBe('Fulana');
  });
});

describe('funil de potenciais', () => {
  async function novoPotencial(unidade: string): Promise<string> {
    return naUnidade(unidade, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into potencial (unidade_id, nome) values ($1, 'Potencial de teste') returning id`,
        [unidade],
      );
      return r.rows[0]!.id;
    });
  }

  it('RLS também nos potenciais e nos contatos', async () => {
    const potencial = await novoPotencial(unidadeA);
    await naUnidade(unidadeA, (c) =>
      c.query(
        `insert into interacao_potencial (unidade_id, potencial_id, ocorrido_em, canal) values ($1, $2, current_date, 'whatsapp')`,
        [unidadeA, potencial],
      ),
    );
    const daOutra = await naUnidade(unidadeB, async (c) => ({
      potenciais: (await c.query('select id from potencial where id = $1', [potencial])).rowCount,
      contatos: (await c.query('select id from interacao_potencial where potencial_id = $1', [potencial])).rowCount,
    }));
    expect(daOutra).toEqual({ potenciais: 0, contatos: 0 });
  });

  it('contato de uma unidade não pode apontar para potencial de outra (FK composta)', async () => {
    const potencialDeA = await novoPotencial(unidadeA);
    await expect(
      naUnidade(unidadeB, (c) =>
        c.query(
          `insert into interacao_potencial (unidade_id, potencial_id, ocorrido_em, canal) values ($1, $2, current_date, 'whatsapp')`,
          [unidadeB, potencialDeA],
        ),
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('contatos são somente acréscimo e potenciais não são apagados', async () => {
    await expect(
      naUnidade(unidadeA, (c) => c.query(`update interacao_potencial set canal = 'outro'`)),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(naUnidade(unidadeA, (c) => c.query('delete from interacao_potencial'))).rejects.toMatchObject({
      code: '42501',
    });
    await expect(naUnidade(unidadeA, (c) => c.query('delete from potencial'))).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('"início" só existe com consultora e data de conversão, e convertido não muda de etapa', async () => {
    const potencial = await novoPotencial(unidadeA);
    await expect(
      naUnidade(unidadeA, (c) => c.query(`update potencial set etapa = 'inicio' where id = $1`, [potencial])),
    ).rejects.toMatchObject({ code: '23514' });
    await naUnidade(unidadeA, (c) =>
      c.query(`update potencial set etapa = 'inicio', consultora_id = $2, convertido_em = now() where id = $1`, [
        potencial,
        consultoraDeA,
      ]),
    );
    await expect(
      naUnidade(unidadeA, (c) => c.query(`update potencial set etapa = 'abordado' where id = $1`, [potencial])),
    ).rejects.toMatchObject({ code: '23514' });
  });
});

describe('reativação', () => {
  /** Consultora + acompanhamento em andamento, direto no banco (sem a API). */
  async function novoAcompanhamento(unidade: string): Promise<{ consultora: string; acompanhamento: string }> {
    return naUnidade(unidade, async (c) => {
      const consultora = await c.query<{ id: string }>(
        `insert into consultora (unidade_id, nome, status_oficial) values ($1, 'Inativa', 'P1') returning id`,
        [unidade],
      );
      const acompanhamento = await c.query<{ id: string }>(
        `insert into acompanhamento_reativacao (unidade_id, consultora_id) values ($1, $2) returning id`,
        [unidade, consultora.rows[0]!.id],
      );
      return { consultora: consultora.rows[0]!.id, acompanhamento: acompanhamento.rows[0]!.id };
    });
  }

  it('RLS na configuração, nos acompanhamentos e nos contatos', async () => {
    const unidade = randomUUID();
    const { acompanhamento } = await novoAcompanhamento(unidade);
    await naUnidade(unidade, async (c) => {
      await c.query(`insert into configuracao_reativacao (unidade_id, status_elegiveis) values ($1, '{P1}')`, [
        unidade,
      ]);
      await c.query(
        `insert into interacao_reativacao (unidade_id, acompanhamento_id, ocorrido_em, canal) values ($1, $2, current_date, 'telefone')`,
        [unidade, acompanhamento],
      );
    });
    const daOutra = await naUnidade(unidadeB, async (c) => ({
      configuracoes: (await c.query('select id from configuracao_reativacao where unidade_id = $1', [unidade]))
        .rowCount,
      acompanhamentos: (await c.query('select id from acompanhamento_reativacao where id = $1', [acompanhamento]))
        .rowCount,
      contatos: (await c.query('select id from interacao_reativacao where acompanhamento_id = $1', [acompanhamento]))
        .rowCount,
    }));
    expect(daOutra).toEqual({ configuracoes: 0, acompanhamentos: 0, contatos: 0 });
  });

  it('acompanhamento não aponta para consultora de outra unidade (FK composta)', async () => {
    await expect(
      naUnidade(unidadeB, (c) =>
        c.query(`insert into acompanhamento_reativacao (unidade_id, consultora_id) values ($1, $2)`, [
          unidadeB,
          consultoraDeA,
        ]),
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('contatos são somente acréscimo; acompanhamentos e configuração não são apagados', async () => {
    await expect(
      naUnidade(unidadeA, (c) => c.query(`update interacao_reativacao set canal = 'outro'`)),
    ).rejects.toMatchObject({ code: '42501' });
    for (const tabela of ['interacao_reativacao', 'acompanhamento_reativacao', 'configuracao_reativacao']) {
      await expect(naUnidade(unidadeA, (c) => c.query(`delete from ${tabela}`))).rejects.toMatchObject({
        code: '42501',
      });
    }
  });

  it('só um acompanhamento em andamento por consultora', async () => {
    const unidade = randomUUID();
    const { consultora } = await novoAcompanhamento(unidade);
    await expect(
      naUnidade(unidade, (c) =>
        c.query(`insert into acompanhamento_reativacao (unidade_id, consultora_id) values ($1, $2)`, [
          unidade,
          consultora,
        ]),
      ),
    ).rejects.toMatchObject({ code: '23505', constraint: 'acompanhamento_reativacao_em_andamento_un' });
  });

  it('"reativada" exige data e status oficial, e acompanhamento finalizado não muda mais (gatilho)', async () => {
    const unidade = randomUUID();
    const { acompanhamento } = await novoAcompanhamento(unidade);
    await expect(
      naUnidade(unidade, (c) =>
        c.query(`update acompanhamento_reativacao set situacao = 'reativada' where id = $1`, [acompanhamento]),
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await naUnidade(unidade, (c) =>
      c.query(
        `update acompanhamento_reativacao set situacao = 'reativada', reativada_em = now(), status_confirmado = 'A1' where id = $1`,
        [acompanhamento],
      ),
    );
    await expect(
      naUnidade(unidade, (c) =>
        c.query(`update acompanhamento_reativacao set etapa = 'treinamento' where id = $1`, [acompanhamento]),
      ),
    ).rejects.toMatchObject({ code: '23514', constraint: 'acompanhamento_reativacao_finalizado_imutavel' });
  });

  it('um status não pode estar nas duas listas da configuração', async () => {
    const unidade = randomUUID();
    await expect(
      naUnidade(unidade, (c) =>
        c.query(
          `insert into configuracao_reativacao (unidade_id, status_elegiveis, status_ativos) values ($1, '{P1,A1}', '{A1}')`,
          [unidade],
        ),
      ),
    ).rejects.toMatchObject({ code: '23514', constraint: 'configuracao_reativacao_listas_disjuntas' });
  });

  it('mudanças na configuração vão para o histórico de alterações', async () => {
    const unidade = randomUUID();
    const r = await naUnidade(unidade, async (c) => {
      await c.query(`select set_config('app.usuario_nome', 'Fulana', true)`);
      await c.query(`insert into configuracao_reativacao (unidade_id, status_elegiveis) values ($1, '{P1}')`, [
        unidade,
      ]);
      await c.query(`update configuracao_reativacao set status_ativos = '{A1}' where unidade_id = $1`, [unidade]);
      return c.query<{ operacao: string; usuario_nome: string }>(
        `select operacao, usuario_nome from registro_auditoria where tabela = 'configuracao_reativacao' and unidade_id = $1 order by ocorrido_em, operacao`,
        [unidade],
      );
    });
    expect(r.rows.map((linha) => linha.operacao)).toEqual(['INSERT', 'UPDATE']);
    expect(r.rows[1]?.usuario_nome).toBe('Fulana');
  });
});

describe('verificação de segurança na partida do serviço', () => {
  it('aceita o papel da aplicação', async () => {
    await expect(verificarSegurancaDoBanco(app)).resolves.toBeUndefined();
  });

  it('recusa subir conectado com o papel dono das tabelas', async () => {
    await expect(verificarSegurancaDoBanco(migrador)).rejects.toThrow(/dono de tabelas/);
  });
});
