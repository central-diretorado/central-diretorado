/**
 * Restauração de backup (ADR 0032, "Backups"), com o PostgreSQL, o RabbitMQ e o S3 reais: para cada entrada "aceito"
 * da lista de pedidos atendidos, a identidade recria o pedido que sumiu com o backup, elimina a conta que voltou com
 * ele e publica de novo o pedido de eliminação para os outros serviços.
 *
 * O banco "restaurado" é simulado: a entrada "aceito" é gravada direto no registro imutável, sem o pedido no banco e com
 * a conta ainda lá, como num backup de antes do pedido. A listagem é filtrada pelos protocolos de cada teste, porque o
 * bucket é o mesmo dos outros testes.
 */
import { randomUUID } from 'node:crypto';
import { type EnvelopeDeEvento, hojeNoFuso } from '@central/contratos';
import { Banco } from '@central/nucleo/banco';
import { type RegistroImutavel, RegistroImutavelS3 } from '@central/nucleo/registro-imutavel';
import { PostgresOutboxStore } from '@nestjs/outbox/postgres';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import amqp from 'amqplib';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { gerarProtocolo } from '../src/titulares/protocolo.js';
import { restaurarPedidosAtendidos } from '../src/titulares/restauracao.js';
import { REGISTRADO_PELA_RESTAURACAO, TitularesRepository } from '../src/titulares/titulares.repository.js';
import { APLICACAO_NO_S3, BUCKET_DO_REGISTRO } from './servidor-s3.js';
import { convidarMembro, criarUnidade, subirIdentidade, type Unidade } from './utilitarios.js';

let app: NestFastifyApplication;
let dono: pg.Pool;
let mensageria: amqp.ChannelModel;
/** Os pedidos de eliminação publicados, por pedido (uma entrada por publicação). */
const publicados = new Map<string, EnvelopeDeEvento[]>();
const registro = new RegistroImutavelS3({
  endereco: inject('registroEndereco'),
  bucket: BUCKET_DO_REGISTRO,
  regiao: 'us-east-1',
  credenciais: APLICACAO_NO_S3,
});
const inicio = new Date(Date.now() - 60_000);

beforeAll(async () => {
  app = await subirIdentidade();
  dono = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 2 });
  mensageria = await amqp.connect(inject('mensageriaUrlAdmin'));
  const canal = await mensageria.createChannel();
  const { queue } = await canal.assertQueue('', { exclusive: true, autoDelete: true });
  await canal.bindQueue(queue, 'central.eventos', 'titular.eliminacao_pedida');
  await canal.consume(queue, (mensagem) => {
    if (!mensagem) return;
    const envelope = JSON.parse(mensagem.content.toString()) as EnvelopeDeEvento<{ pedidoId: string }>;
    const lista = publicados.get(envelope.dados.pedidoId) ?? [];
    lista.push({ ...envelope, userId: mensagem.properties.userId } as EnvelopeDeEvento);
    publicados.set(envelope.dados.pedidoId, lista);
    canal.ack(mensagem);
  });
});

afterAll(async () => {
  await mensageria?.close().catch(() => {});
  await dono?.end();
  await app?.close();
});

/** O registro real, com a listagem só dos protocolos do teste. */
function soDosProtocolos(protocolos: readonly string[]): RegistroImutavel {
  return {
    gravar: (...argumentos) => registro.gravar(...argumentos),
    gravarUmaVez: (...argumentos) => registro.gravarUmaVez(...argumentos),
    verificarBloqueio: () => registro.verificarBloqueio(),
    async *listar(colecao, desde) {
      for await (const gravado of registro.listar(colecao, desde)) {
        if (protocolos.includes(String(gravado.conteudo['protocolo']))) yield gravado;
      }
    },
  };
}

function restaurar(protocolos: readonly string[]) {
  const banco = app.get(Banco);
  return restaurarPedidosAtendidos({
    banco,
    titulares: app.get(TitularesRepository),
    caixaDeSaida: app.get(PostgresOutboxStore),
    registro: soDosProtocolos(protocolos),
    desde: inicio,
  });
}

