/**
 * Dois projetos de teste (guia: docs/guias/testes.md):
 * - unidade:     src/**\/*.spec.ts       — rápidos, sem banco.
 * - integracao:  test/**\/*.e2e-spec.ts  — serviço completo + PostgreSQL 18 real (Testcontainers, exige Docker).
 *
 * A integração sobe a API pela MESMA função usada em produção (criarApp), então os testes cobrem
 * de verdade cabeçalhos, CSRF, guardas, validação, RLS e o Better Auth.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unidade', include: ['src/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integracao',
          include: ['test/**/*.e2e-spec.ts'],
          globalSetup: ['test/preparar-banco.ts'],
          setupFiles: ['test/recusar-consultas-simultaneas.ts'],
          testTimeout: 60_000,
          hookTimeout: 240_000,
        },
      },
    ],
  },
});
