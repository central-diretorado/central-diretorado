/**
 * Aplica as migrações do serviço de desenvolvimento (pasta ./drizzle) com o papel DONO do banco dele.
 * Uso: npm run banco:migrar -w @central/desenvolvimento   (lê BANCO_URL_MIGRACAO)
 */
import { fileURLToPath } from 'node:url';
import { migrar, migrarPelaLinhaDeComando } from '@central/nucleo/banco';

export const PASTA_DAS_MIGRACOES = fileURLToPath(new URL('../../drizzle', import.meta.url));

export function migrarDesenvolvimento(url: string): Promise<void> {
  return migrar(url, PASTA_DAS_MIGRACOES, 'desenvolvimento-migracao');
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  await migrarPelaLinhaDeComando(PASTA_DAS_MIGRACOES, 'desenvolvimento-migracao');
}
