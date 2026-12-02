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

export async function buscarNaApi<T extends z.ZodType>(caminho: string, esquema: T): Promise<z.output<T>> {
  const cookie = await authCliente.getCookie();
  const resposta = await fetch(`${API_URL}${caminho}`, {
    headers: { accept: 'application/json', ...(cookie ? { cookie } : {}) },
    credentials: 'omit',
  });
  if (!resposta.ok) {
    const problema = (await resposta.json().catch(() => ({}))) as Partial<Problema>;
    throw new ErroDaApi(resposta.status, problema.codigo, problema.detail ?? 'Não foi possível carregar.');
  }
  return esquema.parse(await resposta.json());
}