/** A entrada "aceito" como o registro do pedido grava, para um pedido que não está no banco. */
async function aceitoSemPedido(unidade: Unidade, contaId: string | null, conteudo: Record<string, string | null> = {}) {
  const aceitoEm = new Date(Date.now() - 5_000);
  const pedido = {
    fase: 'aceito',
    protocolo: gerarProtocolo(hojeNoFuso(aceitoEm)),
    pedidoId: randomUUID(),
    tipo: 'eliminacao',
    unidadeId: unidade.unidadeId,
    consultoraId: randomUUID(),
    potencialId: null,
    clienteId: null,
    contaId,
    aceitoEm: aceitoEm.toISOString(),
    ...conteudo,
  };
  await registro.gravarUmaVez('pedidos-atendidos', pedido, {
    retencaoAte: new Date(Date.now() + 24 * 60 * 60 * 1_000),
    momento: aceitoEm,
    identificador: `${pedido.protocolo}-aceito`,
  });
  return pedido;
}

/** Consulta do dono do banco com a unidade na transação (RLS com FORCE). */
async function naUnidade<T extends pg.QueryResultRow>(unidade: string, sql: string, valores: unknown[]): Promise<T[]> {
  const cliente = await dono.connect();
  try {
    await cliente.query('begin');
    await cliente.query(`select set_config('app.unidade_id', $1, true)`, [unidade]);
    const { rows } = await cliente.query<T>(sql, valores);
    await cliente.query('commit');
    return rows;
  } finally {
    cliente.release();
  }
}

async function idDaConta(email: string): Promise<string> {
  const { rows } = await dono.query<{ id: string }>('select id from "user" where email = $1', [email]);
  if (!rows[0]) throw new Error('Conta não encontrada');
  return rows[0].id;
}

async function contaExiste(contaId: string): Promise<boolean> {
  const { rows } = await dono.query('select 1 from "user" where id = $1', [contaId]);
  return rows.length > 0;
}

async function publicacoesDe(pedidoId: string, quantas: number): Promise<EnvelopeDeEvento[]> {
  await vi.waitFor(() => expect(publicados.get(pedidoId)?.length ?? 0).toBeGreaterThanOrEqual(quantas), {
    timeout: 10_000,
  });
  return publicados.get(pedidoId)!;
}

