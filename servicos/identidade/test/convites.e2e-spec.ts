/**
 * Convites: única porta de entrada de novas contas.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { invitation, member, user } from '../src/acesso/acesso.schema.js';
import {
  bancoDaApp,
  Cliente,
  convidarMembro,
  criarUnidade,
  emailAleatorio,
  SENHA_PADRAO,
  subirIdentidade,
} from './utilitarios.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await subirIdentidade();
});

afterAll(async () => {
  await app?.close();
});

async function criarConvite(papel = 'consultora') {
  const unidade = await criarUnidade(app);
  const email = emailAleatorio();
  const resposta = await unidade.diretora.post('/api/auth/organization/invite-member', {
    email,
    role: papel,
    organizationId: unidade.unidadeId,
  });
  expect(resposta.status).toBe(200);
  return { unidade, email, conviteId: resposta.json<{ id: string }>().id };
}

describe('cadastro por convite', () => {
  it('fluxo completo: convite -> cadastro -> login -> aceite, com o papel do convite', async () => {
    const unidade = await criarUnidade(app);
    const { email } = await convidarMembro(app, unidade, 'administrador', 'Ana Admin');

    const db = bancoDaApp(app);
    const [conta] = await db.select().from(user).where(eq(user.email, email));
    expect(conta?.emailVerified).toBe(true);
    expect(conta?.name).toBe('Ana Admin');
    const [vinculo] = await db
      .select()
      .from(member)
      .where(and(eq(member.userId, conta!.id), eq(member.organizationId, unidade.unidadeId)));
    expect(vinculo?.role).toBe('administrador');
  });

  it('o e-mail da conta é sempre o do convite (campo extra no corpo é recusado)', async () => {
    const { conviteId } = await criarConvite();
    const resposta = await new Cliente(app).post(`/api/convites/${conviteId}/cadastro`, {
      nome: 'Pessoa',
      senha: SENHA_PADRAO,
      email: 'outra@exemplo.test',
    });
    expect(resposta.status).toBe(400);
    expect(resposta.json()).toMatchObject({ codigo: 'VALIDACAO' });
  });

  it('senha curta é recusada com mensagem por campo', async () => {
    const { conviteId } = await criarConvite();
    const resposta = await new Cliente(app).post(`/api/convites/${conviteId}/cadastro`, {
      nome: 'Pessoa',
      senha: 'curta',
    });
    expect(resposta.status).toBe(400);
    expect(resposta.json<{ erros: { campo: string }[] }>().erros[0]?.campo).toBe('senha');
  });

  it('convite inexistente, malformado, expirado ou cancelado não cria conta', async () => {
    const cliente = new Cliente(app);
    const inexistente = await cliente.post(`/api/convites/${randomUUID()}/cadastro`, {
      nome: 'Pessoa',
      senha: SENHA_PADRAO,
    });
    expect(inexistente.status).toBe(404);
    expect(inexistente.json()).toMatchObject({ codigo: 'CONVITE_INVALIDO' });

    const malformado = await cliente.post('/api/convites/abc/cadastro', { nome: 'Pessoa', senha: SENHA_PADRAO });
    expect(malformado.status).toBe(400);

    const expirado = await criarConvite();
    await bancoDaApp(app)
      .update(invitation)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invitation.id, expirado.conviteId));
    const respostaExpirado = await cliente.post(`/api/convites/${expirado.conviteId}/cadastro`, {
      nome: 'Pessoa',
      senha: SENHA_PADRAO,
    });
    expect(respostaExpirado.status).toBe(404);

    const cancelado = await criarConvite();
    const cancelar = await cancelado.unidade.diretora.post('/api/auth/organization/cancel-invitation', {
      invitationId: cancelado.conviteId,
    });
    expect(cancelar.status).toBe(200);
    const respostaCancelado = await cliente.post(`/api/convites/${cancelado.conviteId}/cadastro`, {
      nome: 'Pessoa',
      senha: SENHA_PADRAO,
    });
    expect(respostaCancelado.status).toBe(404);
  });

  it('usar o mesmo convite duas vezes não cria segunda conta', async () => {
    const { conviteId } = await criarConvite();
    const cliente = new Cliente(app);
    const primeira = await cliente.post(`/api/convites/${conviteId}/cadastro`, { nome: 'Pessoa', senha: SENHA_PADRAO });
    expect(primeira.status).toBe(201);
    const segunda = await cliente.post(`/api/convites/${conviteId}/cadastro`, { nome: 'Outra', senha: SENHA_PADRAO });
    expect(segunda.status).toBe(409);
    expect(segunda.json()).toMatchObject({ codigo: 'CONTA_EXISTENTE' });
  });

  it('limita tentativas de cadastro por IP', async () => {
    const cliente = new Cliente(app);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push(
        (await cliente.post(`/api/convites/${randomUUID()}/cadastro`, { nome: 'Pessoa', senha: SENHA_PADRAO })).status,
      );
    }
    expect(statuses.slice(0, 5).every((s) => s === 404)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});

describe('quem pode convidar', () => {
  it('consultora não convida ninguém', async () => {
    const unidade = await criarUnidade(app);
    const { cliente } = await convidarMembro(app, unidade, 'consultora');
    const resposta = await cliente.post('/api/auth/organization/invite-member', {
      email: emailAleatorio(),
      role: 'consultora',
      organizationId: unidade.unidadeId,
    });
    expect(resposta.status).toBe(403);
  });

  it('administrador convida consultoras, mas não pode criar outra diretora', async () => {
    const unidade = await criarUnidade(app);
    const { cliente } = await convidarMembro(app, unidade, 'administrador');
    const consultora = await cliente.post('/api/auth/organization/invite-member', {
      email: emailAleatorio(),
      role: 'consultora',
      organizationId: unidade.unidadeId,
    });
    expect(consultora.status).toBe(200);
    const diretora = await cliente.post('/api/auth/organization/invite-member', {
      email: emailAleatorio(),
      role: 'diretora',
      organizationId: unidade.unidadeId,
    });
    expect(diretora.status).toBe(403);
  });
});
