/**
 * Cliente do Better Auth para o NAVEGADOR. Fala com /api/auth no mesmo domínio da web
 * (cookies de primeira parte, HttpOnly; o JavaScript da página nunca vê o token da sessão).
 */
'use client';

import { controleDeAcesso, papeis } from '@central/contratos/permissoes';
import { organizationClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

export const authCliente = createAuthClient({
  basePath: '/api/auth',
  plugins: [organizationClient({ ac: controleDeAcesso, roles: papeis })],
});

/** Mensagem amigável para erros do Better Auth (códigos em inglês -> português). */
export function mensagemDoErroDeAuth(
  erro: { code?: string | undefined; status?: number; message?: string | undefined } | null,
): string {
  if (!erro) return 'Não foi possível concluir. Tente de novo.';
  if (erro.status === 429) return 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  switch (erro.code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'E-mail ou senha incorretos.';
    case 'EMAIL_NOT_VERIFIED':
      return 'Este e-mail ainda não foi verificado.';
    case 'INVALID_TOKEN':
      return 'Este link não é mais válido. Peça um novo.';
    case 'PASSWORD_TOO_SHORT':
      return 'A senha precisa ter pelo menos 12 caracteres.';
    case 'PASSWORD_COMPROMISED':
      return 'Esta senha aparece em vazamentos públicos. Escolha outra.';
    default:
      return erro.message && erro.status && erro.status < 500
        ? erro.message
        : 'Não foi possível concluir. Tente de novo.';
  }
}
