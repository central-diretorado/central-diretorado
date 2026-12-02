/**
 * Cliente do Better Auth no app. A sessão (cookie) fica no armazenamento SEGURO do aparelho
 * (Keychain no iOS, Keystore no Android) via expo-secure-store — nunca em AsyncStorage, que é texto puro.
 * Decisão: docs/adr/0012-app-expo.md
 */
import { expoClient } from '@better-auth/expo/client';
import { controleDeAcesso, papeis } from '@central/contratos/permissoes';
import { organizationClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';
import { API_URL, ESQUEMA_DO_APP } from './config';

export const authCliente = createAuthClient({
  baseURL: API_URL,
  basePath: '/api/auth',
  plugins: [
    expoClient({
      scheme: ESQUEMA_DO_APP,
      // Mesmo prefixo de cookie configurado na identidade (advanced.cookiePrefix).
      cookiePrefix: 'central',
      storagePrefix: 'central',
      storage: SecureStore,
    }),
    organizationClient({ ac: controleDeAcesso, roles: papeis }),
  ],
});

export function mensagemDoErroDeAuth(erro: { code?: string | undefined; status?: number } | null): string {
  if (!erro) return 'Não foi possível concluir. Tente de novo.';
  if (erro.status === 429) return 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  if (erro.code === 'INVALID_EMAIL_OR_PASSWORD') return 'E-mail ou senha incorretos.';
  return 'Não foi possível concluir. Verifique a conexão e tente de novo.';
}
