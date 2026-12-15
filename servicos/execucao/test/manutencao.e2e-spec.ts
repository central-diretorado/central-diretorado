/**
 * Base da manutenção (ADR 0029 e ADR 0032, atualização de 15/12/2026), testada direto no banco com os papéis reais.
 * A lista de unidades vem da função manutencao.unidades_com_dados() (dono execucao_lista_unidades, sem login e com
 * BYPASSRLS); o papel de manutenção continua sob o RLS. A rotina em si é testada na equipe.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let app: pg.Pool;
let manutencao: pg.Pool;
let migrador: pg.Pool;
const unidadeA = randomUUID();
const unidadeB = randomUUID();

/** Transação com a unidade definida, como o serviço faz (Banco.naUnidade). */
async function naUnidade<T>(pool: pg.Pool, unidade: string, trabalho: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query('begin');
    await cliente.query(`select set_config('app.unidade_id', $1, true)`, [unidade]);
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
  manutencao = new pg.Pool({ connectionString: inject('bancoUrlManutencao'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  // Uma tarefa na unidade A e uma cliente na B: a lista junta as tabelas que a retenção percorre.
  await naUnidade(app, unidadeA, (c) =>
    c.query(`insert into tarefa (unidade_id, titulo) values ($1, 'Tarefa da A')`, [unidadeA]),
  );
  await naUnidade(app, unidadeB, (c) =>
    c.query(
      `insert into cliente (unidade_id, nome, maioridade_confirmada_em, maioridade_confirmada_por)
       values ($1, 'Cliente da B', now(), gen_random_uuid())`,
      [unidadeB],
    ),
  );
});

afterAll(async () => {
  await app?.end();
  await manutencao?.end();
  await migrador?.end();
});

describe('papel de manutenção (execucao_manutencao)', () => {
  it('sem unidade definida na transação, não vê nenhuma linha (o RLS vale para ele)', async () => {
    for (const tabela of ['tarefa', 'compromisso', 'cliente']) {
      const r = await manutencao.query<{ n: number }>(`select count(*)::int as n from ${tabela}`);
      expect(r.rows[0]!.n, tabela).toBe(0);
    }
  });

  it('com a unidade definida, vê só as linhas dela', async () => {
    const r = await naUnidade(manutencao, unidadeA, (c) =>
      c.query<{ daUnidade: number; deOutras: number }>(
        `select count(*) filter (where unidade_id = $1)::int as "daUnidade",
                count(*) filter (where unidade_id <> $1)::int as "deOutras"
           from tarefa`,
        [unidadeA],
      ),
    );
    expect(r.rows[0]).toEqual({ daUnidade: 1, deOutras: 0 });
  });
});

describe('manutencao.unidades_com_dados()', () => {
  it('devolve só IDs, de todas as unidades com dados', async () => {
    const r = await manutencao.query('select * from manutencao.unidades_com_dados()');
    expect(r.fields).toHaveLength(1);
    const ids = r.rows.map((linha: Record<string, unknown>) => Object.values(linha)[0]);
    expect(ids).toEqual(expect.arrayContaining([unidadeA, unidadeB]));
    for (const id of ids) expect(id).toMatch(UUID);
    expect(new Set(ids).size).toBe(ids.length); // sem repetidas
  });

  it('nenhum outro papel consegue executar a função', async () => {
    for (const pool of [app, migrador]) {
      await expect(pool.query('select * from manutencao.unidades_com_dados()')).rejects.toMatchObject({
        code: '42501',
      });
    }
  });

  it('o dono da função (execucao_lista_unidades) não tem login e é o único com BYPASSRLS', async () => {
    const r = await migrador.query<{ papel: string; login: boolean; ignoraRls: boolean }>(
      `select rolname as papel, rolcanlogin as login, rolbypassrls as "ignoraRls"
         from pg_roles where rolname in ('execucao_lista_unidades', 'execucao_manutencao', 'execucao_app')
        order by rolname`,
    );
    expect(r.rows).toEqual([
      { papel: 'execucao_app', login: true, ignoraRls: false },
      { papel: 'execucao_lista_unidades', login: false, ignoraRls: true },
      { papel: 'execucao_manutencao', login: true, ignoraRls: false },
    ]);
    const dono = await migrador.query<{ dono: string; definidor: boolean }>(
      `select pg_get_userbyid(p.proowner) as dono, p.prosecdef as definidor
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'manutencao' and p.proname = 'unidades_com_dados'`,
    );
    expect(dono.rows).toEqual([{ dono: 'execucao_lista_unidades', definidor: true }]);
  });
});