describe('restauração dos pedidos atendidos', () => {
  it('pedido que sumiu com o backup: recria o pedido, elimina a conta que voltou e publica o pedido de novo', async () => {
    const unidade = await criarUnidade(app);
    const { email } = await convidarMembro(app, unidade, 'consultora');
    const contaId = await idDaConta(email);
    const aceito = await aceitoSemPedido(unidade, contaId);

    expect(await restaurar([aceito.protocolo])).toEqual({
      pedidos: 1,
      pedidosRecriados: 1,
      contasEliminadas: 1,
      falhas: 0,
    });

    const [pedido] = await naUnidade<Record<string, unknown>>(
      unidade.unidadeId,
      `select protocolo, tipo, situacao, consultora_id, conta_id, recebido_em, registrado_por
         from pedido_de_titular where id = $1`,
      [aceito.pedidoId],
    );
    expect(pedido).toEqual({
      protocolo: aceito.protocolo,
      tipo: 'eliminacao',
      situacao: 'em_andamento',
      consultora_id: aceito.consultoraId,
      conta_id: contaId,
      recebido_em: new Date(aceito.aceitoEm),
      registrado_por: REGISTRADO_PELA_RESTAURACAO,
    });
    expect(await contaExiste(contaId)).toBe(false);
    const acessos = await naUnidade(unidade.unidadeId, 'select conta_id from registro_de_acesso where pedido_id = $1', [
      aceito.pedidoId,
    ]);
    expect(acessos.length).toBeGreaterThan(0);
    const andamentos = await naUnidade(
      unidade.unidadeId,
      'select servico, apagados from andamento_do_pedido where pedido_id = $1',
      [aceito.pedidoId],
    );
    // A conta e o convite com que ela entrou na unidade.
    expect(andamentos).toEqual([{ servico: 'identidade', apagados: 2 }]);

    const [evento] = await publicacoesDe(aceito.pedidoId, 1);
    expect(evento).toMatchObject({
      tipo: 'titular.eliminacao_pedida',
      origem: 'identidade',
      unidadeId: unidade.unidadeId,
      userId: 'identidade',
      dados: {
        pedidoId: aceito.pedidoId,
        protocolo: aceito.protocolo,
        motivo: 'eliminacao',
        pessoa: { consultoraId: aceito.consultoraId, potencialId: null, clienteId: null, contaId },
      },
    });
  });

  it('rodar de novo não recria nem duplica nada, e publica o pedido outra vez', async () => {
    const unidade = await criarUnidade(app);
    const aceito = await aceitoSemPedido(unidade, null, { tipo: 'oposicao' });
    expect((await restaurar([aceito.protocolo])).pedidosRecriados).toBe(1);

    expect(await restaurar([aceito.protocolo])).toEqual({
      pedidos: 1,
      pedidosRecriados: 0,
      contasEliminadas: 0,
      falhas: 0,
    });
    const linhas = await naUnidade(unidade.unidadeId, 'select 1 from pedido_de_titular where id = $1', [
      aceito.pedidoId,
    ]);
    expect(linhas).toHaveLength(1);
    const andamentos = await naUnidade(
      unidade.unidadeId,
      'select servico, apagados from andamento_do_pedido where pedido_id = $1',
      [aceito.pedidoId],
    );
    expect(andamentos).toEqual([{ servico: 'identidade', apagados: 0 }]);
    const eventos = await publicacoesDe(aceito.pedidoId, 2);
    expect(eventos.map((e) => e.dados)).toEqual([
      expect.objectContaining({ motivo: 'oposicao' }),
      expect.objectContaining({ motivo: 'oposicao' }),
    ]);
    expect(new Set(eventos.map((e) => e.id)).size).toBe(2);
  });

  it('conta de outra unidade (não é desta) fica, e o pedido é refeito sem ela', async () => {
    const [unidade, outra] = await Promise.all([criarUnidade(app), criarUnidade(app)]);
    const { email } = await convidarMembro(app, outra, 'consultora');
    const contaId = await idDaConta(email);
    const aceito = await aceitoSemPedido(unidade, contaId);

    expect(await restaurar([aceito.protocolo])).toMatchObject({ pedidosRecriados: 1, contasEliminadas: 0, falhas: 0 });
    expect(await contaExiste(contaId)).toBe(true);
  });

  it('entrada fora do formato conta como falha, e as outras são refeitas', async () => {
    const unidade = await criarUnidade(app);
    const ruim = await aceitoSemPedido(unidade, null, { pedidoId: 'nao-e-um-uuid' });
    const boa = await aceitoSemPedido(unidade, null);

    expect(await restaurar([ruim.protocolo, boa.protocolo])).toEqual({
      pedidos: 2,
      pedidosRecriados: 1,
      contasEliminadas: 0,
      falhas: 1,
    });
  });

  it('a entrada "concluído" e os pedidos de antes da data do backup (menos a margem) ficam de fora', async () => {
    const unidade = await criarUnidade(app);
    const aceito = await aceitoSemPedido(unidade, null);
    await registro.gravarUmaVez(
      'pedidos-atendidos',
      { fase: 'concluido', protocolo: aceito.protocolo, pedidoId: aceito.pedidoId },
      {
        retencaoAte: new Date(Date.now() + 24 * 60 * 60 * 1_000),
        momento: new Date(),
        identificador: `${aceito.protocolo}-concluido`,
      },
    );
    expect((await restaurar([aceito.protocolo])).pedidos).toBe(1);

    const banco = app.get(Banco);
    const depois = await restaurarPedidosAtendidos({
      banco,
      titulares: app.get(TitularesRepository),
      caixaDeSaida: app.get(PostgresOutboxStore),
      registro: soDosProtocolos([aceito.protocolo]),
      desde: new Date(Date.now() + 2 * 24 * 60 * 60 * 1_000),
    });
    expect(depois.pedidos).toBe(0);
  });
});
