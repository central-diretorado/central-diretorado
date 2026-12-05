/**
 * Chamadas à API feitas pelo NAVEGADOR (formulários). Mesmo domínio, cookie enviado pelo navegador.
 * Erros chegam no formato Problem Details e são convertidos em mensagens por campo para o formulário.
 */
'use client';

import type { Problema } from '@central/contratos';

export type ResultadoDaApi<T> =
  { ok: true; dados: T } | { ok: false; status: number; mensagem: string; erros: Record<string, string> };

export async function enviarParaApi<T>(
  metodo: 'POST' | 'PATCH' | 'PUT',
  caminho: string,
  corpo?: unknown,
): Promise<ResultadoDaApi<T>> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(corpo ?? {}),
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, status: 0, mensagem: 'Sem conexão com o servidor. Verifique a internet.', erros: {} };
  }
  if (resposta.ok) return { ok: true, dados: (await resposta.json()) as T };

  const problema = (await resposta.json().catch(() => ({}))) as Partial<Problema>;
  const erros: Record<string, string> = {};
  for (const erro of problema.erros ?? []) erros[erro.campo] ??= erro.mensagem;
  return {
    ok: false,
    status: resposta.status,
    mensagem: problema.detail ?? 'Não foi possível concluir. Tente de novo.',
    erros,
  };
}
