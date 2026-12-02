/**
 * drizzle-kit do serviço de EQUIPE: gera migrações SQL a partir de src/banco/esquema.ts.
 * As migrações geradas (./drizzle) são revisadas no pull request. Guia: docs/dados/migracoes.md.
 */
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/banco/esquema.ts',
  out: './drizzle',
  strict: true,
  verbose: true,
  // Só o schema público é nosso; o schema "nest_outbox" é da caixa de saída (migração 0001).
  schemaFilter: ['public'],
  dbCredentials: {
    url: process.env.BANCO_URL_MIGRACAO ?? 'postgres://equipe_migrador@localhost:5432/central_equipe',
  },
});
