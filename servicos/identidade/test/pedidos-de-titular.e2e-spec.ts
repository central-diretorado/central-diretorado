/**
 * Registro dos pedidos de titulares na identidade (ADR 0032, passo 1 da eliminação), com o PostgreSQL, o RabbitMQ e o
 * S3 reais: o pedido que elimina apaga a conta (ou só o vínculo, se ela é também de outra unidade), apaga os convites,
 * copia o registro de acesso, publica `titular.eliminacao_pedida` e grava a entrada "aceito" no registro imutável,
 * tudo ou nada.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  ASSUNTOS_POR_SERVICO,
  type EnvelopeDeEvento,
  exportacaoDoServicoSchema,
  hojeNoFuso,
  pedidoDeTitularSchema,
  type PedidoDeTitular,
  somarDias,
} from '@central/contratos';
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
import { Cliente, convidarMembro, criarUnidade, subirIdentidade, type Unidade } from './utilitarios.js';

const ROTA = '/api/titulares/identidade/pedidos';
const PROTOCOLO = /^\d{8}-[A-HJ-NP-Z2-9]{6}$/;

let app: NestFastifyApplication;
/** Dono do banco: lê o que a aplicação só insere (registro de acesso), sempre com a unidade na transação (FORCE). */
let dono: pg.Pool;
let mensageria: amqp.ChannelModel;
let canal: amqp.Channel;
/** Os pedidos de eliminação publicados, pelo id do pedido. */
const publicados = new Map<string, EnvelopeDeEvento>();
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
  // Fila temporária do administrador, ligada à troca antes de qualquer pedido: recebe o que a identidade publicar.
  mensageria = await amqp.connect(inject('mensageriaUrlAdmin'));
  canal = await mensageria.createChannel();
  const { queue } = await canal.assertQueue('', { exclusive: true, autoDelete: true });
  await canal.bindQueue(queue, 'central.eventos', 'titular.eliminacao_pedida');
  await canal.consume(queue, (mensagem) => {
    if (!mensagem) return;
    const envelope = JSON.parse(mensagem.content.toString()) as EnvelopeDeEvento<{ pedidoId: string }>;
    publicados.set(envelope.dados.pedidoId, { ...envelope, userId: mensagem.properties.userId } as EnvelopeDeEvento);
    canal.ack(mensagem);
  });
});

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await mensageria?.close().catch(() => {});
  await dono?.end();
  await app?.close();
});

async function tokenDe(cliente: Cliente): Promise<string> {
  const resposta = await cliente.post('/interno/contexto');
  if (resposta.status !== 200) throw new Error(`Token falhou: ${resposta.status}`);
  return resposta.json<{ token: string }>().token;
}

async function registrar(unidade: Unidade, corpo: unknown) {
  return unidade.diretora.post(ROTA, corpo, { authorization: `Bearer ${await tokenDe(unidade.diretora)}` });
}

/** Consulta do dono do banco com a unidade na transação (as tabelas de titulares têm RLS com FORCE). */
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

async function unidadesDaConta(contaId: string): Promise<string[]> {
  const { rows } = await dono.query<{ organization_id: string }>(
    'select organization_id from member where user_id = $1 order by organization_id',
    [contaId],
  );
  return rows.map((r) => r.organization_id);
}

async function aceitoNoRegistro(protocolo: string): Promise<RegistroGravado | undefined> {
  for await (const gravado of registro.listar('pedidos-atendidos', inicio)) {
    if (gravado.conteudo['protocolo'] === protocolo) return gravado;
  }
  return undefined;
}

async function publicacaoDe(pedidoId: string): Promise<EnvelopeDeEvento & { userId?: string }> {
  await vi.waitFor(() => expect(publicados.has(pedidoId)).toBe(true), { timeout: 10_000 });
  return publicados.get(pedidoId)!;
}

