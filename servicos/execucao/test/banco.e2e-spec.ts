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

describe('clientes (tabelas cliente, consentimento_de_ofertas e configuracao_de_clientes)', () => {
  async function novaCliente(unidade: string): Promise<string> {
    return naUnidade(unidade, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into cliente (unidade_id, nome, maioridade_confirmada_em, maioridade_confirmada_por)
         values ($1, 'Cliente de teste', now(), gen_random_uuid()) returning id`,
        [unidade],
      );
      return r.rows[0]!.id;
    });
  }
  const registrar = (unidade: string, cliente: string, valores: string) =>
    naUnidade(unidade, (c) =>
      c.query(
        `insert into consentimento_de_ofertas
           (unidade_id, cliente_id, consente, data, canal, texto, registrado_por, registrado_por_nome)
         values ($1, $2, ${valores}, gen_random_uuid(), 'Diretora Teste')`,
        [unidade, cliente],
      ),
    );
  const CONCESSAO = `true, '2026-12-09', 'whatsapp', 'Aceito receber ofertas.'`;

  it('isola por unidade, não apaga a ficha e registra o histórico na mesma transação', async () => {
    const cliente = await novaCliente(unidadeA);
    expect(
      (await naUnidade(unidadeB, (c) => c.query('select id from cliente where id = $1', [cliente]))).rowCount,
    ).toBe(0);
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into cliente (unidade_id, nome, maioridade_confirmada_em, maioridade_confirmada_por)
           values ($1, 'Intrusa', now(), gen_random_uuid())`,
          [unidadeB],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(unidadeA, (c) => c.query('delete from cliente where id = $1', [cliente])),
    ).rejects.toMatchObject({ code: '42501' });
    const historico = await naUnidade(unidadeA, (c) =>
      c.query(`select operacao from registro_auditoria where tabela = 'cliente' and registro_id = $1`, [cliente]),
    );
    expect(historico.rows).toEqual([{ operacao: 'INSERT' }]);
  });

  it('a confirmação de 18 anos ou mais é obrigatória; o CHECK recusa opção fora das listas', async () => {
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(`insert into cliente (unidade_id, nome, maioridade_confirmada_em) values ($1, 'Sem autor', now())`, [
          unidadeA,
        ]),
      ),
    ).rejects.toMatchObject({ code: '23502' });
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(`insert into cliente (unidade_id, nome, maioridade_confirmada_por) values ($1, 'Sem data', $2)`, [
          unidadeA,
          randomUUID(),
        ]),
      ),
    ).rejects.toMatchObject({ code: '23502' });
    const cliente = await novaCliente(unidadeA);
    const atualizar = (sql: string) =>
      naUnidade(unidadeA, (c) => c.query(`update cliente set ${sql} where id = $1`, [cliente]));
    const incoerentes = [
      `nome = 'x'`,
      `telefone = '1234'`,
      `tipo_de_pele = 'sensivel'`,
      `necessidades = array['acne']`,
      `interesses = array['remedios']`,
      `canal_preferido = 'carta'`,
      `necessidades = array['hidratacao','hidratacao','hidratacao','hidratacao','hidratacao','hidratacao','hidratacao','hidratacao','hidratacao']`,
    ];
    for (const incoerente of incoerentes) {
      await expect(atualizar(incoerente), incoerente).rejects.toMatchObject({ code: '23514' });
    }
    const coerente = await atualizar(
      `tipo_de_pele = 'mista', necessidades = array['manchas','area_dos_olhos'], interesses = array['maquiagem'],
       canal_preferido = 'whatsapp', telefone = '11988887777'`,
    );
    expect(coerente.rowCount).toBe(1);
  });

  it('o consentimento é só de acréscimo, da mesma unidade da cliente, com texto só na concessão', async () => {
    const cliente = await novaCliente(unidadeA);
    await registrar(unidadeA, cliente, CONCESSAO);
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(`update consentimento_de_ofertas set consente = false where cliente_id = $1`, [cliente]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(unidadeA, (c) => c.query(`delete from consentimento_de_ofertas where cliente_id = $1`, [cliente])),
    ).rejects.toMatchObject({ code: '42501' });
    // Cliente de outra unidade: a FK composta recusa, mesmo com a unidade certa na transação.
    const deB = await novaCliente(unidadeB);
    await expect(registrar(unidadeA, deB, CONCESSAO)).rejects.toMatchObject({ code: '23503' });
    const incoerentes = [
      `true, '2026-12-09', 'whatsapp', null`,
      `false, '2026-12-09', 'whatsapp', 'Revogação não tem texto'`,
      `true, '2026-12-09', 'carta', 'Aceito receber ofertas.'`,
      `true, '0202-12-09', 'whatsapp', 'Aceito receber ofertas.'`,
    ];
    for (const incoerente of incoerentes) {
      await expect(registrar(unidadeA, cliente, incoerente), incoerente).rejects.toMatchObject({ code: '23514' });
    }
    await registrar(unidadeA, cliente, `false, '2026-12-10', 'ligacao', null`);
    const registros = await naUnidade(unidadeA, (c) =>
      c.query(`select consente from consentimento_de_ofertas where cliente_id = $1 order by registrado_em, id`, [
        cliente,
      ]),
    );
    expect(registros.rows).toEqual([{ consente: true }, { consente: false }]);
    expect(
      (
        await naUnidade(unidadeB, (c) =>
          c.query('select id from consentimento_de_ofertas where cliente_id = $1', [cliente]),
        )
      ).rowCount,
    ).toBe(0);
  });

  it('configuração: uma por unidade, sem DELETE e com histórico', async () => {
    const unidade = randomUUID();
    const inserir = () =>
      naUnidade(unidade, (c) =>
        c.query(
          `insert into configuracao_de_clientes (unidade_id, nome_da_consultora) values ($1, 'Consultora Teste') returning id`,
          [unidade],
        ),
      );
    const { rows } = await inserir();
    await expect(inserir()).rejects.toMatchObject({ code: '23505' });
    await expect(
      naUnidade(unidade, (c) => c.query(`update configuracao_de_clientes set nome_da_consultora = 'x'`)),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      naUnidade(unidade, (c) => c.query(`delete from configuracao_de_clientes where unidade_id = $1`, [unidade])),
    ).rejects.toMatchObject({ code: '42501' });
    const historico = await naUnidade(unidade, (c) =>
      c.query(
        `select operacao from registro_auditoria where tabela = 'configuracao_de_clientes' and registro_id = $1`,
        [rows[0]!.id],
      ),
    );
    expect(historico.rows).toEqual([{ operacao: 'INSERT' }]);
  });
});

