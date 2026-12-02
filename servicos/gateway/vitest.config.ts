/**
 * Testes do gateway: rápidos, sem banco. Os serviços são simulados por servidores HTTP mínimos
 * (test/servicos-simulados.ts). O fluxo completo com os serviços reais fica em testes/ponta-a-ponta.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    testTimeout: 30_000,
  },
});
