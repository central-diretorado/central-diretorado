/**
 * Base da manutenção (ADR 0029 e ADR 0032, atualização de 15/12/2026), testada direto no banco com os papéis reais.
 * A lista de unidades vem da função manutencao.unidades_com_dados() (dono equipe_lista_unidades, sem login e com
 * BYPASSRLS); o papel de manutenção continua sob o RLS e roda unidade a unidade.
 */
import { randomUUID } from 'node:crypto';
import {
  ConfiguracaoDoBancoInsegura,
  rodarManutencao,
  type TarefaDeManutencao,
  verificarSegurancaDoBanco,
} from '@central/nucleo/banco';
import { Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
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

function opcoesDaRotina(tarefas: readonly TarefaDeManutencao[]) {
  return { url: inject('bancoUrlManutencao'), nomeDaAplicacao: 'equipe-manutencao-teste', esquema, tarefas };
}

beforeAll(async () => {
  app = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  manutencao = new pg.Pool({ connectionString: inject('bancoUrlManutencao'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  // Uma consultora na unidade A e um potencial na B: a lista junta as tabelas que a retenção percorre.
  await naUnidade(app, unidadeA, (c) =>
    c.query(`insert into consultora (unidade_id, nome) values ($1, 'Consultora da A')`, [unidadeA]),
  );
  await naUnidade(app, unidadeB, (c) =>
    c.query(`insert into potencial (unidade_id, nome) values ($1, 'Potencial da B')`, [unidadeB]),
  );
});

afterAll(async () => {
  await app?.end();
  await manutencao?.end();
  await migrador?.end();
});

describe('papel de manutenção (equipe_manutencao)', () => {
  it('sem unidade definida na transação, não vê nenhuma linha (o RLS vale para ele)', async () => {
    for (const tabela of ['consultora', 'potencial', 'acompanhamento_reativacao']) {
      const r = await manutencao.query<{ n: number }>(`select count(*)::int as n from ${tabela}`);
      expect(r.rows[0]!.n, tabela).toBe(0);
    }
  });

  it('com a unidade definida, vê só as linhas dela', async () => {
    const r = await naUnidade(manutencao, unidadeA, (c) =>
      c.query<{ daUnidade: number; deOutras: number }>(
        `select count(*) filter (where unidade_id = $1)::int as "daUnidade",
                count(*) filter (where unidade_id <> $1)::int as "deOutras"
           from consultora`,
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

  it('o dono da função (equipe_lista_unidades) não tem login e é o único com BYPASSRLS', async () => {
    const r = await migrador.query<{ papel: string; login: boolean; ignoraRls: boolean }>(
      `select rolname as papel, rolcanlogin as login, rolbypassrls as "ignoraRls"
         from pg_roles where rolname in ('equipe_lista_unidades', 'equipe_manutencao', 'equipe_app')
        order by rolname`,
    );
    expect(r.rows).toEqual([
      { papel: 'equipe_app', login: true, ignoraRls: false },
      { papel: 'equipe_lista_unidades', login: false, ignoraRls: true },
      { papel: 'equipe_manutencao', login: true, ignoraRls: false },
    ]);
    const dono = await migrador.query<{ dono: string; definidor: boolean }>(
      `select pg_get_userbyid(p.proowner) as dono, p.prosecdef as definidor
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'manutencao' and p.proname = 'unidades_com_dados'`,
    );
    expect(dono.rows).toEqual([{ dono: 'equipe_lista_unidades', definidor: true }]);
  });
});

describe('rotina de manutenção (rodarManutencao)', () => {
  it('roda as tarefas unidade a unidade, cada uma só com as linhas da própria unidade', async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const vistas = new Map<string, { daUnidade: number; deOutras: number }>();
    const contar: TarefaDeManutencao = {
      nome: 'contar consultoras',
      async executar(tx, unidadeId) {
        const r = await tx.execute<{ daUnidade: number; deOutras: number }>(
          sql`select count(*) filter (where unidade_id = ${unidadeId})::int as "daUnidade",
                     count(*) filter (where unidade_id <> ${unidadeId})::int as "deOutras"
                from consultora`,
        );
        vistas.set(unidadeId, r.rows[0]!);
        return r.rows[0]!.daUnidade;
      },
    };

    const resumo = await rodarManutencao(opcoesDaRotina([contar]));

    expect(resumo.unidadesComFalha).toBe(0);
    expect(resumo.unidades).toBe(vistas.size);
    expect(vistas.get(unidadeA)).toEqual({ daUnidade: 1, deOutras: 0 });
    expect(vistas.get(unidadeB)).toEqual({ daUnidade: 0, deOutras: 0 });
    for (const vista of vistas.values()) expect(vista.deOutras).toBe(0);
    vi.restoreAllMocks();
  });

  it('a falha numa unidade vai para o log e não impede as outras', async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const erro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const processadas: string[] = [];
    const falharNaA: TarefaDeManutencao = {
      nome: 'falhar na unidade A',
      async executar(_tx, unidadeId) {
        if (unidadeId === unidadeA) throw new Error('falha de teste');
        processadas.push(unidadeId);
        return 0;
      },
    };

    const resumo = await rodarManutencao(opcoesDaRotina([falharNaA]));

    expect(resumo.unidadesComFalha).toBe(1);
    expect(processadas).toContain(unidadeB);
    expect(erro).toHaveBeenCalledWith(
      'Falha na manutenção de uma unidade',
      expect.objectContaining({ unidadeId: unidadeA }),
    );
    vi.restoreAllMocks();
  });

  it('a rotina de hoje, ainda sem tarefas, confere o banco e termina sem falha', async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const resumo = await rodarManutencao(opcoesDaRotina(TAREFAS_DA_MANUTENCAO));
    expect(resumo.unidadesComFalha).toBe(0);
    expect(resumo.unidades).toBeGreaterThanOrEqual(2);
    vi.restoreAllMocks();
  });
});

describe('verificação de partida (histórico somente acréscimo)', () => {
  /** Concede uma permissão ao papel de manutenção só durante o teste (o migrador é o dono do histórico). */
  async function comPermissao(concessao: string, teste: () => Promise<void>): Promise<void> {
    await migrador.query(`grant ${concessao} on registro_auditoria to equipe_manutencao`);
    try {
      await teste();
    } finally {
      await migrador.query(`revoke ${concessao} on registro_auditoria from equipe_manutencao`);
    }
  }

  it('aceita o papel da aplicação e o de manutenção como a migração os deixa', async () => {
    await expect(verificarSegurancaDoBanco(app)).resolves.toBeUndefined();
    await expect(verificarSegurancaDoBanco(manutencao, 'manutencao')).resolves.toBeUndefined();
  });

  it('a manutenção pode limpar o conteúdo copiado; a aplicação, não', async () => {
    await comPermissao('update (dados_anteriores, dados_novos)', async () => {
      await expect(verificarSegurancaDoBanco(manutencao, 'manutencao')).resolves.toBeUndefined();
      await expect(verificarSegurancaDoBanco(manutencao, 'aplicacao')).rejects.toThrow(ConfiguracaoDoBancoInsegura);
    });
  });

  it('recusa quem pode alterar outra coluna do histórico ou apagar linhas', async () => {
    await comPermissao('update (usuario_nome)', async () => {
      await expect(verificarSegurancaDoBanco(manutencao, 'manutencao')).rejects.toThrow(/usuario_nome/);
    });
    await comPermissao('delete', async () => {
      await expect(verificarSegurancaDoBanco(manutencao, 'manutencao')).rejects.toThrow(/apagar linhas/);
    });
  });
});
