/**
 * Faz falhar o teste em que o serviço mandou uma consulta ao banco enquanto a mesma conexão ainda executava
 * outra (ex.: Promise.all dentro de uma transação, que tem uma conexão só). O driver pg 8 só avisa, uma vez
 * por processo, e o pg 9 recusa a consulta. Sem isto, o aviso passa despercebido no meio da saída dos testes.
 * Entra pelo `setupFiles` do vitest.config.ts (guia: docs/guias/testes.md). Igual nos serviços com banco.
 *
 * Confere depois de cada teste e no fim do arquivo. O `afterAll` daqui roda depois do `afterAll` do arquivo de
 * teste (o vitest roda os `afterAll` na ordem inversa do registro, e o `setupFiles` registra primeiro), então
 * pega também o aviso disparado na limpeza. Sem isso ele passaria, e, como o pg avisa uma vez só, esconderia
 * uma segunda ocorrência no mesmo arquivo.
 */
import { afterAll, afterEach, beforeAll } from 'vitest';

const avisos: Error[] = [];

function guardarAviso(aviso: Error): void {
  if (aviso.name === 'DeprecationWarning' && aviso.message.includes('client is already executing a query')) {
    avisos.push(aviso);
  }
}

function recusarSeHouveAviso(): void {
  const aviso = avisos.shift();
  avisos.length = 0;
  if (aviso) {
    throw new Error('Consultas simultâneas na mesma conexão do banco: faça uma depois da outra.', { cause: aviso });
  }
}

beforeAll(() => {
  process.on('warning', guardarAviso);
});

afterEach(recusarSeHouveAviso);

afterAll(async () => {
  // O Node emite o 'warning' no próximo tick: espera o aviso de uma consulta feita na última limpeza chegar.
  await new Promise((resolver) => setImmediate(resolver));
  process.off('warning', guardarAviso);
  recusarSeHouveAviso();
});
