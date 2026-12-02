/**
 * Chamadas à API (gateway) a partir do app. O cookie de sessão vem do armazenamento seguro e vai no
 * cabeçalho Cookie; `credentials: 'omit'` evita que o React Native misture cookies próprios.
 * Toda resposta é VALIDADA com o schema do pacote de contratos antes de chegar à tela.
 */
import type { Problema } from '@central/contratos';
import type { z } from '@central/contratos';
import { authCliente } from './auth-cliente';
import { API_URL } from './config';

export class ErroDaApi extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string | undefined,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

async function cabecalhos(extras: Record<string, string> = {}): Promise<Record<string, string>> {
  const cookie = await authCliente.getCookie();
  return { accept: 'application/json', ...extras, ...(cookie ? { cookie } : {}) };
}

export async function buscarNaApi<T extends z.ZodType>(caminho: string, esquema: T): Promise<z.output<T>> {
  const resposta = await fetch(`${API_URL}${caminho}`, { headers: await cabecalhos(), credentials: 'omit' });
  if (!resposta.ok) {
    const problema = (await resposta.json().catch(() => ({}))) as Partial<Problema>;
    throw new ErroDaApi(resposta.status, problema.codigo, problema.detail ?? 'Não foi possível carregar.');
  }
  return esquema.parse(await resposta.json());
}

/** Mensagem para a tela a partir de uma falha de `buscarNaApi` (a da API já vem em português). */
export function mensagemDaFalha(falha: unknown): string {
  return falha instanceof ErroDaApi ? falha.message : 'Não foi possível carregar. Verifique a conexão e tente de novo.';
}

export type ResultadoDaApi<T> =
  | { ok: true; dados: T }
  | { ok: false; status: number; codigo: string | undefined; mensagem: string; erros: Record<string, string> };

/**
 * POST/PATCH com corpo JSON. Erros chegam como Problem Details e viram mensagem geral + mensagens por
 * campo, para o formulário mostrar ao lado de cada campo. Sem cabeçalho Origin (o app não é navegador):
 * a proteção de CSRF do gateway só se aplica a navegadores (docs/seguranca/controles.md).
 */
export async function enviarParaApi<T extends z.ZodType>(
  metodo: 'POST' | 'PATCH',
  caminho: string,
  corpo: unknown,
  esquema: T,
): Promise<ResultadoDaApi<z.output<T>>> {
  let resposta: Response;
  try {
    resposta = await fetch(`${API_URL}${caminho}`, {
      method: metodo,
      headers: await cabecalhos({ 'content-type': 'application/json' }),
      body: JSON.stringify(corpo ?? {}),
      credentials: 'omit',
    });
  } catch {
    return {
      ok: false,
      status: 0,
      codigo: undefined,
      mensagem: 'Sem conexão com o servidor. Verifique a internet.',
      erros: {},
    };
  }
  if (resposta.ok) return { ok: true, dados: esquema.parse(await resposta.json()) };

  const problema = (await resposta.json().catch(() => ({}))) as Partial<Problema>;
  const erros: Record<string, string> = {};
  for (const erro of problema.erros ?? []) erros[erro.campo] ??= erro.mensagem;
  return {
    ok: false,
    status: resposta.status,
    codigo: problema.codigo,
    mensagem: problema.detail ?? 'Não foi possível concluir. Tente de novo.',
    erros,
  };
}