describe('POST /api/titulares/identidade/pedidos: recusas', () => {
  it('sem token de contexto: 401', async () => {
    const unidade = await criarUnidade(app);
    const corpo = { tipo: 'acesso', pessoa: { consultoraId: randomUUID() }, identidadeConfirmada: true };
    expect((await unidade.diretora.post(ROTA, corpo)).status).toBe(401);
  });

  it('administrador e consultora: 403 (só a diretora registra)', async () => {
    const unidade = await criarUnidade(app);
    const corpo = { tipo: 'acesso', pessoa: { consultoraId: randomUUID() }, identidadeConfirmada: true };
    for (const papel of ['administrador', 'consultora'] as const) {
      const { cliente } = await convidarMembro(app, unidade, papel);
      const resposta = await cliente.post(ROTA, corpo, { authorization: `Bearer ${await tokenDe(cliente)}` });
      expect(resposta.status, papel).toBe(403);
    }
  });

  it('validação: identidade não confirmada, sem pessoa, campo a mais (nome) e tipo inválido', async () => {
    const unidade = await criarUnidade(app);
    const valido = { tipo: 'eliminacao', pessoa: { consultoraId: randomUUID() }, identidadeConfirmada: true };
    for (const corpo of [
      { ...valido, identidadeConfirmada: false },
      { ...valido, pessoa: {} },
      { ...valido, nome: 'Pessoa Exemplo' },
      { ...valido, tipo: 'apagar' },
    ]) {
      const resposta = await registrar(unidade, corpo);
      expect(resposta.status, JSON.stringify(corpo)).toBe(400);
      expect(resposta.json()).toMatchObject({ codigo: 'VALIDACAO' });
    }
    const lista = await unidade.diretora.get(ROTA, { authorization: `Bearer ${await tokenDe(unidade.diretora)}` });
    expect(lista.json()).toEqual([]);
  });

  it('conta de outra unidade: 422, e a conta continua lá', async () => {
    const [a, b] = await Promise.all([criarUnidade(app), criarUnidade(app)]);
    const { email } = await convidarMembro(app, b, 'consultora');
    const contaId = await idDaConta(email);
    const resposta = await registrar(a, { tipo: 'eliminacao', pessoa: { contaId }, identidadeConfirmada: true });
    expect(resposta.status).toBe(422);
    expect(resposta.json()).toMatchObject({ codigo: 'CONTA_INVALIDA' });
    expect(await unidadesDaConta(contaId)).toEqual([b.unidadeId]);
  });

  it('a diretora não elimina a própria conta (mas pode registrar o pedido de acesso dela)', async () => {
    const unidade = await criarUnidade(app);
    const contaId = unidade.diretoraId;
    const eliminar = await registrar(unidade, { tipo: 'eliminacao', pessoa: { contaId }, identidadeConfirmada: true });
    expect(eliminar.status).toBe(422);
    expect(eliminar.json()).toMatchObject({ codigo: 'CONTA_PROPRIA' });
    const acesso = await registrar(unidade, { tipo: 'acesso', pessoa: { contaId }, identidadeConfirmada: true });
    expect(acesso.status).toBe(201);
  });
});

