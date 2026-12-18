/**
 * Utilitários dos testes de integração da identidade. O `Cliente` se comporta como o GATEWAY:
 * manda a chave do gateway e o IP do cliente (cada cliente de teste com um IP próprio, para o limite
 * de tentativas, que fica no banco, não misturar testes diferentes).
 */
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { LoggerService } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { gerarChavePrivadaDeContexto } from '@central/nucleo/acesso';
import { type BancoDrizzle, DRIZZLE } from '@central/nucleo/banco';
import { eq } from 'drizzle-orm';
import { inject } from 'vitest';
import { user } from '../src/acesso/acesso.schema.js';
import { AUTH } from '../src/acesso/acesso.tokens.js';
import type { Auth } from '../src/acesso/auth.js';
import { type Ambiente, criarApp, lerAmbiente } from '../src/app.js';
import { APLICACAO_NO_S3, BUCKET_DO_REGISTRO } from './servidor-s3.js';

export const ORIGEM_DA_WEB = 'http://localhost:3000';
export const SENHA_PADRAO = 'senha-de-teste-bem-longa';
export const CHAVE_DO_GATEWAY = randomBytes(32).toString('base64');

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
    BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
    BETTER_AUTH_URL: ORIGEM_DA_WEB,
    WEB_URL: ORIGEM_DA_WEB,
    ORIGENS_CONFIAVEIS: 'centraldiretorado://',
    EMAIL_TRANSPORTE: 'desativado',
    VERIFICAR_SENHAS_VAZADAS: 'false',
    LOG_NIVEL: 'error',
    CHAVE_DO_GATEWAY,
    CONTEXTO_CHAVE_PRIVADA: JSON.stringify(gerarChavePrivadaDeContexto('teste')),
    MENSAGERIA_URL: inject('mensageriaUrl'),
    REGISTRO_ENDERECO: inject('registroEndereco'),
    REGISTRO_BUCKET: BUCKET_DO_REGISTRO,
    REGISTRO_CHAVE: APLICACAO_NO_S3.chave,
    REGISTRO_SEGREDO: APLICACAO_NO_S3.segredo,
    ...sobrescrever,
  });
}

export async function subirIdentidade(sobrescrever: Record<string, string> = {}): Promise<NestFastifyApplication> {
  const app = await criarApp(ambienteDeTeste(sobrescrever), { logger: loggerSilencioso });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

export function emailAleatorio(prefixo = 'pessoa'): string {
  return `${prefixo}.${randomUUID().slice(0, 8)}@exemplo.test`;
}

export interface Resposta {
  status: number;
  cabecalhos: Record<string, string | string[] | number | undefined>;
  corpo: unknown;
  json<T = Record<string, unknown>>(): T;
}

/** Cliente de teste que fala com a identidade COMO O GATEWAY FALA (com a chave e o IP do cliente). */
export class Cliente {
  cookie = '';
  readonly ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

  constructor(
    private readonly app: NestFastifyApplication,
    private readonly comChaveDoGateway = true,
  ) {}

  async requisitar(
    metodo: 'GET' | 'POST',
    url: string,
    corpo?: unknown,
    extras: Record<string, string> = {},
  ): Promise<Resposta> {
    const resposta = await this.app.inject({
      method: metodo,
      url,
      headers: {
        ...(this.comChaveDoGateway ? { 'x-central-chave-gateway': CHAVE_DO_GATEWAY } : {}),
        'x-central-ip-cliente': this.ip,
        ...(metodo !== 'GET' ? { origin: ORIGEM_DA_WEB } : {}),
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
  entrar = (email: string, senha = SENHA_PADRAO) => this.post('/api/auth/sign-in/email', { email, password: senha });
}

export const authDaApp = (app: NestFastifyApplication) => app.get<Auth>(AUTH);
export const bancoDaApp = (app: NestFastifyApplication) => app.get<BancoDrizzle>(DRIZZLE);

export async function criarUsuario(app: NestFastifyApplication, nome: string, email = emailAleatorio()) {
  const criado = await authDaApp(app).api.signUpEmail({ body: { name: nome, email, password: SENHA_PADRAO } });
  await bancoDaApp(app).update(user).set({ emailVerified: true }).where(eq(user.id, criado.user.id));
  return { id: criado.user.id, email };
}

export interface Unidade {
  unidadeId: string;
  diretora: Cliente;
  diretoraId: string;
  diretoraEmail: string;
}

export async function criarUnidade(
  app: NestFastifyApplication,
  nome = `Unidade ${randomUUID().slice(0, 6)}`,
): Promise<Unidade> {
  const diretora = await criarUsuario(app, 'Diretora Teste');
  const unidade = await authDaApp(app).api.createOrganization({
    body: { name: nome, slug: `unidade-${randomUUID()}`, userId: diretora.id },
  });
  if (!unidade) throw new Error('Unidade não criada');
  const cliente = new Cliente(app);
  const login = await cliente.entrar(diretora.email);
  if (login.status !== 200) throw new Error(`Login falhou: ${login.status} ${JSON.stringify(login.corpo)}`);
  return { unidadeId: unidade.id, diretora: cliente, diretoraId: diretora.id, diretoraEmail: diretora.email };
}

export async function convidarMembro(
  app: NestFastifyApplication,
  unidade: Unidade,
  papel: 'administrador' | 'consultora' | 'diretora',
  nome = `Pessoa ${papel}`,
) {
  const email = emailAleatorio(papel);
  const convite = await unidade.diretora.post('/api/auth/organization/invite-member', {
    email,
    role: papel,
    organizationId: unidade.unidadeId,
  });
  if (convite.status !== 200) throw new Error(`Convite falhou: ${convite.status} ${JSON.stringify(convite.corpo)}`);
  const conviteId = convite.json<{ id: string }>().id;
  const cliente = new Cliente(app);
  const cadastro = await cliente.post(`/api/convites/${conviteId}/cadastro`, { nome, senha: SENHA_PADRAO });
  if (cadastro.status !== 201) throw new Error(`Cadastro falhou: ${cadastro.status} ${JSON.stringify(cadastro.corpo)}`);
  if ((await cliente.entrar(email)).status !== 200) throw new Error('Login falhou');
  const aceite = await cliente.post('/api/auth/organization/accept-invitation', { invitationId: conviteId });
  if (aceite.status !== 200) throw new Error(`Aceite falhou: ${aceite.status} ${JSON.stringify(aceite.corpo)}`);
  return { cliente, email, conviteId };
}
