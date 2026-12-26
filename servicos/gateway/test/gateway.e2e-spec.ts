/**
 * Gateway isolado (serviços simulados): roteamento, troca de sessão por token, higiene de cabeçalhos,
 * proteções de borda e falhas dos serviços.
 */
import type { LoggerService } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarApp, lerAmbiente } from '../src/app.js';
import { CaminhoInvalido, normalizarCaminho } from '../src/roteamento/encaminhador.js';
import { responderJson, type ServicoSimulado, subirServicoSimulado } from './servicos-simulados.js';

const CHAVE_DO_GATEWAY = 'chave-do-gateway-de-teste-com-32-caracteres!!';
const silencioso: LoggerService = {
  log: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
  verbose: () => {},
  fatal: () => {},
};

let gateway: NestFastifyApplication;
let identidade: ServicoSimulado;
let equipe: ServicoSimulado;
let execucao: ServicoSimulado;
let desenvolvimento: ServicoSimulado;

const RESPOSTA_DO_CONTEXTO = responderJson(200, {
  token: 'token-de-contexto-simulado',
  expiraEm: new Date().toISOString(),
});

beforeAll(async () => {
  identidade = await subirServicoSimulado(RESPOSTA_DO_CONTEXTO);
  equipe = await subirServicoSimulado(
    responderJson(200, { itens: [] }, { 'x-powered-by': 'Express', server: 'interno/1.0' }),
  );
  execucao = await subirServicoSimulado(responderJson(200, { id: 'tarefa-simulada' }));
  desenvolvimento = await subirServicoSimulado(responderJson(200, { id: 'registro-simulado' }));
  gateway = await criarApp(
    lerAmbiente({
      NODE_ENV: 'test',
      IDENTIDADE_URL: identidade.url,
      EQUIPE_URL: equipe.url,
      EXECUCAO_URL: execucao.url,
      DESENVOLVIMENTO_URL: desenvolvimento.url,
      CHAVE_DO_GATEWAY,
      ORIGENS_CONFIAVEIS: 'http://localhost:3000',
      PROXIES_CONFIAVEIS: '127.0.0.1',
      TEMPO_LIMITE_DOS_SERVICOS_MS: '1500',
      LOG_NIVEL: 'error',
    }),
    { logger: silencioso },
  );
  await gateway.init();
  await gateway.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
  await gateway?.close();
  await identidade?.fechar();
  await equipe?.fechar();
  await execucao?.fechar();
  await desenvolvimento?.fechar();
});

beforeEach(() => {
  identidade.recebidas.length = 0;
  equipe.recebidas.length = 0;
  execucao.recebidas.length = 0;
  desenvolvimento.recebidas.length = 0;
  identidade.responder = RESPOSTA_DO_CONTEXTO;
});

const json = (corpo: string) => JSON.parse(corpo) as Record<string, unknown>;

