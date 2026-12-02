/**
 * Script de criação de unidade: cria diretora + unidade e um link para ela definir a senha.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarUnidadeComDiretora, gerarSlug } from '../src/scripts/criar-unidade.js';
import { ambienteDeTeste, bancoDaApp, Cliente, emailAleatorio, subirIdentidade } from './utilitarios.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await subirIdentidade();
});

afterAll(async () => {
  await app?.close();
});

describe('criar unidade pelo script', () => {
  it('a diretora define a própria senha pelo link e entra já na unidade', async () => {
    const email = emailAleatorio('diretora');
    const resultado = await criarUnidadeComDiretora(ambienteDeTeste(), bancoDaApp(app), {
      unidade: 'Unidade DEQ',
      email,
      nome: 'Diretora DEQ',
    });
    expect(resultado.unidadeId).toBeDefined();
    const link = new URL(resultado.linkParaDefinirSenha);
    expect(link.pathname).toBe('/definir-senha');
    const token = link.searchParams.get('token');
    expect(token).toBeTruthy();

    const cliente = new Cliente(app);
    // A senha aleatória criada pelo script não é conhecida por ninguém: não dá para entrar antes de definir.
    expect((await cliente.entrar(email, 'qualquer-senha-chutada')).status).toBe(401);

    const definir = await cliente.post('/api/auth/reset-password', { newPassword: 'minha-senha-nova-e-longa', token });
    expect(definir.status).toBe(200);
    // O link é de uso único.
    const reutilizar = await cliente.post('/api/auth/reset-password', { newPassword: 'outra-senha-nova-longa', token });
    expect(reutilizar.status).toBe(400);

    expect((await cliente.entrar(email, 'minha-senha-nova-e-longa')).status).toBe(200);
    expect((await cliente.post('/interno/contexto')).status).toBe(200);
  });

  it('gera slug legível a partir do nome', () => {
    expect(gerarSlug('Unidade São João & Cia')).toBe('unidade-sao-joao-cia');
  });
});
