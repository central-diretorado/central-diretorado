/**
 * Ponte entre o Fastify/Nest e o Better Auth: toda requisição em /api/auth/* (repassada pelo gateway)
 * é convertida para uma `Request` padrão da Web, entregue ao Better Auth, e a resposta volta.
 *
 * Por que um controlador nosso em vez de uma biblioteca de integração: são poucas linhas, ficam
 * visíveis e testadas, e nos dão controle sobre dois pontos de segurança (abaixo).
 */
import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AMBIENTE, type Ambiente } from '../ambiente.js';
import { AUTH } from './acesso.tokens.js';
import { type Auth, CABECALHO_IP_DO_CLIENTE } from './auth.js';

/** Cabeçalhos "hop-by-hop" e de tamanho: o Fastify recalcula; repassar causaria respostas inconsistentes. */
const CABECALHOS_NAO_REPASSADOS = new Set([
  'set-cookie',
  'content-length',
  'transfer-encoding',
  'connection',
  'keep-alive',
]);

/** Cabeçalhos internos que o Better Auth não precisa ver. */
const CABECALHOS_INTERNOS = new Set(['x-central-chave-gateway']);

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(AMBIENTE) private readonly ambiente: Ambiente,
  ) {}

  @All('*')
  async encaminhar(@Req() requisicao: FastifyRequest, @Res() resposta: FastifyReply): Promise<void> {
    const cabecalhos = new Headers();
    for (const [nome, valor] of Object.entries(requisicao.headers)) {
      if (valor === undefined || CABECALHOS_INTERNOS.has(nome)) continue;
      if (Array.isArray(valor)) valor.forEach((item) => cabecalhos.append(nome, item));
      else cabecalhos.set(nome, valor);
    }
    // (1) IP do cliente: chega no cabeçalho interno preenchido pelo GATEWAY (que o calculou a partir do
    //     proxy reverso confiável). Esta rota só é atendida com a chave do gateway (GuardaDoGateway),
    //     então ninguém de fora consegue forjá-lo. É esse IP que o limite de tentativas do login usa.
    const ipDoCliente = requisicao.headers[CABECALHO_IP_DO_CLIENTE];
    cabecalhos.set(CABECALHO_IP_DO_CLIENTE, typeof ipDoCliente === 'string' ? ipDoCliente : requisicao.ip);

    // A URL base é a configurada (não o cabeçalho Host, que o cliente controla).
    const url = new URL(requisicao.url, this.ambiente.BETTER_AUTH_URL);
    const temCorpo = requisicao.method !== 'GET' && requisicao.method !== 'HEAD';
    const respostaDoAuth = await this.auth.handler(
      new Request(url, {
        method: requisicao.method,
        headers: cabecalhos,
        ...(temCorpo && requisicao.body !== undefined ? { body: JSON.stringify(requisicao.body) } : {}),
      }),
    );

    void resposta.status(respostaDoAuth.status);
    respostaDoAuth.headers.forEach((valor, nome) => {
      if (!CABECALHOS_NAO_REPASSADOS.has(nome)) void resposta.header(nome, valor);
    });
    // (2) Vários Set-Cookie: precisam ir como lista. Repassar um a um faria o último sobrescrever os demais.
    const cookies = respostaDoAuth.headers.getSetCookie();
    if (cookies.length > 0) void resposta.header('set-cookie', cookies);
    // Respostas de autenticação nunca devem ficar em cache (contêm sessão/dados do usuário).
    void resposta.header('cache-control', 'no-store');

    const corpo = respostaDoAuth.body ? Buffer.from(await respostaDoAuth.arrayBuffer()) : undefined;
    // Exceção do Semgrep (regra de XSS do Express): o corpo é a resposta do Better Auth (JSON), não texto do
    // usuário, e vai com o content-type dele. A API responde com CSP default-src 'none' (criarAplicacaoHttp).
    // nosemgrep: javascript.express.security.audit.xss.direct-response-write.direct-response-write
    await resposta.send(corpo);
  }
}
