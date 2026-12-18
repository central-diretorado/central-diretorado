/**
 * Consumo de titular.eliminacao_pedida (ADR 0032, passo 2 da eliminação), com o RabbitMQ e o PostgreSQL reais e a
 * topologia de infra/rabbitmq/definicoes.json. O serviço só anota a pendência, na unidade do evento e uma vez por
 * pedido; o que não vem da identidade ou foge do contrato vai para a fila de mortos.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import amqp from 'amqplib';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { subirDesenvolvimento } from './utilitarios.js';

const FILA_DE_MORTOS = 'desenvolvimento.eventos.dlq';

interface Envelope {
  id: string;
  tipo: string;
  unidadeId: string;
  dados: { pedidoId: string };
}

let servico: NestFastifyApplication;
let aplicacao: pg.Pool;
let manutencao: pg.Pool;
let migrador: pg.Pool;
let conexaoAdmin: amqp.ChannelModel;
const mortos: amqp.ConsumeMessage[] = [];

/** Pedido de eliminação como a identidade publica: só IDs. */
function pedidoDeEliminacao(unidadeId: string, campos: Record<string, unknown> = {}): Envelope {
  return {
    id: randomUUID(),
    tipo: 'titular.eliminacao_pedida',
    versao: 1,
    origem: 'identidade',
    unidadeId,
    ocorridoEm: new Date().toISOString(),
    dados: {
      pedidoId: randomUUID(),
      protocolo: '20261217-K7QX2M',
      motivo: 'eliminacao',
      pessoa: { consultoraId: randomUUID(), potencialId: null, clienteId: randomUUID(), contaId: null },
    },
    ...campos,
  } as Envelope;
}

/** Publica na troca de eventos com o login e o user-id de `usuario`, num canal com confirmação do broker. */
async function publicar(url: string, usuario: string, envelope: Envelope): Promise<void> {
  const conexao = await amqp.connect(url);
  try {
    const canal = await conexao.createConfirmChannel();
    canal.publish('central.eventos', envelope.tipo, Buffer.from(JSON.stringify(envelope)), {
      persistent: true,
      contentType: 'application/json',
      messageId: envelope.id,
      type: envelope.tipo,
      userId: usuario,
    });
    await canal.waitForConfirms();
  } finally {
    await conexao.close();
  }
}

const publicarComoIdentidade = (envelope: Envelope) =>
  publicar(inject('mensageriaUrlIdentidade'), 'identidade', envelope);

