/**
 * Eliminação a pedido da titular na manutenção da equipe (ADR 0032, PR 5b-1), direto no banco com os papéis reais.
 * A tarefa roda unidade a unidade (como rodarManutencao faz), só nas unidades deste arquivo: os testes de consumo, em
 * paralelo, anotam pendências em outras unidades, que não podem ser eliminadas daqui.
 *
 * Confere: consultora e reativação anonimizadas, potencial apagado ou anonimizado, histórico sem o conteúdo copiado,
 * "Conta removida" no lugar do nome de autor, mensagens mortas apagadas, registro de exclusões só com IDs (repetição
 * reconhecida depois de uma falha), titular.eliminacao_concluida na caixa de saída e a pendência apagada.
 */
import { randomUUID } from 'node:crypto';
import {
  AUTOR_DA_MANUTENCAO,
  AUTOR_DE_CONTA_REMOVIDA,
  Banco,
  criarDrizzle,
  criarPool,
  tarefaDeEliminacaoDeTitular,
} from '@central/nucleo/banco';
import { fromDrizzle, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import * as esquema from '../src/banco/esquema.js';
import {
  NOME_DE_CONSULTORA_ANONIMIZADA,
  NOME_DE_POTENCIAL_ANONIMIZADO,
  regrasDeEliminacaoDaEquipe,
  TEXTO_REMOVIDO,
} from '../src/manutencao/eliminacao.js';
import { RegistroEmMemoria } from './registro-em-memoria.js';

const NOME_DA_TITULAR = 'Consultora Titular';
const NOME_DA_DIRETORA = 'Diretora de teste';

let app: pg.Pool;
let migrador: pg.Pool;
let poolDaManutencao: pg.Pool;
let banco: Banco;
let caixaDeSaida: PostgresOutboxStore;

const diretora = randomUUID();

/** Transação com a unidade e o autor definidos, como o serviço faz (Banco.naUnidade). */
async function naUnidade<T>(
  pool: pg.Pool,
  unidade: string,
  trabalho: (c: pg.PoolClient) => Promise<T>,
  autor: { id: string; nome: string } = { id: diretora, nome: NOME_DA_DIRETORA },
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

async function inserir(unidade: string, comando: string, valores: unknown[], autor?: { id: string; nome: string }) {
  const r = await naUnidade(app, unidade, (c) => c.query<{ id: string }>(`${comando} returning id`, valores), autor);
  return r.rows[0]!.id;
}

async function anotarPendencia(unidade: string, dados: Record<string, string | null>): Promise<string> {
  const pedidoId = randomUUID();
  await naUnidade(app, unidade, (c) =>
    c.query(
      `insert into anonimizacao_pendente (unidade_id, pedido_id, protocolo, motivo, consultora_id, potencial_id, conta_id)
       values ($1, $2, $3, 'eliminacao', $4, $5, $6)`,
      [
        unidade,
        pedidoId,
        dados['protocolo'],
        dados['consultoraId'] ?? null,
        dados['potencialId'] ?? null,
        dados['contaId'] ?? null,
      ],
    ),
  );
  return pedidoId;
}

async function mensagemMorta(payload: Record<string, unknown>): Promise<string> {
  const id = randomUUID();
  await app.query(
    `insert into nest_outbox.dead_letters
       (id, seq, topic, payload, headers, key, created_at, attempts, last_error, history, reason, failed_at)
     values ($1, 1, 'consultora.atualizada', $2, '{}', null, 0, 5, null, '[]', 'max_attempts', 0)`,
    [id, JSON.stringify(payload)],
  );
  return id;
}

async function mensagensMortas(ids: string[]): Promise<string[]> {
  const r = await app.query<{ id: string }>('select id from nest_outbox.dead_letters where id = any($1)', [ids]);
  return r.rows.map(({ id }) => id);
}

/** Lê como o dono do banco (sujeito ao RLS da unidade), para conferir o que a manutenção deixou. */
async function ler<T extends pg.QueryResultRow>(unidade: string, comando: string, valores: unknown[] = []) {
  return (await naUnidade(migrador, unidade, (c) => c.query<T>(comando, valores))).rows;
}

/** Roda a tarefa numa unidade, com o papel e o contexto da rotina de manutenção. */
function eliminarNaUnidade(unidadeId: string, registro: RegistroEmMemoria, caixa = caixaDeSaida) {
  const tarefa = tarefaDeEliminacaoDeTitular({
    servico: 'equipe',
    regras: regrasDeEliminacaoDaEquipe,
    registro,
    caixaDeSaida: caixa,
  });
  return banco.naUnidade({ unidadeId, usuarioId: '', ...AUTOR_DA_MANUTENCAO }, (tx) => tarefa.executar(tx, unidadeId));
}

beforeAll(async () => {
  app = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  poolDaManutencao = criarPool({
    url: inject('bancoUrlManutencao'),
    maximo: 1,
    nomeDaAplicacao: 'equipe-manutencao-teste',
  });
  const drizzle = criarDrizzle(poolDaManutencao, esquema);
  banco = new Banco(drizzle);
  caixaDeSaida = new PostgresOutboxStore({ executor: fromDrizzle(drizzle), migrate: false });
});

afterAll(async () => {
  await app?.end();
  await migrador?.end();
  await poolDaManutencao?.end();
});

describe('eliminação de uma consultora com conta', () => {
  const unidade = randomUUID();
  const outraUnidade = randomUUID();
  const conta = randomUUID();
  const titular = { id: conta, nome: NOME_DA_TITULAR };
  const registro = new RegistroEmMemoria();
  const ids: Record<string, string> = {};
  const pedidos: Record<string, string> = {};
  let mensagens: { topic: string; key: string | null; payload: unknown }[] = [];
  let tocados = 0;

  beforeAll(async () => {
    ids['consultora'] = await inserir(
      unidade,
      `insert into consultora (unidade_id, nome, codigo_mk, telefone, email, observacoes, usuario_id)
       values ($1, $2, 'TIT001', '11955554444', 'titular@exemplo.test', 'Prefere contato à tarde', $3)`,
      [unidade, NOME_DA_TITULAR, conta],
    );
    // O potencial que virou a consultora, com um contato.
    ids['potencialConvertido'] = await inserir(
      unidade,
      `insert into potencial (unidade_id, nome, telefone, observacoes, etapa, consultora_id, convertido_em)
       values ($1, $2, '11955554444', 'Conheceu numa feira', 'inicio', $3, now())`,
      [unidade, NOME_DA_TITULAR, ids['consultora']],
    );
    ids['contatoDoConvertido'] = await inserir(
      unidade,
      `insert into interacao_potencial (unidade_id, potencial_id, ocorrido_em, canal, resposta, proxima_acao,
                                        registrada_por, registrada_por_nome)
       values ($1, $2, current_date, 'telefone', 'Quer começar logo', 'Ligar na segunda', $3, $4)`,
      [unidade, ids['potencialConvertido'], diretora, NOME_DA_DIRETORA],
    );
    // Reativação já encerrada: imutável para a aplicação, a manutenção só limpa os textos.
    ids['acompanhamento'] = await inserir(
      unidade,
      `insert into acompanhamento_reativacao (unidade_id, consultora_id, situacao, observacoes, proxima_acao,
                                              encerrada_em, motivo_do_encerramento)
       values ($1, $2, 'encerrada', 'Mudou de cidade', 'Nenhuma', now(), 'Mudou de cidade com a família')`,
      [unidade, ids['consultora']],
    );
    ids['contatoDaReativacao'] = await inserir(
      unidade,
      `insert into interacao_reativacao (unidade_id, acompanhamento_id, ocorrido_em, canal, resposta, proxima_acao,
                                         registrada_por, registrada_por_nome)
       values ($1, $2, current_date, 'whatsapp', 'Vai pensar', 'Mandar mensagem', $3, $4)`,
      [unidade, ids['acompanhamento'], diretora, NOME_DA_DIRETORA],
    );
    // Outra pessoa, que a titular atendeu com a conta dela: os dados ficam; o nome de autor vira "Conta removida".
    ids['potencialDeOutraPessoa'] = await inserir(
      unidade,
      `insert into potencial (unidade_id, nome, observacoes) values ($1, 'Outra Pessoa', 'Indicada')`,
      [unidade],
      titular,
    );
    ids['contatoDaTitular'] = await inserir(
      unidade,
      `insert into interacao_potencial (unidade_id, potencial_id, ocorrido_em, canal, resposta, registrada_por,
                                        registrada_por_nome)
       values ($1, $2, current_date, 'presencial', 'Gostou', $3, $4)`,
      [unidade, ids['potencialDeOutraPessoa'], conta, NOME_DA_TITULAR],
      titular,
    );
    // Mensagens mortas: uma cita a consultora, a outra não.
    ids['mortaDaTitular'] = await mensagemMorta({ dados: { id: ids['consultora'], nome: NOME_DA_TITULAR } });
    ids['mortaDeOutra'] = await mensagemMorta({ dados: { id: randomUUID(), nome: 'Outra Pessoa' } });
    // Consultora de outra unidade, citada por engano numa pendência desta: não é alcançada.
    ids['consultoraDeOutraUnidade'] = await inserir(
      outraUnidade,
      `insert into consultora (unidade_id, nome, observacoes) values ($1, 'Consultora da B', 'Não mexer')`,
      [outraUnidade],
    );

    pedidos['titular'] = await anotarPendencia(unidade, {
      protocolo: '20261217-K7QX2M',
      consultoraId: ids['consultora'],
      contaId: conta,
    });
    pedidos['outraUnidade'] = await anotarPendencia(unidade, {
      protocolo: '20261217-NPQRST',
      consultoraId: ids['consultoraDeOutraUnidade'],
    });

    const adicionar = vi.spyOn(caixaDeSaida, 'add');
    tocados = await eliminarNaUnidade(unidade, registro);
    mensagens = adicionar.mock.calls.flatMap(([, lista]) => [...lista]);
    adicionar.mockRestore();
  });

  it('anonimiza a consultora, o potencial de origem e a reativação, e devolve quantos registros tocou', async () => {
    expect(tocados).toBe(5);
    const [consultora] = await ler(unidade, 'select * from consultora where id = $1', [ids['consultora']]);
    expect(consultora).toMatchObject({
      nome: NOME_DE_CONSULTORA_ANONIMIZADA,
      codigo_mk: null,
      telefone: null,
      email: null,
      observacoes: null,
      usuario_id: null,
    });
    const [potencial] = await ler(unidade, 'select * from potencial where id = $1', [ids['potencialConvertido']]);
    expect(potencial).toMatchObject({
      nome: NOME_DE_POTENCIAL_ANONIMIZADO,
      telefone: null,
      observacoes: null,
      etapa: 'inicio',
      consultora_id: ids['consultora'],
    });
    const [contato] = await ler(unidade, 'select * from interacao_potencial where id = $1', [
      ids['contatoDoConvertido'],
    ]);
    expect(contato).toMatchObject({ resposta: null, proxima_acao: null, registrada_por_nome: NOME_DA_DIRETORA });
    const [acompanhamento] = await ler(unidade, 'select * from acompanhamento_reativacao where id = $1', [
      ids['acompanhamento'],
    ]);
    expect(acompanhamento).toMatchObject({
      situacao: 'encerrada',
      observacoes: null,
      proxima_acao: null,
      motivo_do_encerramento: TEXTO_REMOVIDO,
    });
    const [contatoDaReativacao] = await ler(unidade, 'select * from interacao_reativacao where id = $1', [
      ids['contatoDaReativacao'],
    ]);
    expect(contatoDaReativacao).toMatchObject({ resposta: null, proxima_acao: null });
  });

  it('troca o nome de autor da conta removida e mantém os dados da outra pessoa', async () => {
    const [contato] = await ler(unidade, 'select * from interacao_potencial where id = $1', [ids['contatoDaTitular']]);
    expect(contato).toMatchObject({
      resposta: 'Gostou',
      registrada_por: conta,
      registrada_por_nome: AUTOR_DE_CONTA_REMOVIDA,
    });
    const [outra] = await ler(unidade, 'select nome, observacoes from potencial where id = $1', [
      ids['potencialDeOutraPessoa'],
    ]);
    expect(outra).toEqual({ nome: 'Outra Pessoa', observacoes: 'Indicada' });
  });

  it('limpa o conteúdo copiado no histórico da titular, e o histórico da outra pessoa fica, com "Conta removida"', async () => {
    const daTitular = await ler<{ dados_anteriores: unknown; dados_novos: unknown }>(
      unidade,
      `select dados_anteriores, dados_novos from registro_auditoria
        where registro_id = any($1) order by ocorrido_em`,
      [[ids['consultora'], ids['potencialConvertido'], ids['acompanhamento']]],
    );
    expect(daTitular.length).toBeGreaterThanOrEqual(6); // as inclusões e as alterações da própria manutenção
    for (const linha of daTitular) expect(linha).toEqual({ dados_anteriores: null, dados_novos: null });

    const daOutra = await ler<{ usuario_id: string; usuario_nome: string; dados_novos: { nome: string } }>(
      unidade,
      'select usuario_id, usuario_nome, dados_novos from registro_auditoria where registro_id = $1',
      [ids['potencialDeOutraPessoa']],
    );
    expect(daOutra).toEqual([
      {
        usuario_id: conta,
        usuario_nome: AUTOR_DE_CONTA_REMOVIDA,
        dados_novos: expect.objectContaining({ nome: 'Outra Pessoa' }),
      },
    ]);

    const restantes = await ler(unidade, 'select 1 from registro_auditoria where usuario_nome = $1', [NOME_DA_TITULAR]);
    expect(restantes).toEqual([]);
    const daManutencao = await ler<{ usuario_nome: string }>(
      unidade,
      `select usuario_nome from registro_auditoria where registro_id = $1 and operacao = 'UPDATE'`,
      [ids['consultora']],
    );
    expect(daManutencao).toEqual([{ usuario_nome: AUTOR_DA_MANUTENCAO.nome }]);
  });

  it('apaga as mensagens mortas que citam a titular, e só elas', async () => {
    expect(await mensagensMortas([ids['mortaDaTitular']!, ids['mortaDeOutra']!])).toEqual([ids['mortaDeOutra']]);
  });

  it('grava o registro de exclusões só com IDs, na chave do protocolo e do serviço', () => {
    const exclusoes = registro.da('exclusoes');
    expect(exclusoes).toHaveLength(2);
    const [daTitular] = exclusoes.filter((g) => g.chave.endsWith('-20261217-K7QX2M-equipe.json'));
    expect(daTitular?.conteudo).toMatchObject({
      servico: 'equipe',
      protocolo: '20261217-K7QX2M',
      pedidoId: pedidos['titular'],
      motivo: 'eliminacao',
      unidadeId: unidade,
      consultoraId: ids['consultora'],
      contaId: conta,
      apagados: [],
    });
    expect([...(daTitular!.conteudo['anonimizados'] as string[])].sort()).toEqual(
      [
        `consultora:${ids['consultora']}`,
        `acompanhamento_reativacao:${ids['acompanhamento']}`,
        `interacao_reativacao:${ids['contatoDaReativacao']}`,
        `potencial:${ids['potencialConvertido']}`,
        `interacao_potencial:${ids['contatoDoConvertido']}`,
      ].sort(),
    );
    const texto = JSON.stringify(exclusoes.map((g) => g.conteudo));
    for (const pessoal of [NOME_DA_TITULAR, 'TIT001', '11955554444', 'titular@exemplo.test']) {
      expect(texto).not.toContain(pessoal);
    }
  });

  it('publica titular.eliminacao_concluida por pedido, pela caixa de saída, e apaga as pendências', async () => {
    expect(mensagens).toEqual([
      expect.objectContaining({
        topic: 'titular.eliminacao_concluida',
        key: pedidos['titular'],
        payload: {
          versao: 1,
          unidadeId: unidade,
          dados: { pedidoId: pedidos['titular'], anonimizados: 5, apagados: 0 },
        },
      }),
      expect.objectContaining({
        topic: 'titular.eliminacao_concluida',
        key: pedidos['outraUnidade'],
        payload: {
          versao: 1,
          unidadeId: unidade,
          dados: { pedidoId: pedidos['outraUnidade'], anonimizados: 0, apagados: 0 },
        },
      }),
    ]);
    expect(await ler(unidade, 'select 1 from anonimizacao_pendente')).toEqual([]);
  });

  it('não alcança a consultora de outra unidade', async () => {
    const [deOutra] = await ler(outraUnidade, 'select nome, observacoes from consultora where id = $1', [
      ids['consultoraDeOutraUnidade'],
    ]);
    expect(deOutra).toEqual({ nome: 'Consultora da B', observacoes: 'Não mexer' });
  });
});

describe('eliminação de um potencial que não virou consultora', () => {
  it('apaga o potencial e os contatos, e o histórico dele fica sem conteúdo', async () => {
    const unidade = randomUUID();
    const potencialId = await inserir(
      unidade,
      `insert into potencial (unidade_id, nome, telefone, email) values ($1, $2, '11944443333', 'potencial@exemplo.test')`,
      [unidade, 'Potencial Titular'],
    );
    const contatoId = await inserir(
      unidade,
      `insert into interacao_potencial (unidade_id, potencial_id, ocorrido_em, canal, resposta)
       values ($1, $2, current_date, 'whatsapp', 'Sem interesse agora')`,
      [unidade, potencialId],
    );
    const pedidoId = await anotarPendencia(unidade, { protocolo: '20261217-ABCDEF', potencialId });
    const registro = new RegistroEmMemoria();

    expect(await eliminarNaUnidade(unidade, registro)).toBe(2);

    expect(await ler(unidade, 'select 1 from potencial where id = $1', [potencialId])).toEqual([]);
    expect(await ler(unidade, 'select 1 from interacao_potencial where id = $1', [contatoId])).toEqual([]);
    const historico = await ler<{ operacao: string; dados_anteriores: unknown; dados_novos: unknown }>(
      unidade,
      'select operacao, dados_anteriores, dados_novos from registro_auditoria where registro_id = $1 order by ocorrido_em',
      [potencialId],
    );
    expect(historico).toEqual([
      { operacao: 'INSERT', dados_anteriores: null, dados_novos: null },
      { operacao: 'DELETE', dados_anteriores: null, dados_novos: null },
    ]);
    const [gravado] = registro.da('exclusoes');
    expect(gravado?.conteudo).toMatchObject({
      pedidoId,
      potencialId,
      anonimizados: [],
      apagados: [`interacao_potencial:${contatoId}`, `potencial:${potencialId}`],
    });
  });
});

describe('repetição depois de uma falha', () => {
  it('a falha depois da gravação no registro desfaz tudo; a nova tentativa reconhece o registro e conclui', async () => {
    const unidade = randomUUID();
    const consultoraId = await inserir(unidade, `insert into consultora (unidade_id, nome) values ($1, $2)`, [
      unidade,
      NOME_DA_TITULAR,
    ]);
    await anotarPendencia(unidade, { protocolo: '20261217-GHJKLM', consultoraId });
    const registro = new RegistroEmMemoria();
    const gravarUmaVez = vi.spyOn(registro, 'gravarUmaVez');
    const caixaQueFalha = { add: vi.fn<PostgresOutboxStore['add']>().mockRejectedValue(new Error('falha de teste')) };

    await expect(eliminarNaUnidade(unidade, registro, caixaQueFalha as unknown as PostgresOutboxStore)).rejects.toThrow(
      'falha de teste',
    );
    // A transação caiu: nada mudou no banco, mas o objeto já está no registro.
    const [intacta] = await ler(unidade, 'select nome from consultora where id = $1', [consultoraId]);
    expect(intacta).toEqual({ nome: NOME_DA_TITULAR });
    expect(await ler(unidade, 'select 1 from anonimizacao_pendente')).toHaveLength(1);
    expect(registro.da('exclusoes')).toHaveLength(1);

    expect(await eliminarNaUnidade(unidade, registro)).toBe(1);

    expect(await gravarUmaVez.mock.results[0]!.value).toMatchObject({ repetido: false });
    expect(await gravarUmaVez.mock.results[1]!.value).toMatchObject({ repetido: true });
    expect(registro.da('exclusoes')).toHaveLength(1);
    const [anonimizada] = await ler(unidade, 'select nome from consultora where id = $1', [consultoraId]);
    expect(anonimizada).toEqual({ nome: NOME_DE_CONSULTORA_ANONIMIZADA });
    expect(await ler(unidade, 'select 1 from anonimizacao_pendente')).toEqual([]);
  });
});