describe('roteamento', () => {
  it('caminho fora da tabela recebe 404 no próprio gateway; rotas internas nunca são expostas', async () => {
    const foraDaTabela = [
      '/api/nao-existe',
      '/interno/contexto',
      '/interno/jwks',
      '/api/consultorasX',
      '/api/tarefasX',
      '/api/agendaX',
      '/api/reativacaoX',
      '/api/cursosX',
      '/api/metasX',
      '/api/trilhasX',
      '/api/clientesX',
      '/api/produtosX',
      '/api/vendasX',
      '/api/roteirosX',
      '/api/titulares',
      '/api/titulares/identidadeX/pedidos',
      '/api/titulares/equipeX/dados',
    ];
    for (const url of foraDaTabela) {
      const r = await gateway.inject({ method: 'GET', url });
      expect(r.statusCode, url).toBe(404);
    }
    expect(identidade.recebidas).toHaveLength(0);
    expect(equipe.recebidas).toHaveLength(0);
    expect(execucao.recebidas).toHaveLength(0);
    expect(desenvolvimento.recebidas).toHaveLength(0);
  });

  it('caminho com barra codificada é recusado; ".." é normalizado ANTES de rotear (gateway e serviço veem o mesmo caminho)', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/consultoras%2F..%2Fauth' })).statusCode).toBe(400);
    await gateway.inject({ method: 'GET', url: '/api/consultoras/../auth/get-session' });
    expect(identidade.recebidas.at(-1)?.url).toBe('/api/auth/get-session');
    expect(equipe.recebidas).toHaveLength(0);
  });

  it('normalizarCaminho: recusa formas ambíguas e nunca aponta para outro host', () => {
    for (const ambigua of ['/api/x%2Fy', '/api/x%2fy', '/api/x%5Cy', '/api/x\\y']) {
      expect(() => normalizarCaminho(ambigua), ambigua).toThrow(CaminhoInvalido);
    }
    expect(normalizarCaminho('/api/consultoras/./1/../2?a=1')).toEqual({
      caminho: '/api/consultoras/2',
      consulta: '?a=1',
    });
    expect(normalizarCaminho('/api/%2e%2e/auth')).toEqual({ caminho: '/auth', consulta: '' });
    expect(() => normalizarCaminho('//site-malicioso.example/api/auth')).toThrow(CaminhoInvalido);
    expect(() => normalizarCaminho('http://site-malicioso.example/api/auth')).toThrow(CaminhoInvalido);
  });

  it('métodos fora da lista recebem 405', async () => {
    expect((await gateway.inject({ method: 'OPTIONS', url: '/api/consultoras' })).statusCode).toBe(405);
  });
});