async function esperar<T>(buscar: () => Promise<T | undefined> | T | undefined, limiteMs = 15_000): Promise<T> {
  const inicio = Date.now();
  while (Date.now() - inicio < limiteMs) {
    const achado = await buscar();
    if (achado !== undefined) return achado;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('O esperado não aconteceu a tempo.');
}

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

/** Pendências da unidade, lidas pelo dono (o RLS forçado vale para ele também). */
async function pendencias(unidade: string) {
  const { rows } = await naUnidade(migrador, unidade, (c) =>
    c.query<Record<string, unknown>>(
      `select unidade_id, pedido_id, motivo, consultora_id, potencial_id, cliente_id, conta_id
         from anonimizacao_pendente order by recebida_em`,
    ),
  );
  return rows;
}

const naFilaDeMortos = (id: string) => esperar(() => mortos.find((m) => m.properties.messageId === id));

beforeAll(async () => {
  servico = await subirDesenvolvimento();
  aplicacao = new pg.Pool({ connectionString: inject('bancoUrl'), max: 1 });
  manutencao = new pg.Pool({ connectionString: inject('bancoUrlManutencao'), max: 1 });
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
  conexaoAdmin = await amqp.connect(inject('mensageriaUrlAdmin'));
  const canal = await conexaoAdmin.createChannel();
  await canal.consume(
    FILA_DE_MORTOS,
    (mensagem) => {
      if (mensagem) mortos.push(mensagem);
    },
    { noAck: true },
  );
});

afterAll(async () => {
  await conexaoAdmin?.close();
  await servico?.close();
  await Promise.all([aplicacao?.end(), manutencao?.end(), migrador?.end()]);
});

describe('pedido de eliminação vindo da identidade', () => {
  it('anota a pendência na unidade do evento, só com os IDs', async () => {
    const unidade = randomUUID();
    const evento = pedidoDeEliminacao(unidade);
    await publicarComoIdentidade(evento);

    const [pendencia] = await esperar(async () => {
      const linhas = await pendencias(unidade);
      return linhas.length ? linhas : undefined;
    });
    const { pessoa } = evento.dados as unknown as { pessoa: Record<string, string | null> };
    expect(pendencia).toEqual({
      unidade_id: unidade,
      pedido_id: evento.dados.pedidoId,
      motivo: 'eliminacao',
      consultora_id: pessoa['consultoraId'],
      potencial_id: null,
      cliente_id: pessoa['clienteId'],
      conta_id: null,
    });
    // Outra unidade não vê a pendência.
    expect(await pendencias(randomUUID())).toEqual([]);
    // A unidade entra na lista da manutenção, mesmo sem outros dados.
    const { rows } = await manutencao.query<{ unidade: string }>(
      'select unidade from manutencao.unidades_com_dados() as lista (unidade)',
    );
    expect(rows.map((r) => r.unidade)).toContain(unidade);
  });

  it('a mesma mensagem entregue de novo, ou outra com o mesmo pedido, não anota outra vez', async () => {
    const unidade = randomUUID();
    const evento = pedidoDeEliminacao(unidade);
    await publicarComoIdentidade(evento);
    await publicarComoIdentidade(evento);
    await publicarComoIdentidade({ ...evento, id: randomUUID() });
    // A fila entrega em ordem, uma por vez: quando o último pedido aparece, os anteriores já foram tratados.
    const ultimo = pedidoDeEliminacao(unidade);
    await publicarComoIdentidade(ultimo);
    await esperar(async () => ((await pendencias(unidade)).length === 2 ? true : undefined));

    expect((await pendencias(unidade)).map((p) => p['pedido_id'])).toEqual([
      evento.dados.pedidoId,
      ultimo.dados.pedidoId,
    ]);
    const { rows } = await migrador.query<{ n: string }>(
      'select count(*) as n from nest_outbox.inbox where consumer = $1 and message_id = $2',
      ['desenvolvimento', evento.id],
    );
    expect(rows[0]?.n).toBe('1');
  });

  it('a aplicação só anota: não lê nem apaga a pendência', async () => {
    const unidade = randomUUID();
    await expect(
      naUnidade(aplicacao, unidade, (c) => c.query('select * from anonimizacao_pendente')),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      naUnidade(aplicacao, unidade, (c) => c.query('delete from anonimizacao_pendente')),
    ).rejects.toMatchObject({ code: '42501' });
  });
});

describe('o que não é um pedido válido da identidade vai para a fila de mortos', () => {
  it('publicado pelo serviço desenvolvimento fingindo ser a identidade (origem falsa)', async () => {
    const unidade = randomUUID();
    const falso = pedidoDeEliminacao(unidade);
    await publicar(inject('mensageriaUrl'), 'desenvolvimento', falso);
    await naFilaDeMortos(falso.id);
    expect(await pendencias(unidade)).toEqual([]);
  });

  it('o RabbitMQ recusa a publicação com o user-id de outro usuário', async () => {
    const conexao = await amqp.connect(inject('mensageriaUrl'));
    conexao.on('error', () => undefined);
    try {
      const canal = await conexao.createConfirmChannel();
      const fechado = new Promise<Error>((resolve) => canal.on('error', resolve));
      const evento = pedidoDeEliminacao(randomUUID());
      canal.publish('central.eventos', evento.tipo, Buffer.from(JSON.stringify(evento)), { userId: 'identidade' });
      await canal.waitForConfirms().catch(() => undefined);
      expect((await fechado).message).toMatch(/PRECONDITION_FAILED/);
    } finally {
      await conexao.close().catch(() => undefined);
    }
  });

  it('fora do contrato: versão desconhecida ou pedido sem nenhum cadastro', async () => {
    const unidade = randomUUID();
    const versaoNova = pedidoDeEliminacao(unidade, { versao: 2 });
    const semCadastro = pedidoDeEliminacao(unidade);
    (semCadastro.dados as unknown as { pessoa: Record<string, null> }).pessoa = {
      consultoraId: null,
      potencialId: null,
      clienteId: null,
      contaId: null,
    };
    await publicarComoIdentidade(versaoNova);
    await publicarComoIdentidade(semCadastro);
    await naFilaDeMortos(versaoNova.id);
    await naFilaDeMortos(semCadastro.id);
    expect(await pendencias(unidade)).toEqual([]);
  });
});

describe('permissões do serviço no RabbitMQ', () => {
  it('o usuário do serviço não lê a fila de outro serviço nem cria filas', async () => {
    const conexao = await amqp.connect(inject('mensageriaUrl'));
    conexao.on('error', () => undefined);
    try {
      const canal = await conexao.createChannel();
      canal.on('error', () => undefined);
      await expect(canal.consume('equipe.eventos', () => undefined)).rejects.toThrow(/ACCESS_REFUSED/);
      const outroCanal = await conexao.createChannel();
      outroCanal.on('error', () => undefined);
      await expect(outroCanal.assertQueue('fila-intrusa')).rejects.toThrow(/ACCESS_REFUSED/);
    } finally {
      await conexao.close().catch(() => undefined);
    }
  });
});
