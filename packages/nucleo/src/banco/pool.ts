/**
 * Pool de conexões PostgreSQL (node-postgres) com limites defensivos, igual para todos os serviços.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { BancoDrizzle } from './banco.js';

export interface OpcoesDoPool {
  url: string;
  maximo: number;
  /** Aparece em pg_stat_activity: identifica qual serviço está conectado. */
  nomeDaAplicacao: string;
}

export function criarPool(opcoes: OpcoesDoPool): pg.Pool {
  return new pg.Pool({
    connectionString: opcoes.url,
    max: opcoes.maximo,
    application_name: opcoes.nomeDaAplicacao,
    // Limites que protegem o banco de consultas presas ou lentas (e de abuso):
    statement_timeout: 15_000, // nenhuma consulta de serviço deveria passar de 15 s
    idle_in_transaction_session_timeout: 30_000, // transação esquecida aberta segura locks
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
}

export function criarDrizzle(pool: pg.Pool, esquema: Record<string, unknown>): BancoDrizzle {
  return drizzle({ client: pool, schema: esquema });
}
