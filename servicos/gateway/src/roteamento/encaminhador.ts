/**
 * Encaminha requisições do gateway para os serviços internos e devolve a resposta.
 *
 * Regras de segurança (docs/arquitetura/seguranca-entre-servicos.md):
 * - Cabeçalhos por LISTA PERMITIDA: só passa o que cada modo precisa. Cabeçalhos internos enviados pelo
 *   cliente (authorization, x-central-*) são descartados e recriados pelo gateway.
 * - Caminho NORMALIZADO antes de rotear ("/api/consultoras/../auth" vira "/api/auth"); barras invertidas e
 *   barras codificadas são recusadas (evita que o roteamento do gateway e o do serviço divirjam).
 * - Tempo limite por chamada; serviço fora do ar vira 503 em problem+json, sem detalhes internos.
 */
import { Logger } from '@nestjs/common';
import type { Problema } from '@central/contratos';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ModoDaRota } from './rotas.js';

export const CABECALHO_DA_CHAVE_DO_GATEWAY = 'x-central-chave-gateway';
export const CABECALHO_IP_DO_CLIENTE = 'x-central-ip-cliente';

const SEMPRE = ['content-type', 'accept', 'accept-language', 'user-agent'];
const NAVEGADOR = ['origin', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest'];
const PERMITIDOS_POR_MODO: Record<ModoDaRota, readonly string[]> = {
  autenticacao: [...SEMPRE, ...NAVEGADOR, 'cookie', 'referer', 'expo-origin'],
  publica: [...SEMPRE, ...NAVEGADOR],
  protegida: [...SEMPRE, ...NAVEGADOR],
};
const RESPOSTA_PERMITIDOS = ['content-type', 'cache-control', 'location', 'retry-after', 'x-retry-after'];

export class CaminhoInvalido extends Error {}

/** Normaliza o caminho recebido. Lança CaminhoInvalido para formas ambíguas. */
export function normalizarCaminho(urlBruta: string): { caminho: string; consulta: string } {
  if (/\\|%2f|%5c/i.test(urlBruta.split('?')[0] ?? '')) throw new CaminhoInvalido();
  const url = new URL(urlBruta, 'http://gateway.invalido');
  if (url.origin !== 'http://gateway.invalido') throw new CaminhoInvalido();
  return { caminho: url.pathname, consulta: url.search };
}

export interface Encaminhamento {
  destino: string;
  caminho: string;
  consulta: string;
  modo: ModoDaRota;
  /** Cabeçalhos que o gateway acrescenta (token de contexto, chave do gateway). */
  extras: Record<string, string>;
  tempoLimiteMs: number;
}

const logger = new Logger('Encaminhador');

export function problemaDeIndisponibilidade(requisicaoId: string, status: 502 | 503 | 504): Problema {
  return {
    type: 'about:blank',
    title: 'Serviço indisponível',
    status,
    detail: 'O serviço está temporariamente indisponível. Tente de novo em instantes.',
    codigo: 'SERVICO_INDISPONIVEL',
    requisicaoId,
  };
}

export async function encaminhar(
  requisicao: FastifyRequest,
  resposta: FastifyReply,
  alvo: Encaminhamento,
): Promise<void> {
  const cabecalhos = new Headers();
  for (const nome of PERMITIDOS_POR_MODO[alvo.modo]) {
    const valor = requisicao.headers[nome];
    if (typeof valor === 'string') cabecalhos.set(nome, valor);
  }
  cabecalhos.set('x-request-id', requisicao.id);
  cabecalhos.set(CABECALHO_IP_DO_CLIENTE, requisicao.ip);
  for (const [nome, valor] of Object.entries(alvo.extras)) cabecalhos.set(nome, valor);

  const temCorpo = !['GET', 'HEAD'].includes(requisicao.method) && requisicao.body !== undefined;
  let respostaDoServico: Response;
  try {
    respostaDoServico = await fetch(new URL(`${alvo.caminho}${alvo.consulta}`, alvo.destino), {
      method: requisicao.method,
      headers: cabecalhos,
      ...(temCorpo ? { body: JSON.stringify(requisicao.body) } : {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(alvo.tempoLimiteMs),
    });
  } catch (erro) {
    const tempoEsgotado = erro instanceof DOMException && erro.name === 'TimeoutError';
    logger.error('Falha ao chamar serviço interno', {
      requisicaoId: requisicao.id,
      destino: new URL(alvo.destino).host,
      motivo: tempoEsgotado ? 'tempo esgotado' : 'conexão',
    });
    const status = tempoEsgotado ? 504 : 503;
    await resposta
      .status(status)
      .header('content-type', 'application/problem+json; charset=utf-8')
      .send(problemaDeIndisponibilidade(requisicao.id, status));
    return;
  }

  void resposta.status(respostaDoServico.status);
  for (const nome of RESPOSTA_PERMITIDOS) {
    const valor = respostaDoServico.headers.get(nome);
    if (valor !== null) void resposta.header(nome, valor);
  }
  // Set-Cookie só pode vir das rotas de autenticação (o Better Auth da identidade).
  if (alvo.modo === 'autenticacao') {
    const cookies = respostaDoServico.headers.getSetCookie();
    if (cookies.length > 0) void resposta.header('set-cookie', cookies);
  }
  const corpo = Buffer.from(await respostaDoServico.arrayBuffer());
  // Exceção do Semgrep (regra de XSS do Express): o corpo é a resposta do serviço interno, não texto do usuário, e
  // vai com o content-type dele. Mesmo um HTML não executaria script: a API responde com CSP default-src 'none'
  // (criarAplicacaoHttp, no núcleo).
  // nosemgrep: javascript.express.security.audit.xss.direct-response-write.direct-response-write
  await resposta.send(corpo.length > 0 ? corpo : undefined);
}
