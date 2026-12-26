/**
 * Eliminação a pedido da titular na manutenção da execução (ADR 0032, PR 5b-2), direto no banco com os papéis reais.
 * A tarefa roda unidade a unidade (como rodarManutencao faz), só nas unidades deste arquivo: os testes de consumo, em
 * paralelo, anotam pendências em outras unidades, que não podem ser eliminadas daqui.
 *
 * Confere: tarefas e compromissos da consultora anonimizados; ficha da cliente anonimizada e os consentimentos dela
 * apagados, com as vendas mantidas; o nome da conta removida trocado por "Conta removida" nas tabelas e dentro da
 * cópia do histórico, sem mexer no texto aceito por outra cliente; o gatilho do histórico e a verificação de partida.
 */
import { randomUUID } from 'node:crypto';
import {
  AUTOR_DA_MANUTENCAO,
  AUTOR_DE_CONTA_REMOVIDA,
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
import {
  NOME_DE_CLIENTE_ANONIMIZADA,
  regrasDeEliminacaoDaExecucao,
  TITULO_DE_COMPROMISSO_ANONIMIZADO,
  TITULO_DE_TAREFA_ANONIMIZADA,
} from '../src/manutencao/eliminacao.js';
import { RegistroEmMemoria } from './registro-em-memoria.js';

const NOME_DA_CONSULTORA = 'Consultora Titular';
const NOME_DA_CLIENTE = 'Cliente Titular';
const NOME_DA_DIRETORA = 'Diretora de teste';
const TEXTO_ACEITO = `Aceito receber ofertas de ${NOME_DA_CONSULTORA} pelo WhatsApp.`;

let app: pg.Pool;
let manutencao: pg.Pool;
let migrador: pg.Pool;
let poolDaManutencao: pg.Pool;
let banco: Banco;
let caixaDeSaida: PostgresOutboxStore;

const diretora = randomUUID();
type Autor = { id: string; nome: string };

/** Transação com a unidade e o autor definidos, como o serviço faz (Banco.naUnidade). */
async function naUnidade<T>(
  pool: pg.Pool,
  unidade: string,
  trabalho: (c: pg.PoolClient) => Promise<T>,
  autor: Autor = { id: diretora, nome: NOME_DA_DIRETORA },
): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query('begin');
    await cliente.query(
      `select set_config('app.unidade_id', $1, true), set_config('app.usuario_id', $2, true),
              set_config('app.usuario_nome', $3, true)`,
      [unidade, autor.id, autor.nome],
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

async function inserir(unidade: string, comando: string, valores: unknown[], autor?: Autor) {
  const r = await naUnidade(app, unidade, (c) => c.query<{ id: string }>(`${comando} returning id`, valores), autor);
  return r.rows[0]!.id;
}

async function anotarPendencia(unidade: string, dados: Record<string, string | null>): Promise<string> {
  const pedidoId = randomUUID();
  await naUnidade(app, unidade, (c) =>
    c.query(
      `insert into anonimizacao_pendente (unidade_id, pedido_id, protocolo, motivo, consultora_id, cliente_id, conta_id)
       values ($1, $2, $3, 'eliminacao', $4, $5, $6)`,
      [
        unidade,
        pedidoId,
        dados['protocolo'],
        dados['consultoraId'] ?? null,
        dados['clienteId'] ?? null,
        dados['contaId'] ?? null,
      ],
    ),
  );
  return pedidoId;
}

/** Lê como o dono do banco (sujeito ao RLS da unidade), para conferir o que a manutenção deixou. */
async function ler<T extends pg.QueryResultRow>(unidade: string, comando: string, valores: unknown[] = []) {
  return (await naUnidade(migrador, unidade, (c) => c.query<T>(comando, valores))).rows;
}

function eliminarNaUnidade(unidadeId: string, registro: RegistroEmMemoria) {
  const tarefa = tarefaDeEliminacaoDeTitular({
    servico: 'execucao',
    regras: regrasDeEliminacaoDaExecucao,
    registro,
    caixaDeSaida,
  });
  return banco.naUnidade({ unidadeId, usuarioId: '', ...AUTOR_DA_MANUTENCAO }, (tx) => tarefa.executar(tx, unidadeId));
}

beforeAll(async () => {
  app = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  manutencao = new pg.Pool({ connectionString: inject('bancoUrlManutencao'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  poolDaManutencao = criarPool({
    url: inject('bancoUrlManutencao'),
    maximo: 1,
    nomeDaAplicacao: 'execucao-manutencao-teste',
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

describe('eliminação de uma consultora com conta e de uma cliente', () => {
  const unidade = randomUUID();
  const consultora = randomUUID();
  const conta = randomUUID();
  const daConsultora: Autor = { id: conta, nome: NOME_DA_CONSULTORA };
  const registro = new RegistroEmMemoria();
  const ids: Record<string, string> = {};
  const pedidos: Record<string, string> = {};
  let mensagens: { topic: string; key: string | null; payload: unknown }[] = [];
  let tocados = 0;

  beforeAll(async () => {
    ids['tarefa'] = await inserir(
      unidade,
      `insert into tarefa (unidade_id, titulo, descricao, vinculo_tipo, vinculo_id)
       values ($1, $2, 'Falar do kit de início', 'consultora', $3)`,
      [unidade, `Ligar para ${NOME_DA_CONSULTORA}`, consultora],
    );
    ids['tarefaConcluida'] = await inserir(
      unidade,
      `insert into tarefa (unidade_id, titulo, estado, concluida_em, resultado, vinculo_tipo, vinculo_id)
       values ($1, 'Entregar o kit', 'concluida', current_date, 'Entregue na casa dela', 'consultora', $2)`,
      [unidade, consultora],
    );
    // Tarefa de que a consultora é a responsável, sem vínculo com ela (ex.: uma tarefa da unidade).
    ids['tarefaDaResponsavel'] = await inserir(
      unidade,
      `insert into tarefa (unidade_id, titulo, descricao, responsavel_consultora_id)
       values ($1, 'Montar a lista de nomes', $2, $3)`,
      [unidade, `Com ajuda de ${NOME_DA_CONSULTORA}`, consultora],
    );
    ids['tarefaDeOutra'] = await inserir(
      unidade,
      `insert into tarefa (unidade_id, titulo, vinculo_tipo, vinculo_id) values ($1, 'Tarefa de outra', 'consultora', $2)`,
      [unidade, randomUUID()],
    );
    ids['compromisso'] = await inserir(
      unidade,
      `insert into compromisso (unidade_id, titulo, tipo, data, local, descricao, vinculo_tipo, vinculo_id)
       values ($1, 'Entrevista', 'entrevista_de_inicio', current_date, 'Casa da titular', 'Levar o catálogo', 'consultora', $2)`,
      [unidade, consultora],
    );
    // A cliente que pede a eliminação: ficha, consentimentos e uma compra registrada pela diretora.
    ids['cliente'] = await inserir(
      unidade,
      `insert into cliente (unidade_id, nome, telefone, email, tipo_de_pele, necessidades, interesses, canal_preferido,
                            maioridade_confirmada_em, maioridade_confirmada_por)
       values ($1, $2, '11933332222', 'cliente@exemplo.test', 'seca', '{hidratacao}', '{maquiagem}', 'whatsapp',
               now(), $3)`,
      [unidade, NOME_DA_CLIENTE, diretora],
    );
    for (const consente of [true, false]) {
      await inserir(
        unidade,
        `insert into consentimento_de_ofertas (unidade_id, cliente_id, consente, data, canal, texto, registrado_por,
                                               registrado_por_nome)
         values ($1, $2, $3, current_date, 'whatsapp', $4, $5, $6)`,
        [unidade, ids['cliente'], consente, consente ? TEXTO_ACEITO : null, diretora, NOME_DA_DIRETORA],
      );
    }
    ids['vendaDaCliente'] = await inserir(
      unidade,
      `insert into venda (unidade_id, cliente_id, data, criado_por, criado_por_nome) values ($1, $2, current_date, $3, $4)`,
      [unidade, ids['cliente'], diretora, NOME_DA_DIRETORA],
    );
    // Outra cliente, atendida pela consultora com a conta dela: os dados ficam; só o nome de quem registrou muda.
    ids['outraCliente'] = await inserir(
      unidade,
      `insert into cliente (unidade_id, nome, maioridade_confirmada_em, maioridade_confirmada_por)
       values ($1, 'Outra Cliente', now(), $2)`,
      [unidade, conta],
      daConsultora,
    );
    ids['consentimentoDaOutra'] = await inserir(
      unidade,
      `insert into consentimento_de_ofertas (unidade_id, cliente_id, consente, data, canal, texto, registrado_por,
                                             registrado_por_nome)
       values ($1, $2, true, current_date, 'whatsapp', $3, $4, $5)`,
      [unidade, ids['outraCliente'], TEXTO_ACEITO, conta, NOME_DA_CONSULTORA],
      daConsultora,
    );
    ids['vendaDaOutra'] = await inserir(
      unidade,
      `insert into venda (unidade_id, cliente_id, data, criado_por, criado_por_nome) values ($1, $2, current_date, $3, $4)`,
      [unidade, ids['outraCliente'], conta, NOME_DA_CONSULTORA],
      daConsultora,
    );
    ids['recebimento'] = await inserir(
      unidade,
      `insert into movimento_da_venda (unidade_id, venda_id, tipo, data, valor_em_centavos, registrado_por,
                                       registrado_por_nome)
       values ($1, $2, 'recebimento', current_date, 5000, $3, $4)`,
      [unidade, ids['vendaDaOutra'], conta, NOME_DA_CONSULTORA],
      daConsultora,
    );

    pedidos['consultora'] = await anotarPendencia(unidade, {
      protocolo: '20261217-K7QX2M',
      consultoraId: consultora,
      contaId: conta,
    });
    pedidos['cliente'] = await anotarPendencia(unidade, { protocolo: '20261217-ABCDEF', clienteId: ids['cliente'] });

    const adicionar = vi.spyOn(caixaDeSaida, 'add');
    tocados = await eliminarNaUnidade(unidade, registro);
    mensagens = adicionar.mock.calls.flatMap(([, lista]) => [...lista]);
    adicionar.mockRestore();
  });

  it('anonimiza as tarefas e os compromissos da consultora, e só eles', async () => {
    expect(tocados).toBe(7); // 3 tarefas (2 pelo vínculo, 1 como responsável) e 1 compromisso; a ficha e os 2 consentimentos da cliente
    const tarefas = await ler(unidade, 'select id, titulo, descricao, resultado, estado from tarefa order by id');
    expect(tarefas).toEqual(
      expect.arrayContaining([
        {
          id: ids['tarefa'],
          titulo: TITULO_DE_TAREFA_ANONIMIZADA,
          descricao: null,
          resultado: null,
          estado: 'pendente',
        },
        {
          id: ids['tarefaConcluida'],
          titulo: TITULO_DE_TAREFA_ANONIMIZADA,
          descricao: null,
          resultado: null,
          estado: 'concluida',
        },
        {
          id: ids['tarefaDaResponsavel'],
          titulo: TITULO_DE_TAREFA_ANONIMIZADA,
          descricao: null,
          resultado: null,
          estado: 'pendente',
        },
        { id: ids['tarefaDeOutra'], titulo: 'Tarefa de outra', descricao: null, resultado: null, estado: 'pendente' },
      ]),
    );
    const [compromisso] = await ler(unidade, 'select titulo, local, descricao, tipo from compromisso where id = $1', [
      ids['compromisso'],
    ]);
    expect(compromisso).toEqual({
      titulo: TITULO_DE_COMPROMISSO_ANONIMIZADO,
      local: null,
      descricao: null,
      tipo: 'entrevista_de_inicio',
    });
  });

  it('anonimiza a ficha da cliente, apaga os consentimentos dela e mantém a compra', async () => {
    const [ficha] = await ler(unidade, 'select * from cliente where id = $1', [ids['cliente']]);
    expect(ficha).toMatchObject({
      nome: NOME_DE_CLIENTE_ANONIMIZADA,
      telefone: null,
      email: null,
      tipo_de_pele: null,
      necessidades: [],
      interesses: [],
      canal_preferido: null,
    });
    expect(
      await ler(unidade, 'select 1 from consentimento_de_ofertas where cliente_id = $1', [ids['cliente']]),
    ).toEqual([]);
    expect(await ler(unidade, 'select cliente_id from venda where id = $1', [ids['vendaDaCliente']])).toEqual([
      { cliente_id: ids['cliente'] },
    ]);
  });

  it('troca o nome da conta removida, e o texto aceito pela outra cliente fica como está', async () => {
    const [consentimento] = await ler(
      unidade,
      'select texto, registrado_por, registrado_por_nome from consentimento_de_ofertas where id = $1',
      [ids['consentimentoDaOutra']],
    );
    expect(consentimento).toEqual({
      texto: TEXTO_ACEITO,
      registrado_por: conta,
      registrado_por_nome: AUTOR_DE_CONTA_REMOVIDA,
    });
    expect(
      await ler(unidade, 'select criado_por, criado_por_nome from venda where id = $1', [ids['vendaDaOutra']]),
    ).toEqual([{ criado_por: conta, criado_por_nome: AUTOR_DE_CONTA_REMOVIDA }]);
    expect(
      await ler(unidade, 'select registrado_por_nome from movimento_da_venda where id = $1', [ids['recebimento']]),
    ).toEqual([{ registrado_por_nome: AUTOR_DE_CONTA_REMOVIDA }]);
  });

  it('no histórico, apaga o conteúdo dos registros eliminados e tira o nome da conta das cópias que ficam', async () => {
    const eliminados = await ler<{ dados_anteriores: unknown; dados_novos: unknown }>(
      unidade,
      'select dados_anteriores, dados_novos from registro_auditoria where registro_id = any($1)',
      [[ids['tarefa'], ids['tarefaConcluida'], ids['tarefaDaResponsavel'], ids['compromisso'], ids['cliente']]],
    );
    expect(eliminados.length).toBeGreaterThanOrEqual(10); // inclusões e as alterações da própria manutenção
    for (const linha of eliminados) expect(linha).toEqual({ dados_anteriores: null, dados_novos: null });

    // A venda da outra cliente: a cópia fica, com "Conta removida" no lugar do nome e o resto igual.
    const daVenda = await ler<{ operacao: string; usuario_nome: string; dados_novos: Record<string, unknown> }>(
      unidade,
      `select operacao, usuario_nome, dados_novos from registro_auditoria
        where registro_id = $1 order by ocorrido_em, id`,
      [ids['vendaDaOutra']],
    );
    expect(daVenda[0]).toMatchObject({
      operacao: 'INSERT',
      usuario_nome: AUTOR_DE_CONTA_REMOVIDA,
      dados_novos: { cliente_id: ids['outraCliente'], criado_por: conta, criado_por_nome: AUTOR_DE_CONTA_REMOVIDA },
    });

    const comNome = await ler(
      unidade,
      `select tabela, operacao from registro_auditoria
        where concat_ws(' ', usuario_nome, dados_anteriores::text, dados_novos::text) like any($1)`,
      [[`%${NOME_DA_CONSULTORA}%`, `%${NOME_DA_CLIENTE}%`, '%11933332222%', '%cliente@exemplo.test%']],
    );
    expect(comNome).toEqual([]);
  });

  it('grava o registro de exclusões por pedido, publica a conclusão e apaga as pendências', async () => {
    const exclusoes = registro.da('exclusoes');
    expect(exclusoes.map((g) => g.chave.slice(g.chave.lastIndexOf('-2026'))).sort()).toEqual([
      '-20261217-ABCDEF-execucao.json',
      '-20261217-K7QX2M-execucao.json',
    ]);
    const daCliente = exclusoes.find((g) => g.conteudo['pedidoId'] === pedidos['cliente']);
    expect(daCliente?.conteudo).toMatchObject({ servico: 'execucao', anonimizados: [`cliente:${ids['cliente']}`] });
    expect(daCliente?.conteudo['apagados']).toHaveLength(2);
    expect(JSON.stringify(exclusoes.map((g) => g.conteudo))).not.toMatch(/Titular|11933332222|exemplo\.test/);

    expect(mensagens.map((m) => [m.topic, m.key, (m.payload as { dados: unknown }).dados])).toEqual([
      [
        'titular.eliminacao_concluida',
        pedidos['consultora'],
        { pedidoId: pedidos['consultora'], anonimizados: 4, apagados: 0 },
      ],
      [
        'titular.eliminacao_concluida',
        pedidos['cliente'],
        { pedidoId: pedidos['cliente'], anonimizados: 1, apagados: 2 },
      ],
    ]);
    expect(await ler(unidade, 'select 1 from anonimizacao_pendente')).toEqual([]);
  });
});

describe('gatilho de limpeza do histórico (registro_auditoria_so_limpeza)', () => {
  const unidade = randomUUID();
  const recusa = { code: '23514', constraint: 'registro_auditoria_so_limpeza' };
  const copia = { cliente_id: randomUUID(), criado_por: randomUUID(), criado_por_nome: 'Fulana de Tal' };

  async function linhaDoHistorico(): Promise<string> {
    const r = await naUnidade(app, unidade, (c) =>
      c.query<{ id: string }>(
        `insert into registro_auditoria (unidade_id, tabela, registro_id, operacao, usuario_id, usuario_nome, dados_novos)
         values ($1, 'venda', $2, 'INSERT', $3, 'Fulana de Tal', $4) returning id`,
        [unidade, randomUUID(), copia.criado_por, JSON.stringify(copia)],
      ),
    );
    return r.rows[0]!.id;
  }

  const alterar = (id: string, dadosNovos: unknown, pool = manutencao) =>
    naUnidade(pool, unidade, (c) =>
      c.query('update registro_auditoria set dados_novos = $2 where id = $1', [id, JSON.stringify(dadosNovos)]),
    );

  it('aceita a cópia com o "<x>_por_nome" trocado por "Conta removida", e o conteúdo apagado', async () => {
    const id = await linhaDoHistorico();
    await alterar(id, { ...copia, criado_por_nome: AUTOR_DE_CONTA_REMOVIDA });
    await naUnidade(manutencao, unidade, (c) =>
      c.query(`update registro_auditoria set usuario_nome = 'Conta removida', dados_novos = null where id = $1`, [id]),
    );
    const [linha] = await ler(unidade, 'select usuario_nome, dados_novos from registro_auditoria where id = $1', [id]);
    expect(linha).toEqual({ usuario_nome: AUTOR_DE_CONTA_REMOVIDA, dados_novos: null });
  });

  it('recusa outro nome, outra chave alterada, chave a mais ou a menos e outra coluna', async () => {
    const id = await linhaDoHistorico();
    const semONome = Object.fromEntries(Object.entries(copia).filter(([chave]) => chave !== 'criado_por_nome'));
    for (const dados of [
      { ...copia, criado_por_nome: 'Outra pessoa' },
      { ...copia, cliente_id: randomUUID() },
      { ...copia, criado_por: randomUUID(), criado_por_nome: AUTOR_DE_CONTA_REMOVIDA },
      { ...copia, observacao: 'nova' },
      semONome,
    ]) {
      await expect(alterar(id, dados), JSON.stringify(dados)).rejects.toMatchObject(recusa);
    }
    await expect(
      naUnidade(manutencao, unidade, (c) =>
        c.query(`update registro_auditoria set usuario_nome = 'Outra pessoa' where id = $1`, [id]),
      ),
    ).rejects.toMatchObject(recusa);
    await expect(
      naUnidade(migrador, unidade, (c) =>
        c.query(`update registro_auditoria set tabela = 'tarefa' where id = $1`, [id]),
      ),
    ).rejects.toMatchObject(recusa);
    await expect(alterar(id, { ...copia, criado_por_nome: AUTOR_DE_CONTA_REMOVIDA }, app)).rejects.toMatchObject({
      code: '42501',
    });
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
