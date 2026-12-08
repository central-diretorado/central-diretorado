/**
 * Garantias do BANCO do desenvolvimento, testadas direto com o papel da aplicação (desenvolvimento_app), sem a
 * API. Provam que, mesmo com um erro no código, o PostgreSQL não mistura unidades, não apaga cursos, registros
 * nem histórico e não aceita um registro incoerente.
 */
import { randomUUID } from 'node:crypto';
import { verificarSegurancaDoBanco } from '@central/nucleo/banco';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

let app: pg.Pool;
let migrador: pg.Pool;
const unidadeA = randomUUID();
const unidadeB = randomUUID();
let cursoDeA = '';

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

async function novoCurso(unidade: string, titulo = `Curso ${randomUUID().slice(0, 8)}`): Promise<string> {
  return naUnidade(unidade, async (c) => {
    const r = await c.query<{ id: string }>(
      `insert into curso (unidade_id, titulo, categoria) values ($1, $2, 'digital') returning id`,
      [unidade, titulo],
    );
    return r.rows[0]!.id;
  });
}

async function novoRegistro(unidade: string, curso: string): Promise<string> {
  return naUnidade(unidade, async (c) => {
    const r = await c.query<{ id: string }>(
      `insert into registro_de_curso (unidade_id, curso_id, consultora_id, status) values ($1, $2, $3, 'sem_registro')
       returning id`,
      [unidade, curso, randomUUID()],
    );
    return r.rows[0]!.id;
  });
}

beforeAll(async () => {
  app = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  cursoDeA = await novoCurso(unidadeA, 'Curso da A');
});

afterAll(async () => {
  await app?.end();
  await migrador?.end();
});

