/**
 * Aplica as migrações do serviço de execução (pasta ./drizzle) com o papel DONO do banco dele.
 * Uso: npm run banco:migrar -w @central/execucao   (lê BANCO_URL_MIGRACAO)
 */
import { fileURLToPath } from 'node:url';
import { migrar, migrarPelaLinhaDeComando } from '@central/nucleo/banco';

export const PASTA_DAS_MIGRACOES = fileURLToPath(new URL('../../drizzle', import.meta.url));

export function migrarExecucao(url: string): Promise<void> {
  return migrar(url, PASTA_DAS_MIGRACOES, 'execucao-migracao');
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  await migrarPelaLinhaDeComando(PASTA_DAS_MIGRACOES, 'execucao-migracao');
}
