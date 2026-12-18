/**
 * Manutenção da identidade (ADR 0029 e ADR 0032, atualização de 18/12/2026), testada direto no banco com os papéis
 * reais: o papel identidade_manutencao, sob o RLS, apaga o registro de acesso 6 meses depois do fim da sessão (Marco
 * Civil, art. 15). A lista de unidades vem da função manutencao.unidades_com_dados() (dono identidade_lista_unidades,
 * sem login e com BYPASSRLS).
 */
import { randomUUID } from 'node:crypto';
import { rodarManutencao } from '@central/nucleo/banco';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import * as esquema from '../src/banco/esquema.js';
import { TAREFAS_DA_MANUTENCAO } from '../src/manutencao/reter.js';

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

/**
 * Um pedido de eliminação e uma sessão copiada para cada fim informado (expressão SQL relativa a now()), como a
 * aplicação faz ao apagar a conta. A aplicação só insere no registro de acesso.
 */
async function copiarSessoes(unidade: string, fins: readonly string[]): Promise<void> {
  await naUnidade(app, unidade, async (c) => {
    const pedidoId = randomUUID();
    const contaId = randomUUID();
    await c.query(
      `insert into pedido_de_titular (id, unidade_id, protocolo, tipo, conta_id, situacao, prazo_em, registrado_por)
       values ($1, $2, $3, 'eliminacao', $4, 'em_andamento', current_date + 15, $5)`,
      [pedidoId, unidade, `teste-${randomUUID()}`, contaId, randomUUID()],
    );
    for (const fim of fins) {
      await c.query(
        `insert into registro_de_acesso (unidade_id, pedido_id, conta_id, endereco_ip, inicio, ultima_atividade, fim)
         values ($1, $2, $3, '192.0.2.10', ${fim} - interval '1 day', ${fim}, ${fim})`,
        [unidade, pedidoId, contaId],
      );
    }
  });
}

/** Os fins de sessão que ainda estão no registro de acesso da unidade, em dias antes de hoje (pelo dono da tabela). */
async function idadesQueFicaram(unidade: string): Promise<number[]> {
  const r = await naUnidade(migrador, unidade, (c) =>
    c.query<{ dias: number }>(
      `select (current_date - fim::date)::int as dias from registro_de_acesso where unidade_id = $1 order by fim`,
      [unidade],
    ),
  );
  return r.rows.map((linha) => linha.dias);
}

beforeAll(async () => {
  app = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  manutencao = new pg.Pool({ connectionString: inject('bancoUrlManutencao'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
});

afterAll(async () => {
  await Promise.all([app?.end(), manutencao?.end(), migrador?.end()]);
});

describe('rotina de manutenção da identidade (reter.js)', () => {
  it('apaga só o registro de acesso com mais de 6 meses depois do fim da sessão, unidade a unidade', async () => {
    await copiarSessoes(unidadeA, [
      `now() - interval '6 months' - interval '1 day'`,
      `now() - interval '6 months' + interval '1 day'`,
      `now() - interval '10 days'`,
    ]);
    await copiarSessoes(unidadeB, [`now() - interval '2 years'`, `now()`]);
    const opcoes = {
      url: inject('bancoUrlManutencao'),
      nomeDaAplicacao: 'identidade-manutencao-teste',
      esquema,
      tarefas: TAREFAS_DA_MANUTENCAO,
    };

    const resumo = await rodarManutencao(opcoes);
    expect(resumo.unidadesComFalha).toBe(0);
    expect(resumo.unidades).toBeGreaterThanOrEqual(2);
    expect(resumo.registrosPorTarefa).toEqual({ registro_de_acesso_vencido: 2 });

    const [ficaramNaA, ficaramNaB] = await Promise.all([idadesQueFicaram(unidadeA), idadesQueFicaram(unidadeB)]);
    expect(ficaramNaA).toHaveLength(2);
    expect(ficaramNaA.every((dias) => dias < 184)).toBe(true);
    expect(ficaramNaB).toEqual([0]);

    // De novo, nada mais vence.
    expect((await rodarManutencao(opcoes)).registrosPorTarefa).toEqual({ registro_de_acesso_vencido: 0 });
  });
});

describe('papel de manutenção (identidade_manutencao)', () => {
  it('sem unidade definida na transação, não vê nenhuma linha (o RLS vale para ele)', async () => {
    const r = await manutencao.query<{ n: number }>(`select count(*)::int as n from registro_de_acesso`);
    expect(r.rows[0]!.n).toBe(0);
  });

  it('lê só a unidade e o fim da sessão: nem o IP, nem as tabelas da conta, nem o pedido', async () => {
    const consultas = [
      'select endereco_ip from registro_de_acesso',
      'select conta_id from registro_de_acesso',
      'select id from pedido_de_titular',
      'select id from "user"',
      'select token from session',
      'select id from account',
    ];
    for (const consulta of consultas) {
      await expect(manutencao.query(consulta), consulta).rejects.toMatchObject({ code: '42501' });
    }
  });

  it('não altera o registro de acesso', async () => {
    await expect(
      naUnidade(manutencao, unidadeA, (c) => c.query(`update registro_de_acesso set fim = now()`)),
    ).rejects.toMatchObject({ code: '42501' });
  });
});

describe('manutencao.unidades_com_dados()', () => {
  it('devolve só IDs, das unidades com registro de acesso, sem repetir', async () => {
    const r = await manutencao.query('select * from manutencao.unidades_com_dados()');
    expect(r.fields).toHaveLength(1);
    const ids = r.rows.map((linha: Record<string, unknown>) => Object.values(linha)[0]);
    expect(ids).toEqual(expect.arrayContaining([unidadeA, unidadeB]));
    for (const id of ids) expect(id).toMatch(UUID);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('nenhum outro papel consegue executar a função', async () => {
    for (const pool of [app, migrador]) {
      await expect(pool.query('select * from manutencao.unidades_com_dados()')).rejects.toMatchObject({
        code: '42501',
      });
    }
  });

  it('o dono da função (identidade_lista_unidades) não tem login e é o único com BYPASSRLS', async () => {
    const r = await migrador.query<{ papel: string; login: boolean; ignoraRls: boolean }>(
      `select rolname as papel, rolcanlogin as login, rolbypassrls as "ignoraRls"
         from pg_roles where rolname in ('identidade_lista_unidades', 'identidade_manutencao', 'identidade_app')
        order by rolname`,
    );
    expect(r.rows).toEqual([
      { papel: 'identidade_app', login: true, ignoraRls: false },
      { papel: 'identidade_lista_unidades', login: false, ignoraRls: true },
      { papel: 'identidade_manutencao', login: true, ignoraRls: false },
    ]);
    const dono = await migrador.query<{ dono: string; definidor: boolean }>(
      `select pg_get_userbyid(p.proowner) as dono, p.prosecdef as definidor
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'manutencao' and p.proname = 'unidades_com_dados'`,
    );
    expect(dono.rows).toEqual([{ dono: 'identidade_lista_unidades', definidor: true }]);
  });
});
