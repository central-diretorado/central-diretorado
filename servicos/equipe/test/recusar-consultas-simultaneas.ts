/**
 * Faz falhar o teste em que o serviço mandou uma consulta ao banco enquanto a mesma conexão ainda executava
 * outra (ex.: Promise.all dentro de uma transação, que tem uma conexão só). O driver pg 8 só avisa, uma vez
 * por processo, e o pg 9 recusa a consulta. Sem isto, o aviso passa despercebido no meio da saída dos testes.
 * Entra pelo `setupFiles` do vitest.config.ts (guia: docs/guias/testes.md). Igual nos serviços com banco.
 */
import { afterAll, afterEach, beforeAll } from 'vitest';

const avisos: Error[] = [];

function guardarAviso(aviso: Error): void {
  if (aviso.name === 'DeprecationWarning' && aviso.message.includes('client is already executing a query')) {
    avisos.push(aviso);
  }
}

beforeAll(() => {
  process.on('warning', guardarAviso);
});

afterAll(() => {
  process.off('warning', guardarAviso);
});

afterEach(() => {
  const aviso = avisos.shift();
  if (aviso) {
    throw new Error('Consultas simultâneas na mesma conexão do banco: faça uma depois da outra.', { cause: aviso });
  }
});