describe('vendas (tabelas produto, venda, item_da_venda e movimento_da_venda)', () => {
  /** Cliente, produto e venda com um item, numa unidade. */
  async function novaVenda(unidade: string): Promise<{ cliente: string; produto: string; venda: string }> {
    return naUnidade(unidade, async (c) => {
      const cliente = (
        await c.query<{ id: string }>(
          `insert into cliente (unidade_id, nome, maioridade_confirmada_em, maioridade_confirmada_por)
           values ($1, 'Cliente de teste', now(), gen_random_uuid()) returning id`,
          [unidade],
        )
      ).rows[0]!.id;
      const produto = (
        await c.query<{ id: string }>(
          `insert into produto (unidade_id, nome, preco_em_centavos) values ($1, $2, 4990) returning id`,
          [unidade, `Produto ${randomUUID()}`],
        )
      ).rows[0]!.id;
      const venda = (
        await c.query<{ id: string }>(
          `insert into venda (unidade_id, cliente_id, data, criado_por, criado_por_nome)
           values ($1, $2, '2026-12-10', gen_random_uuid(), 'Diretora Teste') returning id`,
          [unidade, cliente],
        )
      ).rows[0]!.id;
      await c.query(
        `insert into item_da_venda (unidade_id, venda_id, produto_id, posicao, nome_do_produto, quantidade, preco_unitario_em_centavos)
         values ($1, $2, $3, 0, 'Produto', 2, 4990)`,
        [unidade, venda, produto],
      );
      return { cliente, produto, venda };
    });
  }
  const movimento = (unidade: string, venda: string, valores: string) =>
    naUnidade(unidade, (c) =>
      c.query(
        `insert into movimento_da_venda (unidade_id, venda_id, tipo, data, valor_em_centavos, registrado_por, registrado_por_nome)
         values ($1, $2, ${valores}, gen_random_uuid(), 'Diretora Teste') returning id`,
        [unidade, venda],
      ),
    );

  it('isola por unidade, recusa referência a outra unidade, não apaga nada e registra o histórico', async () => {
    const { cliente, produto, venda } = await novaVenda(unidadeA);
    expect((await naUnidade(unidadeB, (c) => c.query('select id from venda where id = $1', [venda]))).rowCount).toBe(0);
    for (const tabela of ['produto', 'venda', 'item_da_venda', 'movimento_da_venda']) {
      await expect(
        naUnidade(unidadeA, (c) => c.query(`delete from ${tabela} where unidade_id = $1`, [unidadeA])),
        tabela,
      ).rejects.toMatchObject({ code: '42501' });
    }
    // Cliente e produto de outra unidade: a FK composta recusa, mesmo com a unidade certa na transação.
    const deB = await novaVenda(unidadeB);
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into venda (unidade_id, cliente_id, data, criado_por, criado_por_nome)
           values ($1, $2, '2026-12-10', gen_random_uuid(), 'Diretora Teste')`,
          [unidadeA, deB.cliente],
        ),
      ),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into item_da_venda (unidade_id, venda_id, produto_id, posicao, nome_do_produto, quantidade, preco_unitario_em_centavos)
           values ($1, $2, $3, 1, 'Produto', 1, 100)`,
          [unidadeA, venda, deB.produto],
        ),
      ),
    ).rejects.toMatchObject({ code: '23503' });
    const historico = await naUnidade(unidadeA, (c) =>
      c.query(`select tabela from registro_auditoria where registro_id = any($1::uuid[]) order by tabela`, [
        [produto, venda, cliente],
      ]),
    );
    expect(historico.rows).toEqual([{ tabela: 'cliente' }, { tabela: 'produto' }, { tabela: 'venda' }]);
  });

  it('a venda e os itens não são editados: só as colunas do cancelamento mudam, e com coerência', async () => {
    const { cliente, venda } = await novaVenda(unidadeA);
    const atualizar = (tabela: string, sql: string) =>
      naUnidade(unidadeA, (c) =>
        c.query(`update ${tabela} set ${sql} where ${tabela === 'venda' ? 'id' : 'venda_id'} = $1`, [venda]),
      );
    for (const proibido of [`data = '2026-12-01'`, 'cliente_id = gen_random_uuid()', 'substitui_venda_id = null']) {
      await expect(atualizar('venda', proibido), proibido).rejects.toMatchObject({ code: '42501' });
    }
    await expect(atualizar('item_da_venda', 'quantidade = 3')).rejects.toMatchObject({ code: '42501' });
    const incoerentes = [
      `motivo_do_cancelamento = 'devolucao'`,
      `cancelada_em = now(), motivo_do_cancelamento = 'outro', cancelada_por = gen_random_uuid(), cancelada_por_nome = 'D'`,
      `cancelada_em = now(), motivo_do_cancelamento = 'devolucao'`,
    ];
    for (const incoerente of incoerentes) {
      await expect(atualizar('venda', incoerente), incoerente).rejects.toMatchObject({ code: '23514' });
    }
    const cancelada = await atualizar(
      'venda',
      `cancelada_em = now(), motivo_do_cancelamento = 'devolucao', cancelada_por = gen_random_uuid(), cancelada_por_nome = 'Diretora Teste'`,
    );
    expect(cancelada.rowCount).toBe(1);
    // A ligação com a substituída nasce no registro: uma venda não substitui a si mesma (CHECK), e cada cancelada é
    // substituída uma vez só (UNIQUE). Depois, ela não muda (sem UPDATE na coluna, acima).
    const substituta = (id: string, substitui: string) =>
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into venda (id, unidade_id, cliente_id, data, criado_por, criado_por_nome, substitui_venda_id)
           values ($1, $2, $3, '2026-12-10', gen_random_uuid(), 'Diretora Teste', $4)`,
          [id, unidadeA, cliente, substitui],
        ),
      );
    const propria = randomUUID();
    await expect(substituta(propria, propria)).rejects.toMatchObject({ code: '23514' });
    await expect(substituta(randomUUID(), venda)).resolves.toMatchObject({ rowCount: 1 });
    await expect(substituta(randomUUID(), venda)).rejects.toMatchObject({ code: '23505' });
  });

  it('movimentos: valor positivo, tipo da lista, só o recebimento é removido e nada mais muda', async () => {
    const { venda } = await novaVenda(unidadeA);
    const incoerentes = [
      `'recebimento', '2026-12-10', 0`,
      `'troca', '2026-12-10', 100`,
      `'recebimento', '0202-12-10', 100`,
    ];
    for (const incoerente of incoerentes) {
      await expect(movimento(unidadeA, venda, incoerente), incoerente).rejects.toMatchObject({ code: '23514' });
    }
    const recebimento = (await movimento(unidadeA, venda, `'recebimento', '2026-12-10', 100`)).rows[0]!.id;
    const estorno = (await movimento(unidadeA, venda, `'estorno', '2026-12-10', 100`)).rows[0]!.id;
    const remover = (id: string) =>
      naUnidade(unidadeA, (c) =>
        c.query(
          `update movimento_da_venda set removido_em = now(), removido_por = gen_random_uuid(), removido_por_nome = 'D' where id = $1`,
          [id],
        ),
      );
    expect((await remover(recebimento)).rowCount).toBe(1);
    await expect(remover(estorno)).rejects.toMatchObject({ code: '23514' });
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(`update movimento_da_venda set valor_em_centavos = 1 where id = $1`, [recebimento]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('produto: nome único na unidade sem diferença de maiúsculas, valores dentro dos limites', async () => {
    const unidade = randomUUID();
    const inserir = (nome: string, preco = 100) =>
      naUnidade(unidade, (c) =>
        c.query(`insert into produto (unidade_id, nome, preco_em_centavos) values ($1, $2, $3)`, [
          unidade,
          nome,
          preco,
        ]),
      );
    await inserir('Batom Cremoso');
    await expect(inserir('BATOM CREMOSO')).rejects.toMatchObject({ code: '23505' });
    await expect(inserir('Outro', -1)).rejects.toMatchObject({ code: '23514' });
    await expect(inserir('Outro', 100_000_001)).rejects.toMatchObject({ code: '23514' });
    await expect(inserir('x')).rejects.toMatchObject({ code: '23514' });
  });
});

describe('passo a passo (tabelas roteiro e aplicacao_de_roteiro; etapas na tarefa)', () => {
  /** Roteiro e aplicação ativa a uma consultora, com uma etapa (tarefa) na posição 0. */
  async function novaAplicacao(
    unidade: string,
  ): Promise<{ roteiro: string; aplicacao: string; consultora: string; etapa: string }> {
    return naUnidade(unidade, async (c) => {
      const roteiro = (
        await c.query<{ id: string }>(`insert into roteiro (unidade_id, nome) values ($1, $2) returning id`, [
          unidade,
          `Roteiro ${randomUUID()}`,
        ])
      ).rows[0]!.id;
      const consultora = randomUUID();
      const aplicacao = (
        await c.query<{ id: string }>(
          `insert into aplicacao_de_roteiro (unidade_id, roteiro_id, vinculo_tipo, vinculo_id, inicio)
           values ($1, $2, 'consultora', $3, '2026-12-26') returning id`,
          [unidade, roteiro, consultora],
        )
      ).rows[0]!.id;
      const etapa = (
        await c.query<{ id: string }>(
          `insert into tarefa (unidade_id, titulo, responsavel_consultora_id, aplicacao_de_roteiro_id, posicao_no_roteiro)
           values ($1, 'Etapa', $2, $3, 0) returning id`,
          [unidade, consultora, aplicacao],
        )
      ).rows[0]!.id;
      return { roteiro, aplicacao, consultora, etapa };
    });
  }

  it('isola por unidade, recusa referência a outra unidade, não apaga nada e registra o histórico', async () => {
    const { roteiro, aplicacao } = await novaAplicacao(unidadeA);
    for (const [tabela, id] of [
      ['roteiro', roteiro],
      ['aplicacao_de_roteiro', aplicacao],
    ] as const) {
      expect(
        (await naUnidade(unidadeB, (c) => c.query(`select id from ${tabela} where id = $1`, [id]))).rowCount,
        tabela,
      ).toBe(0);
      await expect(
        naUnidade(unidadeA, (c) => c.query(`delete from ${tabela} where id = $1`, [id])),
        tabela,
      ).rejects.toMatchObject({ code: '42501' });
    }
    // Roteiro e aplicação de outra unidade: a FK composta recusa, mesmo com a unidade certa na transação.
    const deB = await novaAplicacao(unidadeB);
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(`insert into aplicacao_de_roteiro (unidade_id, roteiro_id, inicio) values ($1, $2, '2026-12-26')`, [
          unidadeA,
          deB.roteiro,
        ]),
      ),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into tarefa (unidade_id, titulo, aplicacao_de_roteiro_id, posicao_no_roteiro) values ($1, 'Intrusa', $2, 1)`,
          [unidadeA, deB.aplicacao],
        ),
      ),
    ).rejects.toMatchObject({ code: '23503' });
    const historico = await naUnidade(unidadeA, (c) =>
      c.query(`select tabela from registro_auditoria where registro_id = any($1::uuid[]) order by tabela`, [
        [roteiro, aplicacao],
      ]),
    );
    expect(historico.rows).toEqual([{ tabela: 'aplicacao_de_roteiro' }, { tabela: 'roteiro' }]);
  });

  it('a aplicação só muda no andamento e no cancelamento, com coerência; a etapa não troca de aplicação', async () => {
    const { aplicacao, etapa } = await novaAplicacao(unidadeA);
    const atualizar = (tabela: string, sql: string, id: string) =>
      naUnidade(unidadeA, (c) => c.query(`update ${tabela} set ${sql} where id = $1`, [id]));
    for (const proibido of [
      `inicio = '2026-12-01'`,
      'roteiro_id = gen_random_uuid()',
      'vinculo_id = gen_random_uuid()',
    ]) {
      await expect(atualizar('aplicacao_de_roteiro', proibido, aplicacao), proibido).rejects.toMatchObject({
        code: '42501',
      });
    }
    for (const proibido of ['aplicacao_de_roteiro_id = null', 'posicao_no_roteiro = 1', 'unidade_id = unidade_id']) {
      await expect(atualizar('tarefa', proibido, etapa), proibido).rejects.toMatchObject({ code: '42501' });
    }
    const incoerentes = [
      `estado = 'concluida'`,
      `estado = 'cancelada', cancelada_em = now(), motivo_do_cancelamento = 'aplicado_por_engano'`,
      `estado = 'cancelada', cancelada_em = now(), motivo_do_cancelamento = 'outro', cancelada_por = gen_random_uuid()`,
      `estado = 'pausada'`,
    ];
    for (const incoerente of incoerentes) {
      await expect(atualizar('aplicacao_de_roteiro', incoerente, aplicacao), incoerente).rejects.toMatchObject({
        code: '23514',
      });
    }
    const cancelada = await atualizar(
      'aplicacao_de_roteiro',
      `estado = 'cancelada', cancelada_em = now(), motivo_do_cancelamento = 'aplicado_por_engano', cancelada_por = gen_random_uuid()`,
      aplicacao,
    );
    expect(cancelada.rowCount).toBe(1);
  });

  it('uma aplicação ativa por roteiro e por pessoa (a unidade conta como uma); a etapa tem posição e uma responsável', async () => {
    const { roteiro, aplicacao, consultora } = await novaAplicacao(unidadeA);
    const aplicar = (vinculo: string) =>
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into aplicacao_de_roteiro (unidade_id, roteiro_id, vinculo_tipo, vinculo_id, inicio)
           values ($1, $2, ${vinculo}, '2026-12-26')`,
          [unidadeA, roteiro],
        ),
      );
    await expect(aplicar(`'consultora', '${consultora}'`)).rejects.toMatchObject({ code: '23505' });
    await expect(aplicar(`'consultora', gen_random_uuid()`)).resolves.toMatchObject({ rowCount: 1 });
    await expect(aplicar('null, null')).resolves.toMatchObject({ rowCount: 1 });
    await expect(aplicar('null, null')).rejects.toMatchObject({ code: '23505' });
    await expect(aplicar(`'consultora', null`)).rejects.toMatchObject({ code: '23514' });
    const etapa = (valores: string) =>
      naUnidade(unidadeA, (c) =>
        c.query(
          `insert into tarefa (unidade_id, titulo, responsavel_id, responsavel_consultora_id, aplicacao_de_roteiro_id, posicao_no_roteiro)
           values ($1, 'Etapa', ${valores})`,
          [unidadeA, aplicacao],
        ),
      );
    await expect(etapa('null, null, $2, 0')).rejects.toMatchObject({ code: '23505' });
    await expect(etapa('null, null, $2, null')).rejects.toMatchObject({ code: '23514' });
    await expect(etapa('null, null, $2, 30')).rejects.toMatchObject({ code: '23514' });
    await expect(etapa('gen_random_uuid(), gen_random_uuid(), $2, 1')).rejects.toMatchObject({ code: '23514' });
    await expect(etapa('null, null, $2, 1')).resolves.toMatchObject({ rowCount: 1 });
  });

  it('roteiro: nome único na unidade sem diferença de maiúsculas e lista de etapas com tamanho limitado', async () => {
    const unidade = randomUUID();
    const inserir = (nome: string, etapas = '[]') =>
      naUnidade(unidade, (c) =>
        c.query(`insert into roteiro (unidade_id, nome, etapas) values ($1, $2, $3::jsonb)`, [unidade, nome, etapas]),
      );
    await inserir('Primeiros dias');
    await expect(inserir('PRIMEIROS DIAS')).rejects.toMatchObject({ code: '23505' });
    await expect(inserir('x')).rejects.toMatchObject({ code: '23514' });
    await expect(inserir('Outro', '{}')).rejects.toMatchObject({ code: '23514' });
    await expect(inserir('Outro', JSON.stringify(Array.from({ length: 31 }, () => ({}))))).rejects.toMatchObject({
      code: '23514',
    });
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
