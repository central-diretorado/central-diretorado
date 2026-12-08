/**
 * O serviço de desenvolvimento NÃO confia na rede: sem token de contexto válido, nada é atendido.
 * E toda rota declara sua regra de acesso.
 */
import { randomUUID } from 'node:crypto';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  CHAVE_PERMISSAO,
  CHAVE_PUBLICO,
  emitirTokenDeContexto,
  gerarChavePrivadaDeContexto,
} from '@central/nucleo/acesso';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHAVE_DE_TESTE, novoContexto, subirDesenvolvimento } from './utilitarios.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await subirDesenvolvimento();
});

afterAll(async () => {
  await app?.close();
});

const chamar = (autorizacao?: string) =>
  app.inject({ method: 'GET', url: '/api/cursos', headers: autorizacao ? { authorization: autorizacao } : {} });

describe('token de contexto obrigatório', () => {
  it('sem token, com lixo, com token de outra chave ou esquema errado: 401', async () => {
    expect((await chamar()).statusCode).toBe(401);
    expect((await chamar('Bearer abc.def.ghi')).statusCode).toBe(401);
    const forjado = await emitirTokenDeContexto(gerarChavePrivadaDeContexto('teste'), novoContexto('diretora'));
    expect((await chamar(`Bearer ${forjado}`)).statusCode).toBe(401);
    const valido = await emitirTokenDeContexto(CHAVE_DE_TESTE, novoContexto('diretora'));
    expect((await chamar(`Basic ${valido}`)).statusCode).toBe(401);
    expect((await chamar(`Bearer ${valido}`)).statusCode).toBe(200);
  });

  it('cabeçalhos de unidade ou usuário enviados pelo cliente são ignorados (só vale o token)', async () => {
    const token = await emitirTokenDeContexto(CHAVE_DE_TESTE, novoContexto('diretora'));
    const resposta = await app.inject({
      method: 'POST',
      url: '/api/cursos',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-unidade-id': randomUUID() },
      payload: JSON.stringify({ titulo: 'Cabeçalho ignorado', categoria: 'digital' }),
    });
    expect(resposta.statusCode).toBe(201);
  });

  it('saúde responde sem token (para o orquestrador)', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/saude' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/saude/pronto' })).statusCode).toBe(200);
  });
});

describe('toda rota declara sua regra de acesso', () => {
  it('cada rota tem @Publico ou @ExigePermissao, e as públicas são só as de saúde', () => {
    const reflector = app.get(Reflector);
    const leitor = new MetadataScanner();
    const semRegra: string[] = [];
    const publicas: string[] = [];
    for (const modulo of app.get(ModulesContainer).values()) {
      for (const wrapper of modulo.controllers.values()) {
        const instancia = wrapper.instance as object | undefined;
        if (!instancia) continue;
        const prototipo = Object.getPrototypeOf(instancia) as Record<string, (...a: unknown[]) => unknown>;
        for (const nome of leitor.getAllMethodNames(prototipo)) {
          const metodo = prototipo[nome]!;
          if (Reflect.getMetadata(PATH_METADATA, metodo) === undefined) continue;
          const rotulo = `${RequestMethod[Reflect.getMetadata(METHOD_METADATA, metodo) as number]} ${instancia.constructor.name}.${nome}`;
          if (reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, [metodo, instancia.constructor]))
            publicas.push(rotulo);
          else if (!reflector.getAllAndOverride(CHAVE_PERMISSAO, [metodo, instancia.constructor]))
            semRegra.push(rotulo);
        }
      }
    }
    expect(semRegra).toEqual([]);
    expect(publicas.sort()).toEqual(['GET SaudeController.pronto', 'GET SaudeController.vivo']);
  });
});