describe('POST /api/titulares/identidade/pedidos: registro', () => {
  it('acesso: pronto na hora, com protocolo e prazo de 15 dias; não elimina nem publica', async () => {
    const unidade = await criarUnidade(app);
    const consultoraId = randomUUID();
    const resposta = await registrar(unidade, { tipo: 'acesso', pessoa: { consultoraId }, identidadeConfirmada: true });
    expect(resposta.status).toBe(201);
    expect(resposta.cabecalhos['cache-control']).toBe('no-store');
    const pedido = pedidoDeTitularSchema.parse(resposta.json());
    const hoje = hojeNoFuso();
    expect(pedido).toMatchObject({
      tipo: 'acesso',
      situacao: 'pronto',
      prazoEm: somarDias(hoje, 15),
      registradoPor: unidade.diretoraId,
      pessoa: { consultoraId, potencialId: null, clienteId: null, contaId: null },
      andamento: [],
    });
    expect(pedido.protocolo).toMatch(PROTOCOLO);
    expect(pedido.protocolo.startsWith(hoje.replaceAll('-', ''))).toBe(true);
    expect(await aceitoNoRegistro(pedido.protocolo)).toBeUndefined();
  });

  it('eliminação de conta só desta unidade: copia o registro de acesso, apaga a conta e os convites, publica e grava o aceite', async () => {
    const unidade = await criarUnidade(app);
    const { cliente: consultora, email } = await convidarMembro(app, unidade, 'consultora');
    const contaId = await idDaConta(email);
    // Um convite pendente desta unidade para o mesmo e-mail (por exemplo, reenviado): sai junto.
    await dono.query(
      `insert into invitation (organization_id, email, role, status, expires_at, inviter_id)
       values ($1, $2, 'consultora', 'pending', now() + interval '2 days', $3)`,
      [unidade.unidadeId, email, unidade.diretoraId],
    );
    const consultoraId = randomUUID();

    const resposta = await registrar(unidade, {
      tipo: 'eliminacao',
      pessoa: { consultoraId, contaId },
      identidadeConfirmada: true,
    });
    expect(resposta.status).toBe(201);
    const pedido = pedidoDeTitularSchema.parse(resposta.json());
    expect(pedido).toMatchObject({ tipo: 'eliminacao', situacao: 'em_andamento' });
    // A parte da identidade terminou com o pedido: a conta e os dois convites (o aceito e o pendente). Os outros
    // serviços avisam depois.
    expect(pedido.andamento).toEqual([
      { servico: 'identidade', concluidoEm: expect.any(String), anonimizados: 0, apagados: 3 },
      { servico: 'equipe', concluidoEm: null, anonimizados: 0, apagados: 0 },
      { servico: 'execucao', concluidoEm: null, anonimizados: 0, apagados: 0 },
      { servico: 'desenvolvimento', concluidoEm: null, anonimizados: 0, apagados: 0 },
    ]);

    // A conta, as sessões e os convites saíram; o login e a sessão aberta caíram na hora.
    expect((await dono.query('select 1 from "user" where id = $1', [contaId])).rowCount).toBe(0);
    expect((await dono.query('select 1 from session where user_id = $1', [contaId])).rowCount).toBe(0);
    expect((await dono.query('select 1 from invitation where lower(email) = lower($1)', [email])).rowCount).toBe(0);
    expect((await consultora.post('/interno/contexto')).status).toBe(401);
    expect((await new Cliente(app).entrar(email)).status).not.toBe(200);

    // O registro de acesso ficou: ID da conta, IP e horários, sem nome nem e-mail.
    const acessos = await naUnidade<{ conta_id: string; endereco_ip: string | null; fim: Date }>(
      unidade.unidadeId,
      'select conta_id, endereco_ip, fim from registro_de_acesso where pedido_id = $1',
      [pedido.id],
    );
    expect(acessos.length).toBeGreaterThan(0);
    expect(acessos.every((a) => a.conta_id === contaId && a.endereco_ip === consultora.ip)).toBe(true);
    expect(acessos.every((a) => a.fim.getTime() <= Date.now())).toBe(true);

    const envelope = await publicacaoDe(pedido.id);
    expect(envelope).toMatchObject({
      tipo: 'titular.eliminacao_pedida',
      versao: 1,
      origem: 'identidade',
      userId: 'identidade',
      unidadeId: unidade.unidadeId,
      dados: {
        pedidoId: pedido.id,
        protocolo: pedido.protocolo,
        motivo: 'eliminacao',
        pessoa: { consultoraId, potencialId: null, clienteId: null, contaId },
      },
    });

    const aceito = await aceitoNoRegistro(pedido.protocolo);
    expect(aceito?.chave).toMatch(new RegExp(`^pedidos-atendidos/.+-${pedido.protocolo}-aceito\\.json$`));
    expect(aceito?.conteudo).toMatchObject({
      fase: 'aceito',
      pedidoId: pedido.id,
      tipo: 'eliminacao',
      unidadeId: unidade.unidadeId,
      consultoraId,
      contaId,
    });
    expect(JSON.stringify(aceito?.conteudo)).not.toContain(email);
  });

  it('conta que também é de outra unidade: só sai desta; a conta, o vínculo com a outra e o registro de acesso ficam', async () => {
    const [a, b] = await Promise.all([criarUnidade(app), criarUnidade(app)]);
    const { cliente, email } = await convidarMembro(app, a, 'consultora');
    const contaId = await idDaConta(email);
    const convite = await b.diretora.post('/api/auth/organization/invite-member', {
      email,
      role: 'consultora',
      organizationId: b.unidadeId,
    });
    expect(convite.status).toBe(200);
    const aceite = await cliente.post('/api/auth/organization/accept-invitation', {
      invitationId: convite.json<{ id: string }>().id,
    });
    expect(aceite.status).toBe(200);
    expect(await unidadesDaConta(contaId)).toEqual([a.unidadeId, b.unidadeId].sort());

    const resposta = await registrar(a, { tipo: 'oposicao', pessoa: { contaId }, identidadeConfirmada: true });
    expect(resposta.status).toBe(201);
    const pedido = resposta.json<PedidoDeTitular>();

    expect(await unidadesDaConta(contaId)).toEqual([b.unidadeId]);
    expect((await dono.query('select 1 from "user" where id = $1', [contaId])).rowCount).toBe(1);
    const acessos = await naUnidade(a.unidadeId, 'select 1 from registro_de_acesso where pedido_id = $1', [pedido.id]);
    expect(acessos).toEqual([]);
    expect((await publicacaoDe(pedido.id)).dados).toMatchObject({ motivo: 'oposicao', protocolo: pedido.protocolo });
    expect((await aceitoNoRegistro(pedido.protocolo))?.conteudo).toMatchObject({ tipo: 'oposicao' });
  });

  it('registro imutável fora do ar: 503 e nada acontece (nem pedido, nem eliminação, nem evento)', async () => {
    const unidade = await criarUnidade(app);
    const { email } = await convidarMembro(app, unidade, 'consultora');
    const contaId = await idDaConta(email);
    vi.spyOn(app.get<RegistroImutavel>(REGISTRO_IMUTAVEL), 'gravarUmaVez').mockRejectedValueOnce(
      new ErroDoRegistroImutavel('Sem resposta do registro imutável.'),
    );

    const resposta = await registrar(unidade, { tipo: 'eliminacao', pessoa: { contaId }, identidadeConfirmada: true });
    expect(resposta.status).toBe(503);
    expect(resposta.cabecalhos['retry-after']).toBe('5');

    expect(await unidadesDaConta(contaId)).toEqual([unidade.unidadeId]);
    const pedidos = await naUnidade(unidade.unidadeId, 'select 1 from pedido_de_titular where unidade_id = $1', [
      unidade.unidadeId,
    ]);
    expect(pedidos).toEqual([]);
    const { rows } = await dono.query(`select 1 from nest_outbox.messages where payload->>'unidadeId' = $1`, [
      unidade.unidadeId,
    ]);
    expect(rows).toEqual([]);
    expect((await new Cliente(app).entrar(email)).status).toBe(200);
  });
});

