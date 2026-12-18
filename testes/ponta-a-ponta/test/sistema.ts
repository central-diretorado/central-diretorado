/**
 * Sobe o SISTEMA INTEIRO para um arquivo de teste: identidade, equipe, execução e desenvolvimento ouvindo em portas reais
 * (o gateway fala com eles por HTTP de verdade) e o gateway, que os testes chamam como o navegador.
 */
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { LoggerService } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  criarApp as criarDesenvolvimento,
  lerAmbiente as lerAmbienteDoDesenvolvimento,
} from '@central/desenvolvimento/app';
import { criarApp as criarEquipe, lerAmbiente as lerAmbienteDaEquipe } from '@central/equipe/app';
import { criarApp as criarExecucao, lerAmbiente as lerAmbienteDaExecucao } from '@central/execucao/app';
import { criarApp as criarGateway, lerAmbiente as lerAmbienteDoGateway } from '@central/gateway/app';
import { criarApp as criarIdentidade, lerAmbiente as lerAmbienteDaIdentidade } from '@central/identidade/app';
import { APLICACAO_NO_S3, BUCKET_DO_REGISTRO } from '../../../servicos/identidade/test/servidor-s3.js';
import { criarUnidadeComDiretora } from '@central/identidade/scripts/criar-unidade';
import { gerarChavePrivadaDeContexto } from '@central/nucleo/acesso';
import { type BancoDrizzle, DRIZZLE } from '@central/nucleo/banco';
import { inject } from 'vitest';

export const ORIGEM_DA_WEB = 'http://localhost:3000';
export const SENHA_PADRAO = 'senha-de-teste-bem-longa';
/**
 * O Docker sob carga (outra stack no ar, build de imagens) demora mais que os 5 s padrão para aceitar uma conexão nova com
 * o PostgreSQL: o serviço respondia 503 (antes, 500) e o teste falhava sem defeito no código.
 */
const TEMPO_PARA_CONECTAR_AO_BANCO = '15000';
const silencioso: LoggerService = {
  log: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
  verbose: () => {},
  fatal: () => {},
};

export interface Sistema {
  gateway: NestFastifyApplication;
  identidade: NestFastifyApplication;
  equipe: NestFastifyApplication;
  execucao: NestFastifyApplication;
  desenvolvimento: NestFastifyApplication;
  /** Cria unidade + diretora pelo script de administração e faz a diretora definir a senha e entrar. */
  criarUnidade(): Promise<{ unidadeId: string; diretora: Navegador; email: string }>;
  parar(): Promise<void>;
}

