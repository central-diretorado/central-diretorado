/**
 * Andamento dos pedidos de titulares (ADR 0032, passo 4 da eliminação), com o PostgreSQL, o RabbitMQ e o S3 reais e a
 * topologia de infra/rabbitmq/definicoes.json: equipe, execução e desenvolvimento publicam
 * `titular.eliminacao_concluida` com os próprios usuários, e a identidade anota o andamento. Com os quatro serviços, o
 * pedido fica pronto e a lista de pedidos atendidos ganha a entrada "concluído", uma vez só.
 *
 * O que não vem de um desses serviços (ou finge ser outro) e o pedido de outra unidade ou que não elimina vão para a
 * fila de mortos, sem efeito. O registro imutável fora do ar devolve a mensagem à fila.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { hojeNoFuso, pedidoDeTitularSchema, type PedidoDeTitular } from '@central/contratos';
import { ConsumidorRabbitMq } from '@central/nucleo/mensageria';
import {
  ErroDoRegistroImutavel,
  REGISTRO_IMUTAVEL,
  type RegistroGravado,
  type RegistroImutavel,
  RegistroImutavelS3,
} from '@central/nucleo/registro-imutavel';
import amqp from 'amqplib';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { APLICACAO_NO_S3, BUCKET_DO_REGISTRO } from './servidor-s3.js';
import { type Cliente, criarUnidade, subirIdentidade, type Unidade } from './utilitarios.js';

const ROTA = '/api/titulares/identidade/pedidos';
const FILA_DE_MORTOS = 'identidade.eventos.dlq';
type Publicador = 'equipe' | 'execucao' | 'desenvolvimento' | 'identidade';

let app: NestFastifyApplication;
let dono: pg.Pool;
let aplicacao: pg.Pool;
let conexaoAdmin: amqp.ChannelModel;
const mortos: string[] = [];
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
  aplicacao = new pg.Pool({ connectionString: inject('bancoUrl'), max: 1 });
  conexaoAdmin = await amqp.connect(inject('mensageriaUrlAdmin'));
  const canal = await conexaoAdmin.createChannel();
  await canal.consume(FILA_DE_MORTOS, (mensagem) => {
    if (!mensagem) return;
    mortos.push(String(mensagem.properties.messageId));
    canal.ack(mensagem);
  });
});

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await conexaoAdmin?.close().catch(() => {});
  await dono?.end();
  await aplicacao?.end();
  await app?.close();
});

/** URL do vhost com o usuário de outro serviço (senhas públicas de desenvolvimento do definicoes.json). */
function urlDe(usuario: Publicador): string {
  const url = new URL(inject('mensageriaUrlAdmin'));
  url.username = usuario;
  url.password = `${usuario}-dev`;
  return url.toString();
}

interface Conclusao {
  id: string;
  unidadeId: string;
  origem: Publicador;
  pedidoId: string;
  anonimizados?: number;
  apagados?: number;
}