async function comToken(cliente: Cliente) {
  return { authorization: `Bearer ${await tokenDe(cliente)}` };
}

async function exportar(cliente: Cliente, consulta: string) {
  return cliente.get(`/api/titulares/identidade/dados?${consulta}`, await comToken(cliente));
}

describe('GET /api/titulares/identidade/dados (exportação da conta)', () => {
  it('recusas: 401 sem token, 403 para a administradora, 400 sem IDs', async () => {
    const unidade = await criarUnidade(app);
    expect((await unidade.diretora.get(`/api/titulares/identidade/dados?contaId=${randomUUID()}`)).status).toBe(401);
    const { cliente } = await convidarMembro(app, unidade, 'administrador');
    expect((await exportar(cliente, `contaId=${randomUUID()}`)).status).toBe(403);
    expect((await exportar(unidade.diretora, '')).status).toBe(400);
  });

  it('a conta da unidade: nome, e-mail, papel e as sessões, sem senha nem token', async () => {
    const unidade = await criarUnidade(app);
    const { cliente, email } = await convidarMembro(app, unidade, 'consultora', 'Consultora da Conta');
    const contaId = await idDaConta(email);

    const resposta = await exportar(unidade.diretora, `contaId=${contaId}`);
    expect(resposta.status).toBe(200);
    expect(resposta.cabecalhos['cache-control']).toBe('no-store');
    const exportacao = exportacaoDoServicoSchema.parse(resposta.json());
    expect(exportacao.servico).toBe('identidade');
    expect(exportacao.secoes.map((s) => s.assunto)).toEqual([...ASSUNTOS_POR_SERVICO.identidade]);
    const [conta, acessos] = exportacao.secoes;
    expect(conta!.registros).toHaveLength(1);
    expect(conta!.registros[0]).toMatchObject({
      id: contaId,
      dados: { nome: 'Consultora da Conta', email, emailVerificado: true, papelNaUnidade: 'consultora' },
      historico: [],
    });
    expect(acessos!.registros.length).toBeGreaterThan(0);
    expect(acessos!.registros.every((r) => r.dados['enderecoIp'] === cliente.ip)).toBe(true);

    const { rows } = await dono.query<{ token: string; password: string | null }>(
      `select s.token, a.password from session s join account a on a.user_id = s.user_id where s.user_id = $1`,
      [contaId],
    );
    const texto = JSON.stringify(resposta.json());
    const segredos = rows.flatMap((linha) => [linha.token, linha.password ?? '']).filter((s) => s !== '');
    expect(segredos.length).toBeGreaterThan(0);
    for (const segredo of segredos) expect(texto).not.toContain(segredo);
  });

  it('conta de outra unidade ou só o cadastro de consultora: as duas seções vazias', async () => {
    const [a, b] = await Promise.all([criarUnidade(app), criarUnidade(app)]);
    const { email } = await convidarMembro(app, b, 'consultora');
    for (const consulta of [`contaId=${await idDaConta(email)}`, `consultoraId=${randomUUID()}`]) {
      const exportacao = exportacaoDoServicoSchema.parse((await exportar(a.diretora, consulta)).json());
      expect(
        exportacao.secoes.every((s) => s.registros.length === 0),
        consulta,
      ).toBe(true);
    }
  });

  it('conta também de outra unidade: só as sessões que estão nesta', async () => {
    const [a, b] = await Promise.all([criarUnidade(app), criarUnidade(app)]);
    const { cliente, email } = await convidarMembro(app, a, 'consultora');
    const contaId = await idDaConta(email);
    const convite = await b.diretora.post('/api/auth/organization/invite-member', {
      email,
      role: 'consultora',
      organizationId: b.unidadeId,
    });
    await cliente.post('/api/auth/organization/accept-invitation', { invitationId: convite.json<{ id: string }>().id });
    // Duas sessões: uma nesta unidade, outra na outra.
    expect((await new Cliente(app).entrar(email)).status).toBe(200);
    const { rows } = await dono.query<{ id: string }>('select id from session where user_id = $1 order by created_at', [
      contaId,
    ]);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    await dono.query('update session set active_organization_id = $2 where user_id = $1', [contaId, b.unidadeId]);
    await dono.query('update session set active_organization_id = $2 where id = $1', [rows[0]!.id, a.unidadeId]);

    const exportacao = exportacaoDoServicoSchema.parse((await exportar(a.diretora, `contaId=${contaId}`)).json());
    expect(exportacao.secoes[1]!.registros.map((r) => r.id)).toEqual([rows[0]!.id]);
  });
});