export async function subirSistema(): Promise<Sistema> {
  const chaveDoGateway = randomBytes(32).toString('base64');
  const variaveisDaIdentidade = {
    NODE_ENV: 'test',
    BANCO_URL: inject('identidadeBancoUrl'),
    BANCO_TEMPO_PARA_CONECTAR_MS: TEMPO_PARA_CONECTAR_AO_BANCO,
    BANCO_POOL_MAXIMO: '4',
    BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
    BETTER_AUTH_URL: ORIGEM_DA_WEB,
    WEB_URL: ORIGEM_DA_WEB,
    ORIGENS_CONFIAVEIS: 'centraldiretorado://',
    EMAIL_TRANSPORTE: 'desativado',
    VERIFICAR_SENHAS_VAZADAS: 'false',
    LOG_NIVEL: 'error',
    CHAVE_DO_GATEWAY: chaveDoGateway,
    CONTEXTO_CHAVE_PRIVADA: JSON.stringify(gerarChavePrivadaDeContexto()),
    MENSAGERIA_URL: inject('mensageriaUrlIdentidade'),
    REGISTRO_ENDERECO: inject('registroEndereco'),
    REGISTRO_BUCKET: BUCKET_DO_REGISTRO,
    REGISTRO_CHAVE: APLICACAO_NO_S3.chave,
    REGISTRO_SEGREDO: APLICACAO_NO_S3.segredo,
  };
  const ambienteDaIdentidade = lerAmbienteDaIdentidade(variaveisDaIdentidade);
  const identidade = await criarIdentidade(ambienteDaIdentidade, { logger: silencioso });
  await identidade.listen({ port: 0, host: '127.0.0.1' });
  const urlDaIdentidade = await identidade.getUrl();

  const equipe = await criarEquipe(
    lerAmbienteDaEquipe({
      NODE_ENV: 'test',
      BANCO_URL: inject('equipeBancoUrl'),
      BANCO_TEMPO_PARA_CONECTAR_MS: TEMPO_PARA_CONECTAR_AO_BANCO,
      BANCO_POOL_MAXIMO: '4',
      // Chave pública buscada na identidade REAL, como em produção.
      IDENTIDADE_JWKS_URL: `${urlDaIdentidade}/interno/jwks`,
      MENSAGERIA_URL: inject('mensageriaUrlEquipe'),
      ORIGENS_CONFIAVEIS: ORIGEM_DA_WEB,
      LOG_NIVEL: 'error',
    }),
    { logger: silencioso },
  );
  await equipe.listen({ port: 0, host: '127.0.0.1' });

  const execucao = await criarExecucao(
    lerAmbienteDaExecucao({
      NODE_ENV: 'test',
      BANCO_URL: inject('execucaoBancoUrl'),
      BANCO_TEMPO_PARA_CONECTAR_MS: TEMPO_PARA_CONECTAR_AO_BANCO,
      BANCO_POOL_MAXIMO: '4',
      IDENTIDADE_JWKS_URL: `${urlDaIdentidade}/interno/jwks`,
      MENSAGERIA_URL: inject('mensageriaUrlExecucao'),
      ORIGENS_CONFIAVEIS: ORIGEM_DA_WEB,
      LOG_NIVEL: 'error',
    }),
    { logger: silencioso },
  );
  await execucao.listen({ port: 0, host: '127.0.0.1' });

  const desenvolvimento = await criarDesenvolvimento(
    lerAmbienteDoDesenvolvimento({
      NODE_ENV: 'test',
      BANCO_URL: inject('desenvolvimentoBancoUrl'),
      BANCO_TEMPO_PARA_CONECTAR_MS: TEMPO_PARA_CONECTAR_AO_BANCO,
      BANCO_POOL_MAXIMO: '4',
      IDENTIDADE_JWKS_URL: `${urlDaIdentidade}/interno/jwks`,
      MENSAGERIA_URL: inject('mensageriaUrlDesenvolvimento'),
      ORIGENS_CONFIAVEIS: ORIGEM_DA_WEB,
      LOG_NIVEL: 'error',
    }),
    { logger: silencioso },
  );
  await desenvolvimento.listen({ port: 0, host: '127.0.0.1' });

  const gateway = await criarGateway(
    lerAmbienteDoGateway({
      NODE_ENV: 'test',
      IDENTIDADE_URL: urlDaIdentidade,
      EQUIPE_URL: await equipe.getUrl(),
      EXECUCAO_URL: await execucao.getUrl(),
      DESENVOLVIMENTO_URL: await desenvolvimento.getUrl(),
      CHAVE_DO_GATEWAY: chaveDoGateway,
      ORIGENS_CONFIAVEIS: ORIGEM_DA_WEB,
      PROXIES_CONFIAVEIS: '127.0.0.1',
      LOG_NIVEL: 'error',
    }),
    { logger: silencioso },
  );
  await gateway.init();
  await gateway.getHttpAdapter().getInstance().ready();

  return {
    gateway,
    identidade,
    equipe,
    execucao,
    desenvolvimento,
    async criarUnidade() {
      const email = `diretora.${randomUUID().slice(0, 8)}@exemplo.test`;
      const resultado = await criarUnidadeComDiretora(ambienteDaIdentidade, identidade.get<BancoDrizzle>(DRIZZLE), {
        unidade: `Unidade ${randomUUID().slice(0, 6)}`,
        email,
        nome: 'Diretora Ponta a Ponta',
      });
      const diretora = new Navegador(gateway);
      const token = new URL(resultado.linkParaDefinirSenha).searchParams.get('token');
      const definir = await diretora.post('/api/auth/reset-password', { newPassword: SENHA_PADRAO, token });
      if (definir.status !== 200) throw new Error(`Definir senha falhou: ${definir.status}`);
      const login = await diretora.entrar(email);
      if (login.status !== 200) throw new Error(`Login falhou: ${login.status}`);
      return { unidadeId: resultado.unidadeId!, diretora, email };
    },
    async parar() {
      await gateway.close();
      await execucao.close();
      await desenvolvimento.close();
      await equipe.close();
      await identidade.close();
    },
  };
}

