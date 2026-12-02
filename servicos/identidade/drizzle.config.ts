/**
 * drizzle-kit do serviço de IDENTIDADE: gera migrações SQL a partir de src/banco/esquema.ts.
 * As migrações geradas (./drizzle) são revisadas no pull request. Guia: docs/dados/migracoes.md.
 */
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/banco/esquema.ts',
  out: './drizzle',
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.BANCO_URL_MIGRACAO ?? 'postgres://identidade_migrador@localhost:5432/central_identidade',
  },
});
