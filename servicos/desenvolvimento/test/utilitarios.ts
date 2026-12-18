/**
 * Utilitários dos testes do serviço de desenvolvimento. Sem gateway nem identidade: os testes emitem tokens de
 * contexto com uma chave de teste e o serviço os verifica com a chave pública correspondente.
 */
import { randomUUID } from 'node:crypto';
import type { LoggerService } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  chavePublicaDe,
  type ContextoAutenticado,
  emitirTokenDeContexto,
  gerarChavePrivadaDeContexto,
  verificadorPorJwksLocal,
} from '@central/nucleo/acesso';
import { inject } from 'vitest';
import { type Ambiente, criarApp, lerAmbiente } from '../src/app.js';

export const CHAVE_DE_TESTE = gerarChavePrivadaDeContexto('teste');
const loggerSilencioso: LoggerService = {
  log: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
  verbose: () => {},
  fatal: () => {},
};

export function ambienteDeTeste(sobrescrever: Record<string, string> = {}): Ambiente {
  return lerAmbiente({
    NODE_ENV: 'test',
    BANCO_URL: inject('bancoUrl'),
    // Docker sob carga demora a aceitar conexões novas: 5 s (o padrão) derrubava teste com 503.
    BANCO_TEMPO_PARA_CONECTAR_MS: '15000',
    BANCO_POOL_MAXIMO: '4',
    IDENTIDADE_JWKS_URL: 'http://identidade.invalid/interno/jwks',
    MENSAGERIA_URL: inject('mensageriaUrl'),
    ORIGENS_CONFIAVEIS: 'http://localhost:3000',
    LOG_NIVEL: 'error',
    ...sobrescrever,
  });
}

export async function subirDesenvolvimento(): Promise<NestFastifyApplication> {
  const app = await criarApp(ambienteDeTeste(), {
    logger: loggerSilencioso,
    verificadorDeContexto: verificadorPorJwksLocal({ keys: [chavePublicaDe(CHAVE_DE_TESTE)] }),
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

export function novoContexto(
  papel: string,
  unidadeId: string = randomUUID(),
  nome = 'Diretora Teste',
): ContextoAutenticado {
  return { usuarioId: randomUUID(), unidadeId, papel, nome, sessaoId: randomUUID() };
}

export interface Resposta {
  status: number;
  cabecalhos: Record<string, string | string[] | number | undefined>;
  corpo: unknown;
  json<T = Record<string, unknown>>(): T;
}

/** Simula o gateway: cada requisição leva um token de contexto novo, assinado pela "identidade" de teste. */
export class Cliente {
  constructor(
    private readonly app: NestFastifyApplication,
    readonly contexto: ContextoAutenticado,
  ) {}

  async requisitar(
    metodo: 'GET' | 'POST' | 'PATCH' | 'PUT',
    url: string,
    corpo?: unknown,
    extras: Record<string, string> = {},
  ): Promise<Resposta> {
    const token = await emitirTokenDeContexto(CHAVE_DE_TESTE, this.contexto);
    const resposta = await this.app.inject({
      method: metodo,
      url,
      headers: {
        authorization: `Bearer ${token}`,
        ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}),
        ...extras,
      },
      ...(corpo !== undefined ? { payload: JSON.stringify(corpo) } : {}),
    });
    let lido: unknown = resposta.body;
    try {
      lido = JSON.parse(resposta.body);
    } catch {
      // corpo não-JSON
    }
    return { status: resposta.statusCode, cabecalhos: resposta.headers, corpo: lido, json: <T>() => lido as T };
  }

  get = (url: string) => this.requisitar('GET', url);
  post = (url: string, corpo: unknown = {}) => this.requisitar('POST', url, corpo);
  patch = (url: string, corpo: unknown) => this.requisitar('PATCH', url, corpo);
  put = (url: string, corpo: unknown) => this.requisitar('PUT', url, corpo);
}
