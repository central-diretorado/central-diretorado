/**
 * Aplica as migrações pendentes de um serviço com o papel DONO do banco dele.
 *
 * Por que é um comando separado e não algo que o serviço faz ao subir:
 * - o serviço roda com um papel SEM permissão de DDL (menor privilégio);
 * - com várias instâncias, cada uma tentaria migrar ao mesmo tempo.
 * Em produção, a migração é uma etapa do deploy de cada serviço (docs/guias/deploy.md).
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

export async function migrar(urlDoBanco: string, pastaDasMigracoes: string, nomeDaAplicacao: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: urlDoBanco, max: 1, application_name: nomeDaAplicacao });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder: pastaDasMigracoes });
  } finally {
    await pool.end();
  }
}

/** Ponto de entrada de linha de comando compartilhado pelos serviços (cada um passa a pasta dele). */
export async function migrarPelaLinhaDeComando(pastaDasMigracoes: string, nomeDaAplicacao: string): Promise<void> {
  const url = process.env['BANCO_URL_MIGRACAO'];
  if (!url) {
    console.error(
      'Defina BANCO_URL_MIGRACAO (conexão com o papel dono do banco do serviço). Ver docs/dados/migracoes.md.',
    );
    process.exit(1);
  }
  try {
    await migrar(url, pastaDasMigracoes, nomeDaAplicacao);
    console.log('Migrações aplicadas.');
  } catch (erro) {
    // Só a mensagem: o erro completo pode conter a URL de conexão com senha.
    console.error('Falha ao aplicar migrações:', erro instanceof Error ? erro.message : 'erro desconhecido');
    process.exit(1);
  }
}