/** Publica `titular.eliminacao_concluida` com o login e o user-id de `usuario`, como a manutenção do serviço faria. */
async function publicar(usuario: Publicador, conclusao: Conclusao): Promise<void> {
  const envelope = {
    id: conclusao.id,
    tipo: 'titular.eliminacao_concluida',
    versao: 1,
    origem: conclusao.origem,
    unidadeId: conclusao.unidadeId,
    ocorridoEm: new Date().toISOString(),
    dados: {
      pedidoId: conclusao.pedidoId,
      anonimizados: conclusao.anonimizados ?? 0,
      apagados: conclusao.apagados ?? 0,
    },
  };
  const conexao = await amqp.connect(urlDe(usuario));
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

/** O serviço conclui a parte dele, publicando com o próprio usuário. */
function concluir(unidade: string, pedidoId: string, servico: Exclude<Publicador, 'identidade'>, contagens = {}) {
  const id = randomUUID();
  return publicar(servico, { id, unidadeId: unidade, origem: servico, pedidoId, ...contagens }).then(() => id);
}

async function comToken(cliente: Cliente) {
  const resposta = await cliente.post('/interno/contexto');
  if (resposta.status !== 200) throw new Error(`Token falhou: ${resposta.status}`);
  return { authorization: `Bearer ${resposta.json<{ token: string }>().token}` };
}

async function registrarPedido(unidade: Unidade, tipo: 'eliminacao' | 'acesso' = 'eliminacao') {
  const resposta = await unidade.diretora.post(
    ROTA,
    { tipo, pessoa: { consultoraId: randomUUID() }, identidadeConfirmada: true },
    await comToken(unidade.diretora),
  );
  expect(resposta.status).toBe(201);
  return pedidoDeTitularSchema.parse(resposta.json());
}

async function pedidoNaLista(unidade: Unidade, id: string): Promise<PedidoDeTitular> {
  const resposta = await unidade.diretora.get(ROTA, await comToken(unidade.diretora));
  const pedido = resposta.json<PedidoDeTitular[]>().find((p) => p.id === id);
  if (!pedido) throw new Error('Pedido fora da lista');
  return pedido;
}

/** Linhas do andamento de um pedido, lidas pelo dono do banco com a unidade na transação (FORCE). */
async function andamentoNoBanco(unidade: string, pedidoId: string) {
  const cliente = await dono.connect();
  try {
    await cliente.query('begin');
    await cliente.query(`select set_config('app.unidade_id', $1, true)`, [unidade]);
    const { rows } = await cliente.query<{ servico: string; anonimizados: number; apagados: number }>(
      'select servico, anonimizados, apagados from andamento_do_pedido where pedido_id = $1 order by servico',
      [pedidoId],
    );
    await cliente.query('commit');
    return rows;
  } finally {
    cliente.release();
  }
}

async function entradasNoRegistro(protocolo: string): Promise<RegistroGravado[]> {
  const achadas: RegistroGravado[] = [];
  for await (const gravado of registro.listar('pedidos-atendidos', inicio)) {
    if (gravado.conteudo['protocolo'] === protocolo) achadas.push(gravado);
  }
  return achadas;
}

/** As fases das entradas na lista de pedidos atendidos, em ordem alfabética. */
const fasesDe = (entradas: RegistroGravado[]) =>
  entradas.map((e) => String(e.conteudo['fase'])).toSorted((a, b) => a.localeCompare(b));

const esperarMorta = (id: string) => vi.waitFor(() => expect(mortos).toContain(id), { timeout: 15_000, interval: 100 });

describe('titular.eliminacao_concluida', () => {
  it('anota o andamento de cada serviço; com os quatro, o pedido fica pronto e recebe resposta', async () => {
    const unidade = await criarUnidade(app);
    const pedido = await registrarPedido(unidade);

    await concluir(unidade.unidadeId, pedido.id, 'equipe', { anonimizados: 1 });
    await concluir(unidade.unidadeId, pedido.id, 'execucao', { anonimizados: 3, apagados: 2 });
    await vi.waitFor(async () => expect(await andamentoNoBanco(unidade.unidadeId, pedido.id)).toHaveLength(3), {
      timeout: 15_000,
    });
    expect((await pedidoNaLista(unidade, pedido.id)).situacao).toBe('em_andamento');

    // A resposta antes da conclusão continua recusada.
    const cedo = await unidade.diretora.post(
      `${ROTA}/${pedido.id}/resposta`,
      { respondidoEm: hojeNoFuso() },
      await comToken(unidade.diretora),
    );
    expect(cedo.status).toBe(409);

    await concluir(unidade.unidadeId, pedido.id, 'desenvolvimento', { anonimizados: 2 });
    await vi.waitFor(async () => expect((await pedidoNaLista(unidade, pedido.id)).situacao).toBe('pronto'), {
      timeout: 15_000,
    });
    const pronto = await pedidoNaLista(unidade, pedido.id);
    expect(pronto.andamento).toEqual([
      { servico: 'identidade', concluidoEm: expect.any(String), anonimizados: 0, apagados: 0 },
      { servico: 'equipe', concluidoEm: expect.any(String), anonimizados: 1, apagados: 0 },
      { servico: 'execucao', concluidoEm: expect.any(String), anonimizados: 3, apagados: 2 },
      { servico: 'desenvolvimento', concluidoEm: expect.any(String), anonimizados: 2, apagados: 0 },
    ]);

    const entradas = await entradasNoRegistro(pedido.protocolo);
    expect(fasesDe(entradas)).toEqual(['aceito', 'concluido']);
    const concluido = entradas.find((e) => e.conteudo['fase'] === 'concluido')!;
    expect(concluido.chave).toMatch(new RegExp(`-${pedido.protocolo}-concluido\\.json$`));
    expect(concluido.conteudo).toMatchObject({
      pedidoId: pedido.id,
      unidadeId: unidade.unidadeId,
      tipo: 'eliminacao',
      execucaoAnonimizados: 3,
      execucaoApagados: 2,
      identidadeConcluidoEm: expect.any(String),
    });

    const resposta = await unidade.diretora.post(
      `${ROTA}/${pedido.id}/resposta`,
      { respondidoEm: hojeNoFuso() },
      await comToken(unidade.diretora),
    );
    expect(resposta.status).toBe(200);
    expect(pedidoDeTitularSchema.parse(resposta.json()).andamento.every((a) => a.concluidoEm !== null)).toBe(true);
  });

  it('a conclusão repetida não muda a primeira nem grava outro "concluído"', async () => {
    const unidade = await criarUnidade(app);
    const pedido = await registrarPedido(unidade);
    for (const servico of ['equipe', 'execucao', 'desenvolvimento'] as const) {
      await concluir(unidade.unidadeId, pedido.id, servico, { anonimizados: 1 });
    }
    await vi.waitFor(async () => expect((await pedidoNaLista(unidade, pedido.id)).situacao).toBe('pronto'), {
      timeout: 15_000,
    });

    // Outra conclusão da equipe (a manutenção rodou de novo) e a mesma mensagem entregue duas vezes.
    await concluir(unidade.unidadeId, pedido.id, 'equipe', { anonimizados: 9 });
    const id = randomUUID();
    const mesma = { id, unidadeId: unidade.unidadeId, origem: 'execucao' as const, pedidoId: pedido.id, apagados: 7 };
    await publicar('execucao', mesma);
    await publicar('execucao', mesma);
    // Outro pedido, concluído depois: quando ele aparece, a fila já passou pelas três mensagens.
    const marcador = await registrarPedido(unidade);
    await concluir(unidade.unidadeId, marcador.id, 'equipe');
    await vi.waitFor(async () => expect(await andamentoNoBanco(unidade.unidadeId, marcador.id)).toHaveLength(2), {
      timeout: 15_000,
    });

    expect(await andamentoNoBanco(unidade.unidadeId, pedido.id)).toEqual([
      { servico: 'desenvolvimento', anonimizados: 1, apagados: 0 },
      { servico: 'equipe', anonimizados: 1, apagados: 0 },
      { servico: 'execucao', anonimizados: 1, apagados: 0 },
      { servico: 'identidade', anonimizados: 0, apagados: 0 },
    ]);
    expect(fasesDe(await entradasNoRegistro(pedido.protocolo))).toEqual(['aceito', 'concluido']);
  });

  it.each([
    ['um serviço com a origem de outro', 'equipe', 'execucao'],
    ['a identidade, que não conclui por eles', 'identidade', 'identidade'],
  ] as const)('recusa %s: vai para a fila de mortos, sem efeito', async (_caso, usuario, origem) => {
    const unidade = await criarUnidade(app);
    const pedido = await registrarPedido(unidade);
    const id = randomUUID();
    await publicar(usuario, { id, unidadeId: unidade.unidadeId, origem, pedidoId: pedido.id });
    await esperarMorta(id);
    expect(await andamentoNoBanco(unidade.unidadeId, pedido.id)).toEqual([
      { servico: 'identidade', anonimizados: 0, apagados: 0 },
    ]);
  });

  it('recusa a conclusão de um pedido de outra unidade e a de um pedido de acesso', async () => {
    const a = await criarUnidade(app);
    const b = await criarUnidade(app);
    const deA = await registrarPedido(a);
    const acesso = await registrarPedido(b, 'acesso');

    const deOutraUnidade = await concluir(b.unidadeId, deA.id, 'equipe');
    const deAcesso = await concluir(b.unidadeId, acesso.id, 'equipe');
    await esperarMorta(deOutraUnidade);
    await esperarMorta(deAcesso);
    expect(await andamentoNoBanco(a.unidadeId, deA.id)).toHaveLength(1);
    expect(await andamentoNoBanco(b.unidadeId, acesso.id)).toEqual([]);
  });

  it('registro imutável fora do ar: a conclusão é adiada sem efeito e entra na nova tentativa', async () => {
    // Direto no consumidor desta aplicação: pelo RabbitMQ, a mensagem poderia ir para a aplicação de outro arquivo de
    // teste, que consome a mesma fila.
    const consumidor = app.get(ConsumidorRabbitMq);
    const unidade = await criarUnidade(app);
    const pedido = await registrarPedido(unidade);
    await concluir(unidade.unidadeId, pedido.id, 'equipe');
    await concluir(unidade.unidadeId, pedido.id, 'execucao');
    await vi.waitFor(async () => expect(await andamentoNoBanco(unidade.unidadeId, pedido.id)).toHaveLength(3), {
      timeout: 15_000,
    });
    const mensagem = Buffer.from(
      JSON.stringify({
        id: randomUUID(),
        tipo: 'titular.eliminacao_concluida',
        versao: 1,
        origem: 'desenvolvimento',
        unidadeId: unidade.unidadeId,
        ocorridoEm: new Date().toISOString(),
        dados: { pedidoId: pedido.id, anonimizados: 0, apagados: 0 },
      }),
    );

    vi.spyOn(app.get<RegistroImutavel>(REGISTRO_IMUTAVEL), 'gravarUmaVez').mockRejectedValueOnce(
      new ErroDoRegistroImutavel('Sem resposta do registro imutável.', undefined, 'TimeoutError', true),
    );
    await expect(consumidor.processar(mensagem, 'desenvolvimento')).resolves.toBe('adiada');
    expect((await pedidoNaLista(unidade, pedido.id)).situacao).toBe('em_andamento');
    expect(await andamentoNoBanco(unidade.unidadeId, pedido.id)).toHaveLength(3);

    await expect(consumidor.processar(mensagem, 'desenvolvimento')).resolves.toBe('processada');
    expect((await pedidoNaLista(unidade, pedido.id)).situacao).toBe('pronto');
    expect(fasesDe(await entradasNoRegistro(pedido.protocolo))).toEqual(['aceito', 'concluido']);
  });
});

describe('andamento_do_pedido: permissões da aplicação', () => {
  it('a aplicação só lê e insere: alterar ou apagar o andamento é recusado pelo banco', async () => {
    const unidade = await criarUnidade(app);
    const pedido = await registrarPedido(unidade);
    for (const comando of [
      'update andamento_do_pedido set apagados = 99 where pedido_id = $1',
      'delete from andamento_do_pedido where pedido_id = $1',
    ]) {
      const cliente = await aplicacao.connect();
      try {
        await cliente.query('begin');
        await cliente.query(`select set_config('app.unidade_id', $1, true)`, [unidade.unidadeId]);
        await expect(cliente.query(comando, [pedido.id]), comando).rejects.toMatchObject({ code: '42501' });
      } finally {
        await cliente.query('rollback');
        cliente.release();
      }
    }
  });
});
