/**
 * Montagem HTTP padrão de TODOS os serviços (gateway e serviços internos), para que as mesmas
 * proteções valham em todo lugar. Explicação de cada uma: docs/seguranca/controles.md.
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { type DynamicModule, Logger, type LoggerService, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

/** Corpo máximo aceito (JSON de formulários). Importações de arquivo terão rota e limite próprios. */
export const LIMITE_DO_CORPO_EM_BYTES = 100 * 1024;

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OpcoesHttp {
  /** IPs/CIDRs cujo X-Forwarded-For é confiável (proxy reverso na frente do gateway). Vazio = ninguém. */
  proxiesConfiaveis: string[];
  /**
   * Origens que podem mandar requisições que alteram dados a partir do navegador (CSRF).
   * Gateway: a URL pública da web. Serviços internos: as mesmas (defesa em profundidade).
   */
  origensConfiaveis: string[];
  emProducao: boolean;
  /**
   * Serviços internos aceitam o x-request-id do GATEWAY (se for um UUID) para correlacionar os logs
   * de uma mesma requisição entre serviços. O gateway NUNCA aceita o do cliente.
   */
  aceitarIdDeRequisicaoRecebido: boolean;
  logger: LoggerService;
}

/** Cria a aplicação Nest + Fastify com as opções de baixo nível seguras. */
export async function criarAplicacaoHttp(
  modulo: Type<unknown> | DynamicModule,
  opcoes: OpcoesHttp,
): Promise<NestFastifyApplication> {
  const adaptador = new FastifyAdapter({
    // Só confiamos em X-Forwarded-For vindo dos proxies listados; senão o IP é o da conexão.
    // (Um número de "saltos" aqui faria o Fastify não confiar em ninguém: ver docs do Nest 12.)
    trustProxy: opcoes.proxiesConfiaveis.length > 0 ? opcoes.proxiesConfiaveis : false,
    bodyLimit: LIMITE_DO_CORPO_EM_BYTES,
    genReqId: (requisicao: IncomingMessage) => {
      const recebido = requisicao.headers['x-request-id'];
      if (opcoes.aceitarIdDeRequisicaoRecebido && typeof recebido === 'string' && FORMATO_UUID.test(recebido)) {
        return recebido;
      }
      return randomUUID();
    },
    requestIdHeader: false,
    // Sem o logger do Fastify: usamos só o do Nest (um formato, com mascaramento de campos sensíveis).
    logger: false,
    routerOptions: { maxParamLength: 100 },
  });

  const app = await NestFactory.create<NestFastifyApplication>(modulo, adaptador, {
    logger: opcoes.logger,
    // Sem os parsers extras do Nest: só JSON é aceito. Formulário HTML (urlencoded) e texto puro
    // são os formatos usados em ataques CSRF "simples"; aqui eles recebem 415.
    bodyParser: false,
    abortOnError: false,
  });
  const fastify = app.getHttpAdapter().getInstance();
  fastify.removeContentTypeParser('text/plain');

  app.setGlobalPrefix('api', { exclude: ['interno/{*caminho}'] });

  // Cabeçalhos de segurança (equivalentes ao helmet 8, nativos do Nest 12). Respostas da API são JSON,
  // então a CSP é a mais restritiva possível: nada pode ser carregado, embutido ou enquadrado.
  app.useSecurityHeaders({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'none'"],
        'frame-ancestors': ["'none'"],
        'base-uri': ["'none'"],
        'form-action': ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    xFrameOptions: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: opcoes.emProducao ? { maxAge: 63_072_000, includeSubDomains: true } : false,
  });

  // CSRF por Fetch Metadata/Origin: navegador de outro site não consegue disparar POST/PATCH.
  // Clientes sem navegador (app, servidor da web, gateway) não enviam esses cabeçalhos e passam.
  app.enableCsrfProtection({ trustedOrigins: opcoes.origensConfiaveis.filter((o) => /^https?:\/\//.test(o)) });

  // CORS não é habilitado de propósito: o navegador fala com a API pelo MESMO domínio da web.
  app.enableShutdownHooks();

  const logHttp = new Logger('HTTP');
  fastify.addHook('onSend', async (requisicao, resposta, carga) => {
    void resposta.header('x-request-id', requisicao.id);
    // Dados pessoais não devem ficar em cache de navegador ou proxy.
    if (!resposta.hasHeader('cache-control')) void resposta.header('cache-control', 'no-store');
    return carga;
  });
  fastify.addHook('onResponse', async (requisicao, resposta) => {
    // Registramos o MODELO da rota (/api/consultoras/:id), não a URL: nada de IDs, buscas ou e-mails no log.
    logHttp.log('requisição concluída', {
      requisicaoId: requisicao.id,
      metodo: requisicao.method,
      rota: requisicao.routeOptions?.url ?? '(sem rota)',
      status: resposta.statusCode,
      duracaoMs: Math.round(resposta.elapsedTime),
    });
  });

  return app;
}