describe('rotas de autenticação (Better Auth na identidade)', () => {
  it('repassam cookie, origem e a chave do gateway; devolvem todos os Set-Cookie', async () => {
    identidade.responder = responderJson(200, { ok: true }, { 'set-cookie': ['a=1; HttpOnly', 'b=2; HttpOnly'] });
    const r = await gateway.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email?x=1',
      headers: {
        cookie: 'central.session_token=abc',
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      payload: JSON.stringify({ email: 'a@b.c', password: 'x' }),
    });
    expect(r.statusCode).toBe(200);
    expect(r.headers['set-cookie']).toEqual(['a=1; HttpOnly', 'b=2; HttpOnly']);
    const recebida = identidade.recebidas.at(-1)!;
    expect(recebida.url).toBe('/api/auth/sign-in/email?x=1');
    expect(recebida.cabecalhos['x-central-chave-gateway']).toBe(CHAVE_DO_GATEWAY);
    expect(recebida.cabecalhos['cookie']).toBe('central.session_token=abc');
    expect(json(recebida.corpo)).toEqual({ email: 'a@b.c', password: 'x' });
  });

  it('descarta cabeçalhos internos forjados pelo cliente e informa o IP real (via proxy confiável)', async () => {
    await gateway.inject({
      method: 'GET',
      url: '/api/auth/get-session',
      headers: {
        'x-central-chave-gateway': 'forjada',
        'x-central-ip-cliente': '6.6.6.6',
        authorization: 'Bearer forjado',
        'x-forwarded-for': '203.0.113.7',
        'x-request-id': 'forjado',
      },
    });
    const recebida = identidade.recebidas.at(-1)!;
    expect(recebida.cabecalhos['x-central-chave-gateway']).toBe(CHAVE_DO_GATEWAY);
    expect(recebida.cabecalhos['x-central-ip-cliente']).toBe('203.0.113.7');
    expect(recebida.cabecalhos['authorization']).toBeUndefined();
    expect(recebida.cabecalhos['x-request-id']).not.toBe('forjado');
    expect(recebida.cabecalhos['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('rotas protegidas (serviço de equipe)', () => {
  it('sem cookie: 401 no gateway, sem chamar ninguém', async () => {
    const r = await gateway.inject({ method: 'GET', url: '/api/consultoras' });
    expect(r.statusCode).toBe(401);
    expect(json(r.body)).toMatchObject({ codigo: 'NAO_AUTENTICADO' });
    expect(identidade.recebidas).toHaveLength(0);
    expect(equipe.recebidas).toHaveLength(0);
  });

  it('com cookie: troca por token na identidade e envia SÓ o token ao serviço (cookie não vaza)', async () => {
    const r = await gateway.inject({
      method: 'GET',
      url: '/api/consultoras?busca=ana',
      headers: { cookie: 'central.session_token=abc', authorization: 'Bearer forjado-pelo-cliente' },
    });
    expect(r.statusCode).toBe(200);
    const troca = identidade.recebidas.at(-1)!;
    expect(troca.metodo).toBe('POST');
    expect(troca.url).toBe('/interno/contexto');
    expect(troca.cabecalhos['cookie']).toBe('central.session_token=abc');
    const recebida = equipe.recebidas.at(-1)!;
    expect(recebida.url).toBe('/api/consultoras?busca=ana');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(recebida.cabecalhos['x-central-chave-gateway']).toBeUndefined();
  });

  it('potenciais também são da equipe, como rota protegida', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/potenciais' })).statusCode).toBe(401);
    const r = await gateway.inject({
      method: 'POST',
      url: '/api/potenciais/1/conversao',
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      payload: '{"modo":"criar"}',
    });
    expect(r.statusCode).toBe(200);
    const recebida = equipe.recebidas.at(-1)!;
    expect(recebida.url).toBe('/api/potenciais/1/conversao');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
  });

  it('reativação também é da equipe, como rota protegida, inclusive o PUT da configuração', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/reativacao/base' })).statusCode).toBe(401);
    const r = await gateway.inject({
      method: 'PUT',
      url: '/api/reativacao/configuracao',
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      payload: '{"statusElegiveis":["P1"],"statusAtivos":["A1"]}',
    });
    expect(r.statusCode).toBe(200);
    const recebida = equipe.recebidas.at(-1)!;
    expect(recebida.metodo).toBe('PUT');
    expect(recebida.url).toBe('/api/reativacao/configuracao');
    expect(recebida.corpo).toBe('{"statusElegiveis":["P1"],"statusAtivos":["A1"]}');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();

    // PUT também é escrita: vindo de outro site, a proteção contra CSRF recusa antes de chegar à equipe.
    const recebidasAntes = equipe.recebidas.length;
    const deOutroSite = await gateway.inject({
      method: 'PUT',
      url: '/api/reativacao/configuracao',
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'https://site-malicioso.example',
      },
      payload: '{"statusElegiveis":[],"statusAtivos":[]}',
    });
    expect(deOutroSite.statusCode).toBe(403);
    expect(equipe.recebidas).toHaveLength(recebidasAntes);
  });

  it('tarefas vão para o serviço de execução (e só para ele), como rota protegida', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/tarefas' })).statusCode).toBe(401);
    const r = await gateway.inject({
      method: 'POST',
      url: '/api/tarefas/1/conclusao',
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      payload: '{"resultado":"Pedido enviado"}',
    });
    expect(r.statusCode).toBe(200);
    const recebida = execucao.recebidas.at(-1)!;
    expect(recebida.url).toBe('/api/tarefas/1/conclusao');
    expect(recebida.corpo).toBe('{"resultado":"Pedido enviado"}');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(recebida.cabecalhos['x-central-chave-gateway']).toBeUndefined();
    expect(equipe.recebidas).toHaveLength(0);
  });

  it('a agenda também vai para o serviço de execução, como rota protegida', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/agenda' })).statusCode).toBe(401);
    const r = await gateway.inject({
      method: 'GET',
      url: '/api/agenda?de=2026-12-01&ate=2026-12-31',
      headers: { cookie: 'central.session_token=abc' },
    });
    expect(r.statusCode).toBe(200);
    const recebida = execucao.recebidas.at(-1)!;
    expect(recebida.url).toBe('/api/agenda?de=2026-12-01&ate=2026-12-31');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(equipe.recebidas).toHaveLength(0);
  });

  it('a Universidade MK vai para o serviço de desenvolvimento (e só para ele), como rota protegida', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/cursos' })).statusCode).toBe(401);
    const r = await gateway.inject({
      method: 'PUT',
      url: '/api/cursos/1/registros/2',
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      payload: '{"status":"concluido"}',
    });
    expect(r.statusCode).toBe(200);
    const recebida = desenvolvimento.recebidas.at(-1)!;
    expect(recebida.url).toBe('/api/cursos/1/registros/2');
    expect(recebida.corpo).toBe('{"status":"concluido"}');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(recebida.cabecalhos['x-central-chave-gateway']).toBeUndefined();
    expect(equipe.recebidas).toHaveLength(0);
    expect(execucao.recebidas).toHaveLength(0);
  });

  it('as metas vão para o serviço de desenvolvimento (e só para ele), como rota protegida', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/metas' })).statusCode).toBe(401);
    const r = await gateway.inject({
      method: 'POST',
      url: '/api/metas/2026-11/fechamento',
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      payload: '{"inicios":3,"ativas":20,"a3":4}',
    });
    expect(r.statusCode).toBe(200);
    const recebida = desenvolvimento.recebidas.at(-1)!;
    expect(recebida.url).toBe('/api/metas/2026-11/fechamento');
    expect(recebida.corpo).toBe('{"inicios":3,"ativas":20,"a3":4}');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(equipe.recebidas).toHaveLength(0);
    expect(execucao.recebidas).toHaveLength(0);
  });

  it('as trilhas e os planos vão para o serviço de desenvolvimento, como rota protegida', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/trilhas' })).statusCode).toBe(401);
    const url =
      '/api/trilhas/planos/0190a7c4-0000-7000-8000-000000000001/etapas/0190a7c4-0000-7000-8000-000000000002/registro';
    const r = await gateway.inject({
      method: 'PUT',
      url,
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      payload: '{"assistidoEm":"2026-12-01"}',
    });
    expect(r.statusCode).toBe(200);
    const recebida = desenvolvimento.recebidas.at(-1)!;
    expect(recebida.url).toBe(url);
    expect(recebida.metodo).toBe('PUT');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(equipe.recebidas).toHaveLength(0);
    expect(execucao.recebidas).toHaveLength(0);
  });

  it('a exportação de titulares vai para cada serviço pelo próprio prefixo, como rota protegida', async () => {
    const consulta = '?consultoraId=0190a7c4-0000-7000-8000-000000000001';
    const servicos = { equipe, execucao, desenvolvimento };
    for (const [nome, servico] of Object.entries(servicos)) {
      const url = `/api/titulares/${nome}/dados${consulta}`;
      expect((await gateway.inject({ method: 'GET', url })).statusCode, url).toBe(401);
      const r = await gateway.inject({ method: 'GET', url, headers: { cookie: 'central.session_token=abc' } });
      expect(r.statusCode, url).toBe(200);
      const recebida = servico.recebidas.at(-1)!;
      expect(recebida.url).toBe(url);
      expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
      expect(recebida.cabecalhos['cookie']).toBeUndefined();
    }
    expect(equipe.recebidas).toHaveLength(1);
    expect(execucao.recebidas).toHaveLength(1);
    expect(desenvolvimento.recebidas).toHaveLength(1);
  });

  it('as clientes vão para o serviço de execução (e só para ele), como rota protegida', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/clientes' })).statusCode).toBe(401);
    const url = '/api/clientes/0190a7c4-0000-7000-8000-000000000001/consentimentos';
    const r = await gateway.inject({
      method: 'POST',
      url,
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      payload: '{"consente":true,"data":"2026-12-09","canal":"whatsapp"}',
    });
    expect(r.statusCode).toBe(200);
    const recebida = execucao.recebidas.at(-1)!;
    expect(recebida.url).toBe(url);
    expect(recebida.corpo).toBe('{"consente":true,"data":"2026-12-09","canal":"whatsapp"}');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(equipe.recebidas).toHaveLength(0);
    expect(desenvolvimento.recebidas).toHaveLength(0);
  });

  it('produtos e vendas vão para o serviço de execução (e só para ele), como rotas protegidas', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/produtos' })).statusCode).toBe(401);
    expect((await gateway.inject({ method: 'GET', url: '/api/vendas/resumo?mes=2026-12' })).statusCode).toBe(401);
    const antes = execucao.recebidas.length;
    const sessao = { cookie: 'central.session_token=abc' };
    expect(
      (await gateway.inject({ method: 'GET', url: '/api/produtos?busca=batom', headers: sessao })).statusCode,
    ).toBe(200);
    const url = '/api/vendas/0190a7c4-0000-7000-8000-000000000001/recebimentos';
    const r = await gateway.inject({
      method: 'POST',
      url,
      headers: { ...sessao, 'content-type': 'application/json', origin: 'http://localhost:3000' },
      payload: '{"data":"2026-12-10","valorEmCentavos":4990}',
    });
    expect(r.statusCode).toBe(200);
    expect(execucao.recebidas.slice(antes).map((recebida) => recebida.url)).toEqual(['/api/produtos?busca=batom', url]);
    const recebida = execucao.recebidas.at(-1)!;
    expect(recebida.corpo).toBe('{"data":"2026-12-10","valorEmCentavos":4990}');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(equipe.recebidas).toHaveLength(0);
    expect(desenvolvimento.recebidas).toHaveLength(0);
  });

  it('o passo a passo (roteiros e aplicações) vai para o serviço de execução, como rota protegida', async () => {
    expect((await gateway.inject({ method: 'GET', url: '/api/roteiros' })).statusCode).toBe(401);
    const antes = execucao.recebidas.length;
    const url = '/api/roteiros/0190a7c4-0000-7000-8000-000000000001/aplicacoes';
    const r = await gateway.inject({
      method: 'POST',
      url,
      headers: {
        cookie: 'central.session_token=abc',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      payload: '{"vinculo":null}',
    });
    expect(r.statusCode).toBe(200);
    expect(execucao.recebidas.slice(antes).map((recebida) => recebida.url)).toEqual([url]);
    const recebida = execucao.recebidas.at(-1)!;
    expect(recebida.corpo).toBe('{"vinculo":null}');
    expect(recebida.cabecalhos['authorization']).toBe('Bearer token-de-contexto-simulado');
    expect(recebida.cabecalhos['cookie']).toBeUndefined();
    expect(equipe.recebidas).toHaveLength(0);
    expect(desenvolvimento.recebidas).toHaveLength(0);
  });

  it('decisão da identidade é repassada (ex.: unidade não selecionada) e o serviço não é chamado', async () => {
    identidade.responder = responderJson(403, {
      codigo: 'UNIDADE_NAO_SELECIONADA',
      detail: 'Selecione uma unidade para continuar.',
    });
    const r = await gateway.inject({ method: 'GET', url: '/api/consultoras', headers: { cookie: 'x=1' } });
    expect(r.statusCode).toBe(403);
    expect(json(r.body)).toMatchObject({ codigo: 'UNIDADE_NAO_SELECIONADA' });
    expect(equipe.recebidas).toHaveLength(0);
  });

  it('cabeçalhos internos do serviço não vazam; o gateway põe os próprios cabeçalhos de segurança', async () => {
    const r = await gateway.inject({ method: 'GET', url: '/api/consultoras', headers: { cookie: 'x=1' } });
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['server']).toBeUndefined();
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['cache-control']).toBe('no-store');
  });
});