describe('Row-Level Security', () => {
  it('sem unidade definida na transação, nenhuma linha aparece (falha fechada)', async () => {
    const r = await naUnidade(null, (c) => c.query('select count(*)::int as n from curso'));
    expect(r.rows[0].n).toBe(0);
  });

  it('cada unidade só enxerga os próprios cursos e registros', async () => {
    const registro = await novoRegistro(unidadeA, cursoDeA);
    expect((await naUnidade(unidadeA, (c) => c.query('select id from curso where id = $1', [cursoDeA]))).rowCount).toBe(
      1,
    );
    expect((await naUnidade(unidadeB, (c) => c.query('select id from curso where id = $1', [cursoDeA]))).rowCount).toBe(
      0,
    );
    expect(
      (await naUnidade(unidadeB, (c) => c.query('select id from registro_de_curso where id = $1', [registro])))
        .rowCount,
    ).toBe(0);
  });

  it('não grava curso de outra unidade nem move um curso para outra unidade', async () => {
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(`insert into curso (unidade_id, titulo, categoria) values ($1, 'Intruso', 'digital')`, [unidadeB]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(unidadeA, (c) => c.query('update curso set unidade_id = $1 where id = $2', [unidadeB, cursoDeA])),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('registro de uma unidade não aponta para curso de outra (FK composta)', async () => {
    const cursoDeB = await novoCurso(unidadeB);
    await expect(novoRegistro(unidadeA, cursoDeB)).rejects.toMatchObject({ code: '23503' });
  });
});

describe('menor privilégio do papel da aplicação', () => {
  it('não apaga cursos nem registros (o curso é arquivado; o registro volta a "sem registro")', async () => {
    const registro = await novoRegistro(unidadeA, cursoDeA);
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from registro_de_curso where id = $1', [registro])),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from curso where id = $1', [cursoDeA])),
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
    await expect(app.query('alter table curso disable row level security')).rejects.toMatchObject({ code: '42501' });
    await expect(app.query('drop table registro_de_curso')).rejects.toMatchObject({ code: '42501' });
  });

  it('cada alteração do registro gera histórico com usuário e nome, na mesma transação', async () => {
    const registro = await novoRegistro(unidadeA, cursoDeA);
    const r = await naUnidade(unidadeA, async (c) => {
      await c.query(`select set_config('app.usuario_id', $1, true), set_config('app.usuario_nome', 'Fulana', true)`, [
        randomUUID(),
      ]);
      await c.query(`update registro_de_curso set status = 'nao_realizado' where id = $1`, [registro]);
      // Gravar o mesmo valor não gera ruído no histórico.
      await c.query(`update registro_de_curso set status = 'nao_realizado' where id = $1`, [registro]);
      return c.query(
        `select operacao, usuario_nome, dados_anteriores->>'status' as antes, dados_novos->>'status' as depois
           from registro_auditoria where registro_id = $1 order by ocorrido_em, id`,
        [registro],
      );
    });
    expect(r.rows).toEqual([
      { operacao: 'INSERT', usuario_nome: null, antes: null, depois: 'sem_registro' },
      { operacao: 'UPDATE', usuario_nome: 'Fulana', antes: 'sem_registro', depois: 'nao_realizado' },
    ]);
  });
});

describe('coerência garantida pelo banco', () => {
  /** Cada comando deixaria o dado incoerente: o CHECK do banco recusa (23514), mesmo vindo do serviço. */
  const atualizar = (tabela: 'curso' | 'registro_de_curso', id: string, sql: string) =>
    naUnidade(unidadeA, (c) => c.query(`update ${tabela} set ${sql} where id = $1`, [id]));

  it('"concluído" se e somente se houver dia de conclusão; status conhecido; observação até 1000', async () => {
    const registro = await novoRegistro(unidadeA, cursoDeA);
    const incoerentes = [
      `status = 'concluido'`,
      `concluido_em = current_date`,
      `status = 'nao_realizado', concluido_em = current_date`,
      `status = 'em_andamento'`,
      `observacoes = repeat('x', 1001)`,
    ];
    for (const incoerente of incoerentes) {
      await expect(atualizar('registro_de_curso', registro, incoerente), incoerente).rejects.toMatchObject({
        code: '23514',
      });
    }
    const coerente = await atualizar(
      'registro_de_curso',
      registro,
      `status = 'concluido', concluido_em = current_date`,
    );
    expect(coerente.rowCount).toBe(1);
  });

  it('um registro por curso e consultora', async () => {
    const consultora = randomUUID();
    const inserir = () =>
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into registro_de_curso (unidade_id, curso_id, consultora_id, status) values ($1, $2, $3, 'sem_registro')`,
          [unidadeA, cursoDeA, consultora],
        ),
      );
    await inserir();
    await expect(inserir()).rejects.toMatchObject({ code: '23505', constraint: 'registro_de_curso_un' });
  });

  it('título único na unidade sem diferença de maiúsculas; categoria e tamanho do título válidos', async () => {
    await novoCurso(unidadeA, 'Curso Repetido');
    await expect(novoCurso(unidadeA, 'curso repetido')).rejects.toMatchObject({
      code: '23505',
      constraint: 'curso_titulo_un',
    });
    // Outra unidade pode ter o mesmo título.
    await expect(novoCurso(unidadeB, 'Curso Repetido')).resolves.toBeTruthy();
    const curso = await novoCurso(unidadeA);
    for (const incoerente of [`categoria = 'outra'`, `titulo = 'x'`]) {
      await expect(atualizar('curso', curso, incoerente), incoerente).rejects.toMatchObject({ code: '23514' });
    }
  });
});

describe('metas e marcos (tela 11)', () => {
  /** Mês de teste distinto a cada chamada (meses de 2001 a 2099): os testes não esbarram no índice único. */
  let ultimoAno = 2000;
  const novoMes = () => `${++ultimoAno}-06-01`;

  async function novoMesDeMetas(unidade: string, colunas = 'meta_pontos', valores = '100'): Promise<string> {
    return naUnidade(unidade, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into mes_de_metas (unidade_id, mes, ${colunas}) values ($1, $2, ${valores}) returning id`,
        [unidade, novoMes()],
      );
      return r.rows[0]!.id;
    });
  }

  async function novoMarco(unidade: string, nome = `Marco ${randomUUID().slice(0, 8)}`): Promise<string> {
    return naUnidade(unidade, async (c) => {
      const r = await c.query<{ id: string }>(`insert into marco (unidade_id, nome) values ($1, $2) returning id`, [
        unidade,
        nome,
      ]);
      return r.rows[0]!.id;
    });
  }

  it('cada unidade só enxerga os próprios meses e marcos', async () => {
    const mes = await novoMesDeMetas(unidadeA);
    const marco = await novoMarco(unidadeA);
    for (const [tabela, id] of [
      ['mes_de_metas', mes],
      ['marco', marco],
    ] as const) {
      expect((await naUnidade(unidadeA, (c) => c.query(`select id from ${tabela} where id = $1`, [id]))).rowCount).toBe(
        1,
      );
      expect((await naUnidade(unidadeB, (c) => c.query(`select id from ${tabela} where id = $1`, [id]))).rowCount).toBe(
        0,
      );
    }
    await expect(
      naUnidade(unidadeA, (c) => c.query(`insert into marco (unidade_id, nome) values ($1, 'Intruso')`, [unidadeB])),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('não apaga meses nem marcos (o mês é reaberto; o marco, arquivado)', async () => {
    const mes = await novoMesDeMetas(unidadeA);
    const marco = await novoMarco(unidadeA);
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from mes_de_metas where id = $1', [mes])),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(naUnidade(unidadeA, (c) => c.query('delete from marco where id = $1', [marco]))).rejects.toMatchObject(
      { code: '42501' },
    );
  });

  it('fechado se e somente se inícios, ativas e A3 estiverem gravados; números entre 0 e o teto; dia 1', async () => {
    const mes = await novoMesDeMetas(unidadeA);
    const incoerentes = [
      `fechado_em = now()`,
      `inicios = 3`,
      `fechado_em = now(), inicios = 3, ativas = 20`,
      `meta_pontos = -1`,
      `pontos = 10000001`,
      `mes = '2050-06-15'`,
      `observacoes = repeat('x', 1001)`,
    ];
    for (const incoerente of incoerentes) {
      await expect(
        naUnidade(unidadeA, (c) => c.query(`update mes_de_metas set ${incoerente} where id = $1`, [mes])),
        incoerente,
      ).rejects.toMatchObject({ code: '23514' });
    }
    const fechado = await naUnidade(unidadeA, (c) =>
      c.query(`update mes_de_metas set fechado_em = now(), inicios = 3, ativas = 20, a3 = 4 where id = $1`, [mes]),
    );
    expect(fechado.rowCount).toBe(1);
  });

  it('um registro por mês na unidade; um nome de marco por unidade, sem diferença de maiúsculas', async () => {
    const inserirMes = () =>
      naUnidade(unidadeA, (c) =>
        c.query(`insert into mes_de_metas (unidade_id, mes) values ($1, '2100-01-01')`, [unidadeA]),
      );
    await inserirMes();
    await expect(inserirMes()).rejects.toMatchObject({ code: '23505', constraint: 'mes_de_metas_un' });
    await novoMarco(unidadeA, 'Carro Rosa');
    await expect(novoMarco(unidadeA, 'carro rosa')).rejects.toMatchObject({
      code: '23505',
      constraint: 'marco_nome_un',
    });
    await expect(novoMarco(unidadeB, 'Carro Rosa')).resolves.toBeTruthy();
  });

  it('cada alteração do mês gera histórico, na mesma transação', async () => {
    const mes = await novoMesDeMetas(unidadeA);
    const r = await naUnidade(unidadeA, async (c) => {
      await c.query(`update mes_de_metas set meta_pontos = 200 where id = $1`, [mes]);
      return c.query(
        `select operacao, dados_anteriores->>'meta_pontos' as antes, dados_novos->>'meta_pontos' as depois
           from registro_auditoria where registro_id = $1 order by ocorrido_em, id`,
        [mes],
      );
    });
    expect(r.rows).toEqual([
      { operacao: 'INSERT', antes: null, depois: '100' },
      { operacao: 'UPDATE', antes: '100', depois: '200' },
    ]);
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
