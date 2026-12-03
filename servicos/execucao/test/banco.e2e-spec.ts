/**
 * Garantias do BANCO da execução, testadas direto com o papel da aplicação (execucao_app), sem a API.
 * Provam que, mesmo com um erro no código, o PostgreSQL não mistura unidades, não apaga tarefas nem
 * histórico e não aceita uma tarefa ou um compromisso em estado incoerente.
 */
import { randomUUID } from 'node:crypto';
import { verificarSegurancaDoBanco } from '@central/nucleo/banco';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

let app: pg.Pool;
let migrador: pg.Pool;
const unidadeA = randomUUID();
const unidadeB = randomUUID();
let tarefaDeA = '';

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

async function novaTarefa(unidade: string, titulo = 'Tarefa de teste'): Promise<string> {
  return naUnidade(unidade, async (c) => {
    const r = await c.query<{ id: string }>(`insert into tarefa (unidade_id, titulo) values ($1, $2) returning id`, [
      unidade,
      titulo,
    ]);
    return r.rows[0]!.id;
  });
}

beforeAll(async () => {
  app = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  tarefaDeA = await novaTarefa(unidadeA, 'Tarefa da A');
});

afterAll(async () => {
  await app?.end();
  await migrador?.end();
});

describe('Row-Level Security', () => {
  it('sem unidade definida na transação, nenhuma linha aparece (falha fechada)', async () => {
    const r = await naUnidade(null, (c) => c.query('select count(*)::int as n from tarefa'));
    expect(r.rows[0].n).toBe(0);
  });

  it('cada unidade só enxerga as próprias tarefas', async () => {
    expect(
      (await naUnidade(unidadeA, (c) => c.query('select id from tarefa where id = $1', [tarefaDeA]))).rowCount,
    ).toBe(1);
    expect(
      (await naUnidade(unidadeB, (c) => c.query('select id from tarefa where id = $1', [tarefaDeA]))).rowCount,
    ).toBe(0);
  });

  it('não grava tarefa de outra unidade nem move uma tarefa para outra unidade', async () => {
    await expect(
      naUnidade(unidadeA, (c) => c.query(`insert into tarefa (unidade_id, titulo) values ($1, 'Intrusa')`, [unidadeB])),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(unidadeA, (c) => c.query('update tarefa set unidade_id = $1 where id = $2', [unidadeB, tarefaDeA])),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('update vindo de outra unidade não afeta nada', async () => {
    const r = await naUnidade(unidadeB, (c) =>
      c.query(`update tarefa set titulo = 'Invadida' where id = $1`, [tarefaDeA]),
    );
    expect(r.rowCount).toBe(0);
  });
});

describe('menor privilégio do papel da aplicação', () => {
  it('não apaga tarefas (quem desiste cancela; o histórico fica)', async () => {
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from tarefa where id = $1', [tarefaDeA])),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('não altera nem apaga o histórico de alterações', async () => {
    await expect(
      naUnidade(unidadeA, (c) => c.query(`update registro_auditoria set operacao = 'INSERT'`)),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(naUnidade(unidadeA, (c) => c.query('delete from registro_auditoria'))).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('não cria nem altera estrutura (sem DDL)', async () => {
    await expect(app.query('create table invasora (id int)')).rejects.toMatchObject({ code: '42501' });
    await expect(app.query('alter table tarefa disable row level security')).rejects.toMatchObject({ code: '42501' });
    await expect(app.query('drop table tarefa')).rejects.toMatchObject({ code: '42501' });
  });

  it('cada alteração gera registro no histórico com usuário e nome, na mesma transação', async () => {
    const tarefa = await novaTarefa(unidadeA, 'Com histórico');
    const r = await naUnidade(unidadeA, async (c) => {
      await c.query(`select set_config('app.usuario_id', $1, true), set_config('app.usuario_nome', 'Fulana', true)`, [
        randomUUID(),
      ]);
      await c.query(`update tarefa set estado = 'em_andamento' where id = $1`, [tarefa]);
      // Gravar o mesmo valor não gera ruído no histórico.
      await c.query(`update tarefa set estado = 'em_andamento' where id = $1`, [tarefa]);
      return c.query(
        `select operacao, usuario_nome, dados_anteriores->>'estado' as antes, dados_novos->>'estado' as depois
           from registro_auditoria where registro_id = $1 order by ocorrido_em, id`,
        [tarefa],
      );
    });
    expect(r.rows).toEqual([
      { operacao: 'INSERT', usuario_nome: null, antes: null, depois: 'pendente' },
      { operacao: 'UPDATE', usuario_nome: 'Fulana', antes: 'pendente', depois: 'em_andamento' },
    ]);
  });
});

describe('coerência da tarefa garantida pelo banco', () => {
  /** Cada comando deixaria a tarefa incoerente: o CHECK do banco recusa (23514), mesmo vindo do serviço. */
  const atualizar = (tarefa: string, sql: string) =>
    naUnidade(unidadeA, (c) => c.query(`update tarefa set ${sql} where id = $1`, [tarefa]));

  it('"concluída" se e somente se houver dia de conclusão; resultado só em concluída', async () => {
    const tarefa = await novaTarefa(unidadeA);
    for (const incoerente of [`estado = 'concluida'`, `concluida_em = current_date`, `resultado = 'Feito'`]) {
      await expect(atualizar(tarefa, incoerente), incoerente).rejects.toMatchObject({ code: '23514' });
    }
    const coerente = await atualizar(tarefa, `estado = 'concluida', concluida_em = current_date, resultado = 'Feito'`);
    expect(coerente.rowCount).toBe(1);
  });

  it('vínculo vem completo (tipo e ID) e só de tipos conhecidos; estado, prioridade e título válidos', async () => {
    const tarefa = await novaTarefa(unidadeA);
    const incoerentes = [
      `vinculo_tipo = 'consultora'`,
      `vinculo_id = gen_random_uuid()`,
      `vinculo_tipo = 'cliente', vinculo_id = gen_random_uuid()`,
      `estado = 'perdida'`,
      `prioridade = 'urgente'`,
      `titulo = 'x'`,
    ];
    for (const incoerente of incoerentes) {
      await expect(atualizar(tarefa, incoerente), incoerente).rejects.toMatchObject({ code: '23514' });
    }
  });
});

describe('agenda (tabela compromisso)', () => {
  async function novoCompromisso(unidade: string): Promise<string> {
    return naUnidade(unidade, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into compromisso (unidade_id, titulo, tipo, data) values ($1, 'Reunião de teste', 'reuniao', '2026-12-10')
         returning id`,
        [unidade],
      );
      return r.rows[0]!.id;
    });
  }
  const atualizar = (compromisso: string, sql: string) =>
    naUnidade(unidadeA, (c) => c.query(`update compromisso set ${sql} where id = $1`, [compromisso]));

  it('isola por unidade, não apaga e registra o histórico na mesma transação', async () => {
    const compromisso = await novoCompromisso(unidadeA);
    expect(
      (await naUnidade(unidadeB, (c) => c.query('select id from compromisso where id = $1', [compromisso]))).rowCount,
    ).toBe(0);
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into compromisso (unidade_id, titulo, tipo, data) values ($1, 'Intruso', 'reuniao', current_date)`,
          [unidadeB],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from compromisso where id = $1', [compromisso])),
    ).rejects.toMatchObject({ code: '42501' });
    const historico = await naUnidade(unidadeA, (c) =>
      c.query(`select operacao from registro_auditoria where tabela = 'compromisso' and registro_id = $1`, [
        compromisso,
      ]),
    );
    expect(historico.rows).toEqual([{ operacao: 'INSERT' }]);
  });

  it('horário coerente, tipo e estado conhecidos, vínculo completo: o CHECK recusa o resto', async () => {
    const compromisso = await novoCompromisso(unidadeA);
    const incoerentes = [
      `hora_fim = '10:00'`,
      `hora_inicio = '10:00', hora_fim = '10:00'`,
      `hora_inicio = '10:00', hora_fim = '09:00'`,
      `tipo = 'festa'`,
      `estado = 'adiado'`,
      `vinculo_tipo = 'consultora'`,
      `vinculo_tipo = 'cliente', vinculo_id = gen_random_uuid()`,
      `titulo = 'x'`,
    ];
    for (const incoerente of incoerentes) {
      await expect(atualizar(compromisso, incoerente), incoerente).rejects.toMatchObject({ code: '23514' });
    }
    const coerente = await atualizar(compromisso, `hora_inicio = '09:00', hora_fim = '10:30', estado = 'cancelado'`);
    expect(coerente.rowCount).toBe(1);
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