describe('falhas dos serviços', () => {
  it('serviço fora do ar: 503 em problem+json, sem detalhes internos', async () => {
    const fora = await subirServicoSimulado(responderJson(200, {}));
    await fora.fechar();
    const app = await criarApp(
      lerAmbiente({
        NODE_ENV: 'test',
        IDENTIDADE_URL: identidade.url,
        EQUIPE_URL: fora.url,
        EXECUCAO_URL: execucao.url,
        DESENVOLVIMENTO_URL: desenvolvimento.url,
        CHAVE_DO_GATEWAY,
        ORIGENS_CONFIAVEIS: 'http://localhost:3000',
        LOG_NIVEL: 'error',
      }),
      { logger: silencioso },
    );
    await app.init();
    try {
      const r = await app.inject({ method: 'GET', url: '/api/consultoras', headers: { cookie: 'x=1' } });
      expect(r.statusCode).toBe(503);
      expect(json(r.body)).toMatchObject({ codigo: 'SERVICO_INDISPONIVEL' });
      expect(r.body).not.toMatch(/127\.0\.0\.1|ECONNREFUSED/);
      expect((await app.inject({ method: 'GET', url: '/api/saude/pronto' })).statusCode).toBe(503);
    } finally {
      await app.close();
    }
  });

  it('serviço lento: 504 depois do tempo limite', async () => {
    equipe.responder = () => {
      // nunca responde
    };
    try {
      const r = await gateway.inject({ method: 'GET', url: '/api/consultoras', headers: { cookie: 'x=1' } });
      expect(r.statusCode).toBe(504);
    } finally {
      equipe.responder = responderJson(200, { itens: [] });
    }
  });
});

