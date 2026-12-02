/**
 * Troca de sessão por TOKEN DE CONTEXTO, chave pública (JWKS) e a regra "só o gateway chama a identidade".
 */
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { CHAVE_PUBLICO, verificadorPorJwksLocal } from '@central/nucleo/acesso';
import type { JSONWebKeySet } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authDaApp, Cliente, convidarMembro, criarUnidade, criarUsuario, subirIdentidade } from './utilitarios.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await subirIdentidade();
});

afterAll(async () => {
  await app?.close();
});

async function verificadorDaIdentidade() {
  const jwks = (await new Cliente(app, false).get('/interno/jwks')).json<JSONWebKeySet>();
  return verificadorPorJwksLocal(jwks);
}

describe('token de contexto', () => {
  it('a sessão vira um token assinado com usuário, unidade, papel e nome, verificável pela chave pública', async () => {
    const { diretora, unidadeId, diretoraId } = await criarUnidade(app);
    const resposta = await diretora.post('/interno/contexto');
    expect(resposta.status).toBe(200);
    expect(resposta.cabecalhos['cache-control']).toBe('no-store');
    const { token } = resposta.json<{ token: string }>();
    const contexto = await (await verificadorDaIdentidade())(token);
    expect(contexto).toMatchObject({ usuarioId: diretoraId, unidadeId, papel: 'diretora', nome: 'Diretora Teste' });
  });

  it('a chave publicada é só a pública (sem a parte privada "d")', async () => {
    const jwks = (await new Cliente(app, false).get('/interno/jwks')).json<JSONWebKeySet>();
    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]).not.toHaveProperty('d');
    expect(jwks.keys[0]).toMatchObject({ kty: 'OKP', crv: 'Ed25519', alg: 'EdDSA', use: 'sig' });
  });

  it('sem sessão: 401; sem unidade escolhida: 403 UNIDADE_NAO_SELECIONADA', async () => {
    expect((await new Cliente(app).post('/interno/contexto')).status).toBe(401);
    const semUnidade = await criarUsuario(app, 'Sem unidade');
    const cliente = new Cliente(app);
    await cliente.entrar(semUnidade.email);
    const resposta = await cliente.post('/interno/contexto');
    expect(resposta.status).toBe(403);
    expect(resposta.json()).toMatchObject({ codigo: 'UNIDADE_NAO_SELECIONADA' });
  });

  it('quem é removido da unidade não consegue mais token, mesmo com a sessão aberta', async () => {
    const unidade = await criarUnidade(app);
    const { cliente, email } = await convidarMembro(app, unidade, 'administrador');
    expect((await cliente.post('/interno/contexto')).status).toBe(200);
    const remover = await unidade.diretora.post('/api/auth/organization/remove-member', {
      memberIdOrEmail: email,
      organizationId: unidade.unidadeId,
    });
    expect(remover.status).toBe(200);
    const depois = await cliente.post('/interno/contexto');
    expect(depois.status).toBe(403);
    expect(depois.json()).toMatchObject({ codigo: 'SEM_ACESSO_A_UNIDADE' });
  });

  it('o token reflete o papel do membro na unidade (consultora)', async () => {
    const unidade = await criarUnidade(app);
    const { cliente } = await convidarMembro(app, unidade, 'consultora');
    const { token } = (await cliente.post('/interno/contexto')).json<{ token: string }>();
    expect((await (await verificadorDaIdentidade())(token)).papel).toBe('consultora');
  });

  it('quem pertence a duas unidades recebe o token da unidade ativa', async () => {
    const [a, b] = [await criarUnidade(app), await criarUnidade(app)];
    const pessoa = await criarUsuario(app, 'Duas unidades');
    for (const unidade of [a, b]) {
      await authDaApp(app).api.addMember({
        body: { userId: pessoa.id, organizationId: unidade.unidadeId, role: 'administrador' },
      });
    }
    const cliente = new Cliente(app);
    await cliente.entrar(pessoa.email);
    expect((await cliente.post('/interno/contexto')).status).toBe(403);
    expect((await cliente.post('/api/auth/organization/set-active', { organizationId: b.unidadeId })).status).toBe(200);
    const { token } = (await cliente.post('/interno/contexto')).json<{ token: string }>();
    expect((await (await verificadorDaIdentidade())(token)).unidadeId).toBe(b.unidadeId);
  });
});

describe('só o gateway chama a identidade', () => {
  it('sem a chave do gateway (ou com chave errada), login, convites e troca de token são negados', async () => {
    const { diretoraEmail } = await criarUnidade(app);
    const semChave = new Cliente(app, false);
    expect((await semChave.entrar(diretoraEmail)).status).toBe(403);
    expect((await semChave.post('/interno/contexto')).status).toBe(403);
    const chaveErrada = await semChave.post(
      '/api/auth/sign-in/email',
      { email: diretoraEmail, password: 'x' },
      {
        'x-central-chave-gateway': 'chave-errada-chave-errada-chave-errada',
      },
    );
    expect(chaveErrada.status).toBe(403);
    expect(chaveErrada.json()).toMatchObject({ codigo: 'CHAMADA_NAO_AUTORIZADA' });
  });

  it('saúde e chave pública respondem sem a chave do gateway', async () => {
    const semChave = new Cliente(app, false);
    expect((await semChave.get('/api/saude')).status).toBe(200);
    expect((await semChave.get('/api/saude/pronto')).status).toBe(200);
    expect((await semChave.get('/interno/jwks')).status).toBe(200);
  });

  it('rotas que dispensam a chave do gateway são exatamente estas (incluir outra exige revisão)', () => {
    const reflector = app.get(Reflector);
    const leitor = new MetadataScanner();
    const publicas: string[] = [];
    for (const modulo of app.get(ModulesContainer).values()) {
      for (const wrapper of modulo.controllers.values()) {
        const instancia = wrapper.instance as object | undefined;
        if (!instancia) continue;
        const prototipo = Object.getPrototypeOf(instancia) as Record<string, (...a: unknown[]) => unknown>;
        for (const nome of leitor.getAllMethodNames(prototipo)) {
          const metodo = prototipo[nome]!;
          if (Reflect.getMetadata(PATH_METADATA, metodo) === undefined) continue;
          if (reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, [metodo, instancia.constructor])) {
            publicas.push(
              `${RequestMethod[Reflect.getMetadata(METHOD_METADATA, metodo) as number]} ${instancia.constructor.name}.${nome}`,
            );
          }
        }
      }
    }
    expect(publicas.sort()).toEqual([
      'GET ContextoController.jwks',
      'GET SaudeController.pronto',
      'GET SaudeController.vivo',
    ]);
  });
});
