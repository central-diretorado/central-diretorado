/**
 * Testes ponta a ponta: o sistema inteiro (gateway + identidade + equipe + execução + desenvolvimento) com PostgreSQL e RabbitMQ reais.
 * Exige Docker e os serviços compilados (o script "test" da raiz compila antes).
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['test/preparar-infraestrutura.ts'],
    testTimeout: 60_000,
    hookTimeout: 240_000,
  },
});