describe('POST /api/titulares/identidade/pedidos/:id/resposta', () => {
  async function responder(unidade: Unidade, id: string, respondidoEm: string) {
    return unidade.diretora.post(`${ROTA}/${id}/resposta`, { respondidoEm }, await comToken(unidade.diretora));
  }

  async function pedidoDeAcesso(unidade: Unidade): Promise<PedidoDeTitular> {
    const resposta = await registrar(unidade, {
      tipo: 'acesso',
      pessoa: { consultoraId: randomUUID() },
      identidadeConfirmada: true,
    });
    return resposta.json<PedidoDeTitular>();
  }

  it('registra o dia do envio no pedido pronto; a segunda vez é recusada', async () => {
    const unidade = await criarUnidade(app);
    const pedido = await pedidoDeAcesso(unidade);
    const hoje = hojeNoFuso();

    const resposta = await responder(unidade, pedido.id, hoje);
    expect(resposta.status).toBe(200);
    expect(pedidoDeTitularSchema.parse(resposta.json())).toMatchObject({
      id: pedido.id,
      situacao: 'respondido',
      respondidoEm: hoje,
      respondidoPor: unidade.diretoraId,
    });
    const deNovo = await responder(unidade, pedido.id, hoje);
    expect(deNovo.status).toBe(409);
    expect(deNovo.json()).toMatchObject({ codigo: 'PEDIDO_JA_RESPONDIDO' });
  });

  it('data no futuro, data antes do pedido e data inválida são recusadas', async () => {
    const unidade = await criarUnidade(app);
    const pedido = await pedidoDeAcesso(unidade);
    const hoje = hojeNoFuso();
    expect((await responder(unidade, pedido.id, somarDias(hoje, 1))).json()).toMatchObject({
      status: 422,
      codigo: 'DATA_NO_FUTURO',
    });
    expect((await responder(unidade, pedido.id, somarDias(hoje, -1))).json()).toMatchObject({
      status: 422,
      codigo: 'DATA_ANTES_DO_PEDIDO',
    });
    expect((await responder(unidade, pedido.id, '18/12/2026')).status).toBe(400);
  });

  it('o pedido de eliminação ainda em andamento não recebe resposta', async () => {
    const unidade = await criarUnidade(app);
    const registrado = await registrar(unidade, {
      tipo: 'eliminacao',
      pessoa: { consultoraId: randomUUID() },
      identidadeConfirmada: true,
    });
    const resposta = await responder(unidade, registrado.json<PedidoDeTitular>().id, hojeNoFuso());
    expect(resposta.status).toBe(409);
    expect(resposta.json()).toMatchObject({ codigo: 'PEDIDO_EM_ANDAMENTO' });
  });

  it('pedido de outra unidade: 404; ID inválido: 400; administradora: 403', async () => {
    const [a, b] = await Promise.all([criarUnidade(app), criarUnidade(app)]);
    const deB = await pedidoDeAcesso(b);
    const resposta = await responder(a, deB.id, hojeNoFuso());
    expect(resposta.status).toBe(404);
    expect(resposta.json()).toMatchObject({ codigo: 'PEDIDO_NAO_ENCONTRADO' });
    expect((await responder(a, 'nao-e-id', hojeNoFuso())).status).toBe(400);
    const { cliente } = await convidarMembro(app, b, 'administrador');
    const daAdministradora = await cliente.post(
      `${ROTA}/${deB.id}/resposta`,
      { respondidoEm: hojeNoFuso() },
      await comToken(cliente),
    );
    expect(daAdministradora.status).toBe(403);
  });
});