describe('proteções de borda', () => {
  it.each([
    ['navegador atual (Sec-Fetch-Site)', { 'sec-fetch-site': 'cross-site' }],
    ['navegador antigo (só Origin)', {}],
  ])('CSRF: POST vindo de outro site é recusado antes de chegar aos serviços — %s', async (_caso, extras) => {
    const r = await gateway.inject({
      method: 'POST',
      url: '/api/consultoras',
      headers: {
        cookie: 'x=1',
        origin: 'https://site-malicioso.example',
        'content-type': 'application/json',
        ...extras,
      },
      payload: '{"nome":"Ataque"}',
    });
    expect(r.statusCode).toBe(403);
    // Se o Nest mudar o texto da recusa, o codigo próprio some e este teste acusa (ver filtro-de-erros.ts).
    expect(r.json()).toMatchObject({
      codigo: 'ORIGEM_RECUSADA',
      detail: 'Requisição de outra origem recusada. Acesse o sistema pelo endereço oficial.',
    });
    expect(equipe.recebidas).toHaveLength(0);
  });

  it('só JSON, até 100 KB', async () => {
    const texto = await gateway.inject({
      method: 'POST',
      url: '/api/consultoras',
      headers: { 'content-type': 'text/plain' },
      payload: 'x',
    });
    expect(texto.statusCode).toBe(415);
    const grande = await gateway.inject({
      method: 'POST',
      url: '/api/consultoras',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ nome: 'x'.repeat(110 * 1024) }),
    });
    expect(grande.statusCode).toBe(413);
    expect(equipe.recebidas).toHaveLength(0);
  });

  it('limite de requisições por IP do cliente', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 302; i++) {
      const r = await gateway.inject({
        method: 'GET',
        url: '/api/nao-existe',
        headers: { 'x-forwarded-for': '198.51.100.9' },
      });
      statuses.push(r.statusCode);
    }
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
    // Outro cliente (outro IP) não é afetado.
    const outro = await gateway.inject({
      method: 'GET',
      url: '/api/nao-existe',
      headers: { 'x-forwarded-for': '198.51.100.10' },
    });
    expect(outro.statusCode).toBe(404);
  });
});
