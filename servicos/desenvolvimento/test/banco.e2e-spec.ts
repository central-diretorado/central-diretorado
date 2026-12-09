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

describe('trilhas e planos individuais (tela 10)', () => {
  const etapa = (tema: string) =>
    JSON.stringify([{ id: randomUUID(), tema, conteudo: null, tarefa: null, link: null }]);

  async function novaTrilha(unidade: string, nome = `Trilha ${randomUUID().slice(0, 8)}`): Promise<string> {
    return naUnidade(unidade, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into trilha (unidade_id, nome, etapas) values ($1, $2, $3) returning id`,
        [unidade, nome, etapa('Dia 1')],
      );
      return r.rows[0]!.id;
    });
  }

  async function novoPlano(unidade: string, trilha: string, consultora = randomUUID()): Promise<string> {
    return naUnidade(unidade, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into plano_individual (unidade_id, consultora_id, trilha_id, inicio, etapas)
         values ($1, $2, $3, '2026-12-01', '[]') returning id`,
        [unidade, consultora, trilha],
      );
      return r.rows[0]!.id;
    });
  }

  it('cada unidade só enxerga as próprias trilhas e planos; plano não aponta para trilha de outra unidade', async () => {
    const trilha = await novaTrilha(unidadeA);
    const plano = await novoPlano(unidadeA, trilha);
    for (const [tabela, id] of [
      ['trilha', trilha],
      ['plano_individual', plano],
    ] as const) {
      expect((await naUnidade(unidadeA, (c) => c.query(`select id from ${tabela} where id = $1`, [id]))).rowCount).toBe(
        1,
      );
      expect((await naUnidade(unidadeB, (c) => c.query(`select id from ${tabela} where id = $1`, [id]))).rowCount).toBe(
        0,
      );
    }
    await expect(
      naUnidade(unidadeA, (c) => c.query(`insert into trilha (unidade_id, nome) values ($1, 'Intrusa')`, [unidadeB])),
    ).rejects.toMatchObject({ code: '42501' });
    // A FK composta (unidade, trilha) recusa o plano da unidade B com a trilha da A.
    await expect(novoPlano(unidadeB, trilha)).rejects.toMatchObject({
      code: '23503',
      constraint: 'plano_individual_trilha_fk',
    });
  });

  it('não apaga trilhas nem planos (os dois são arquivados)', async () => {
    const trilha = await novaTrilha(unidadeA);
    const plano = await novoPlano(unidadeA, trilha);
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from plano_individual where id = $1', [plano])),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from trilha where id = $1', [trilha])),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('etapas são uma lista de tamanho limitado; prazo não antes do início; textos com tamanho máximo', async () => {
    const trilha = await novaTrilha(unidadeA);
    const plano = await novoPlano(unidadeA, trilha);
    const muitas = JSON.stringify(Array.from({ length: 61 }, (_, i) => ({ id: randomUUID(), tema: `Dia ${i}` })));
    for (const [tabela, id, incoerente] of [
      ['trilha', trilha, `etapas = '{"tema": "Dia 1"}'`],
      ['trilha', trilha, `etapas = '${muitas}'`],
      ['trilha', trilha, `nome = 'x'`],
      ['trilha', trilha, `descricao = repeat('x', 1001)`],
      ['plano_individual', plano, `etapas = '"texto"'`],
      ['plano_individual', plano, `prazo = '2026-11-30'`],
      ['plano_individual', plano, `objetivo = repeat('x', 201)`],
    ] as const) {
      await expect(
        naUnidade(unidadeA, (c) => c.query(`update ${tabela} set ${incoerente} where id = $1`, [id])),
        incoerente.slice(0, 60),
      ).rejects.toMatchObject({ code: '23514' });
    }
  });

  it('nome de trilha único na unidade; um plano em andamento por consultora', async () => {
    await novaTrilha(unidadeA, 'Início Rápido');
    await expect(novaTrilha(unidadeA, 'início rápido')).rejects.toMatchObject({
      code: '23505',
      constraint: 'trilha_nome_un',
    });
    await expect(novaTrilha(unidadeB, 'Início Rápido')).resolves.toBeTruthy();

    const trilha = await novaTrilha(unidadeA);
    const consultora = randomUUID();
    const plano = await novoPlano(unidadeA, trilha, consultora);
    await expect(novoPlano(unidadeA, trilha, consultora)).rejects.toMatchObject({
      code: '23505',
      constraint: 'plano_individual_em_andamento_un',
    });
    await naUnidade(unidadeA, (c) =>
      c.query(`update plano_individual set arquivado_em = now() where id = $1`, [plano]),
    );
    await expect(novoPlano(unidadeA, trilha, consultora)).resolves.toBeTruthy();
  });

  it('cada alteração da trilha gera histórico com as etapas, na mesma transação', async () => {
    const trilha = await novaTrilha(unidadeA);
    const r = await naUnidade(unidadeA, async (c) => {
      await c.query(`update trilha set etapas = $2 where id = $1`, [trilha, etapa('Dia 1 revisto')]);
      return c.query(
        `select operacao, dados_anteriores->'etapas'->0->>'tema' as antes, dados_novos->'etapas'->0->>'tema' as depois
           from registro_auditoria where registro_id = $1 order by ocorrido_em, id`,
        [trilha],
      );
    });
    expect(r.rows).toEqual([
      { operacao: 'INSERT', antes: null, depois: 'Dia 1' },
      { operacao: 'UPDATE', antes: 'Dia 1', depois: 'Dia 1 revisto' },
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
