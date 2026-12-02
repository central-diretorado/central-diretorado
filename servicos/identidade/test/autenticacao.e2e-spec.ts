/**
 * Autenticação: superfície do Better Auth, cookies, limite de tentativas e encerramento de sessão.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, criarUnidade, criarUsuario, emailAleatorio, SENHA_PADRAO, subirIdentidade } from './utilitarios.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await subirIdentidade();
});

afterAll(async () => {
  await app?.close();
});

describe('rotas desligadas', () => {
  it('cadastro aberto não existe (contas só por convite)', async () => {
    const resposta = await new Cliente(app).post('/api/auth/sign-up/email', {
      name: 'Intrusa',
      email: emailAleatorio(),
      password: SENHA_PADRAO,
    });
    expect(resposta.status).toBe(404);
  });

  it('criar e excluir unidade não são autoatendimento', async () => {
    const { diretora, unidadeId } = await criarUnidade(app);
    const criar = await diretora.post('/api/auth/organization/create', { name: 'Outra', slug: `outra-${Date.now()}` });
    expect(criar.status).toBe(404);
    const excluir = await diretora.post('/api/auth/organization/delete', { organizationId: unidadeId });
    expect(excluir.status).toBe(404);
  });

  it('pedir redefinição de senha fica desligado enquanto não houver provedor de e-mail', async () => {
    const resposta = await new Cliente(app).post('/api/auth/request-password-reset', { email: emailAleatorio() });
    expect(resposta.status).toBe(404);
  });
});

describe('entrar', () => {
  it('com senha certa cria sessão em cookie HttpOnly e SameSite=Lax; com senha errada, 401', async () => {
    const { email } = await criarUsuario(app, 'Maria');
    const cliente = new Cliente(app);

    const errada = await cliente.entrar(email, 'senha-errada-de-teste');
    expect(errada.status).toBe(401);
    expect(errada.cabecalhos['set-cookie']).toBeUndefined();

    const certa = await cliente.entrar(email);
    expect(certa.status).toBe(200);
    const cookies = ([] as string[]).concat(certa.cabecalhos['set-cookie'] as string | string[]);
    const sessao = cookies.find((c) => c.startsWith('central.session_token='));
    expect(sessao).toBeDefined();
    expect(sessao).toMatch(/HttpOnly/i);
    expect(sessao).toMatch(/SameSite=Lax/i);
    expect(certa.cabecalhos['cache-control']).toBe('no-store');
  });

  it('usuário inexistente recebe a mesma resposta que senha errada (não revela quem tem conta)', async () => {
    const existente = await criarUsuario(app, 'Joana');
    const a = await new Cliente(app).entrar(existente.email, 'senha-errada-de-teste');
    const b = await new Cliente(app).entrar(emailAleatorio(), 'senha-errada-de-teste');
    expect(a.status).toBe(b.status);
    expect(a.json()).toEqual(b.json());
  });

  it('bloqueia a 6ª tentativa no mesmo minuto vinda do mesmo IP de cliente', async () => {
    const { email } = await criarUsuario(app, 'Alvo');
    const atacante = new Cliente(app);
    const statuses: number[] = [];
    for (let tentativa = 0; tentativa < 6; tentativa++) {
      const resposta = await atacante.post('/api/auth/sign-in/email', {
        email,
        password: `chute-${tentativa}-xxxxxxxx`,
      });
      statuses.push(resposta.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});

describe('sessão', () => {
  it('sair revoga a sessão: o mesmo cookie deixa de valer na troca por token de contexto', async () => {
    const { diretora } = await criarUnidade(app);
    const cookieAntigo = diretora.cookie;
    expect((await diretora.post('/interno/contexto')).status).toBe(200);

    const sair = await diretora.post('/api/auth/sign-out', {});
    expect(sair.status).toBe(200);

    const reaproveitado = new Cliente(app);
    reaproveitado.cookie = cookieAntigo;
    expect((await reaproveitado.post('/interno/contexto')).status).toBe(401);
  });

  it('cookie adulterado não vale', async () => {
    const cliente = new Cliente(app);
    cliente.cookie = 'central.session_token=forjado.assinatura';
    const resposta = await cliente.post('/interno/contexto');
    expect(resposta.status).toBe(401);
    expect(resposta.json()).toMatchObject({ codigo: 'NAO_AUTENTICADO' });
  });
});