export interface Resposta {
  status: number;
  cabecalhos: Record<string, string | string[] | number | undefined>;
  corpo: unknown;
  json<T = Record<string, unknown>>(): T;
}

/** Um "navegador": guarda cookies e fala só com o gateway, a partir de um IP próprio (atrás do proxy). */
export class Navegador {
  cookie = '';
  readonly ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

  constructor(private readonly gateway: NestFastifyApplication) {}

  async requisitar(
    metodo: 'GET' | 'POST' | 'PATCH' | 'PUT',
    url: string,
    corpo?: unknown,
    extras: Record<string, string> = {},
  ): Promise<Resposta> {
    const resposta = await this.gateway.inject({
      method: metodo,
      url,
      headers: {
        'x-forwarded-for': this.ip,
        ...(metodo !== 'GET' ? { origin: ORIGEM_DA_WEB, 'sec-fetch-site': 'same-origin' } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}),
        ...extras,
      },
      ...(corpo !== undefined ? { payload: JSON.stringify(corpo) } : {}),
    });
    const setCookie = resposta.headers['set-cookie'];
    for (const linha of Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : []) this.guardarCookie(linha);
    let lido: unknown = resposta.body;
    try {
      lido = JSON.parse(resposta.body);
    } catch {
      // corpo não-JSON
    }
    return { status: resposta.statusCode, cabecalhos: resposta.headers, corpo: lido, json: <T>() => lido as T };
  }

  private guardarCookie(linha: string): void {
    const [par] = linha.split(';');
    const [nome, ...valor] = (par ?? '').split('=');
    if (!nome) return;
    const atuais = new Map(
      this.cookie
        .split('; ')
        .filter(Boolean)
        .map((c) => [c.split('=')[0] ?? '', c.slice(c.indexOf('=') + 1)] as const),
    );
    const v = valor.join('=');
    if (v === '' || /max-age=0/i.test(linha)) atuais.delete(nome);
    else atuais.set(nome, v);
    this.cookie = [...atuais].map(([n, x]) => `${n}=${x}`).join('; ');
  }

  get = (url: string, extras?: Record<string, string>) => this.requisitar('GET', url, undefined, extras);
  post = (url: string, corpo: unknown = {}, extras?: Record<string, string>) =>
    this.requisitar('POST', url, corpo, extras);
  patch = (url: string, corpo: unknown) => this.requisitar('PATCH', url, corpo);
  put = (url: string, corpo: unknown) => this.requisitar('PUT', url, corpo);
  entrar = (email: string, senha = SENHA_PADRAO) => this.post('/api/auth/sign-in/email', { email, password: senha });
}

/** Convida pelo fluxo real, tudo pelo gateway: convite -> cadastro por convite -> login -> aceite. */
export async function convidar(
  gateway: NestFastifyApplication,
  diretora: Navegador,
  unidadeId: string,
  papel: 'administrador' | 'consultora',
) {
  const email = `${papel}.${randomUUID().slice(0, 8)}@exemplo.test`;
  const convite = await diretora.post('/api/auth/organization/invite-member', {
    email,
    role: papel,
    organizationId: unidadeId,
  });
  if (convite.status !== 200) throw new Error(`Convite falhou: ${convite.status} ${JSON.stringify(convite.corpo)}`);
  const conviteId = convite.json<{ id: string }>().id;
  const pessoa = new Navegador(gateway);
  const cadastro = await pessoa.post(`/api/convites/${conviteId}/cadastro`, {
    nome: `Pessoa ${papel}`,
    senha: SENHA_PADRAO,
  });
  if (cadastro.status !== 201) throw new Error(`Cadastro falhou: ${cadastro.status} ${JSON.stringify(cadastro.corpo)}`);
  if ((await pessoa.entrar(email)).status !== 200) throw new Error('Login falhou');
  const aceite = await pessoa.post('/api/auth/organization/accept-invitation', { invitationId: conviteId });
  if (aceite.status !== 200) throw new Error(`Aceite falhou: ${aceite.status}`);
  return { pessoa, email };
}
