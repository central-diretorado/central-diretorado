/**
 * Ponto de entrada usado SOMENTE pelo CLI do Better Auth para gerar o schema das tabelas de
 * autenticação (npm run auth:gerar-schema -w @central/api). Não é carregado pela API.
 *
 * O CLI precisa importar uma instância `auth` para saber quais plugins/campos existem. Montamos a
 * mesma configuração da API com dependências falsas: banco "mock" (sem conexão) e valores fixos.
 * Nada aqui vai para produção.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { gerarChavePrivadaDeContexto } from '@central/nucleo/acesso';
import { lerAmbiente } from '../ambiente.js';
import { criarAuth } from './auth.js';

const ambienteDoCli = lerAmbiente({
  NODE_ENV: 'development',
  BANCO_URL: 'postgres://cli:cli@localhost:5432/cli',
  BETTER_AUTH_SECRET: 'segredo-usado-somente-para-gerar-o-schema-0000',
  BETTER_AUTH_URL: 'http://localhost:3000',
  WEB_URL: 'http://localhost:3000',
  CHAVE_DO_GATEWAY: 'chave-usada-somente-para-gerar-o-schema-000000',
  CONTEXTO_CHAVE_PRIVADA: JSON.stringify(gerarChavePrivadaDeContexto('cli')),
});

export const auth = criarAuth({
  ambiente: ambienteDoCli,
  db: drizzle.mock(),
  esquema: {},
  email: { ativo: false, enviar: async () => {} },
  logger: console,
  verificarSenhasVazadas: false,
});
