/**
 * Chamadas à API feitas pelo SERVIDOR do Next (componentes de servidor).
 *
 * - Vão direto ao endereço INTERNO da API (API_URL_INTERNA), sem sair para a internet.
 * - Repassam o cookie de sessão do usuário: a API decide o que ele pode ver (a web não decide nada).
 * - Repassam o X-Forwarded-For recebido do proxy reverso, para a API enxergar o IP real do cliente.
 *
 * `server-only` impede que este arquivo seja importado num componente de cliente por engano.
 */
import 'server-only';
import type { Problema } from '@central/contratos';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

const API = process.env.API_URL_INTERNA ?? 'http://localhost:3333';

export class ErroDaApi extends Error {
  constructor(
    readonly status: number,
    readonly problema: Partial<Problema>,
  ) {
    super(problema.detail ?? `Erro ${status} da API`);
  }
}

async function cabecalhosRepassados(): Promise<Headers> {
  const [armazemDeCookies, cabecalhosRecebidos] = await Promise.all([cookies(), headers()]);
  const repassados = new Headers({ accept: 'application/json' });
  const cookie = armazemDeCookies.toString();
  if (cookie) repassados.set('cookie', cookie);
  const ip = cabecalhosRecebidos.get('x-forwarded-for');
  if (ip) repassados.set('x-forwarded-for', ip);
  return repassados;
}

/**
 * GET autenticado. Sem sessão (401) leva ao login; sem unidade escolhida leva à seleção de unidade.
 * Outros erros sobem como ErroDaApi para a página tratar (ou cair no error.tsx).
 */
export async function buscarNaApi<T>(caminho: string): Promise<T> {
  const resposta = await fetch(`${API}${caminho}`, { headers: await cabecalhosRepassados(), cache: 'no-store' });
  if (resposta.ok) return (await resposta.json()) as T;

  const problema = (await resposta.json().catch(() => ({}))) as Partial<Problema>;
  if (resposta.status === 401) redirect('/entrar');
  if (problema.codigo === 'UNIDADE_NAO_SELECIONADA') redirect('/selecionar-unidade');
  throw new ErroDaApi(resposta.status, problema);
}

/** Versão que devolve `null` em 404 (útil para "não encontrado" na página). */
export async function buscarNaApiOuNulo<T>(caminho: string): Promise<T | null> {
  try {
    return await buscarNaApi<T>(caminho);
  } catch (erro) {
    if (erro instanceof ErroDaApi && erro.status === 404) return null;
    throw erro;
  }
}
