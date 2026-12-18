/**
 * Pool de conexões PostgreSQL (node-postgres) com limites defensivos, igual para todos os serviços.
 */
import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { descreverErroParaLog } from '../erros/filtro-de-erros.js';
import type { BancoDrizzle } from './banco.js';

export interface OpcoesDoPool {
  url: string;
  maximo: number;
  /** Aparece em pg_stat_activity: identifica qual serviço está conectado. */
  nomeDaAplicacao: string;
  /**
   * Quanto esperar para abrir uma conexão (ou para conseguir uma do pool cheio). Passou disso, a requisição responde 503:
   * o filtro de erros reconhece a falha de conexão (docs/api/erros.md).
   */
  tempoParaConectarMs?: number;
}

export const TEMPO_PADRAO_PARA_CONECTAR_MS = 5_000;

export function criarPool(opcoes: OpcoesDoPool): pg.Pool {
  const pool = new pg.Pool({
    connectionString: opcoes.url,
    max: opcoes.maximo,
    application_name: opcoes.nomeDaAplicacao,
    // Limites que protegem o banco de consultas presas ou lentas (e de abuso):
    statement_timeout: 15_000, // nenhuma consulta de serviço deveria passar de 15 s
    idle_in_transaction_session_timeout: 30_000, // transação esquecida aberta segura locks
    connectionTimeoutMillis: opcoes.tempoParaConectarMs ?? TEMPO_PADRAO_PARA_CONECTAR_MS,
    idleTimeoutMillis: 30_000,
  });
  tratarErrosDasConexoes(pool, opcoes.nomeDaAplicacao);
  return pool;
}

/**
 * Quando o PostgreSQL encerra uma conexão (o `idle_in_transaction_session_timeout` acima, um reinício do banco ou
 * `pg_terminate_backend`), o node-postgres emite `error`. Sem ouvinte, o Node trata o evento como exceção e DERRUBA o
 * serviço. São dois emissores:
 * - o CLIENTE em uso (fora do pool, entre `connect()` e `release()`): o pool só o escuta enquanto ele está ocioso;
 * - o POOL, que repassa o erro de um cliente ocioso depois de descartá-lo.
 * Aqui só registra, sem a URL (que tem a senha): a consulta em andamento já falha com o próprio erro, o `release()`
 * descarta a conexão quebrada e o pool abre outra no próximo uso.
 */
function tratarErrosDasConexoes(pool: pg.Pool, aplicacao: string): void {
  const logger = new Logger('Banco');
  // Um ouvinte permanente em cada cliente cobre os dois casos e registra a queda uma vez só.
  pool.on('connect', (cliente) => {
    cliente.on('error', (erro: unknown) => {
      logger.warn('Conexão com o banco encerrada', { aplicacao, ...descreverErroParaLog(erro) });
    });
  });
  // O pool reemite o erro do cliente ocioso, já registrado pelo ouvinte acima: este só impede a queda.
  pool.on('error', () => undefined);
}

export function criarDrizzle(pool: pg.Pool, esquema: Record<string, unknown>): BancoDrizzle {
  return drizzle({ client: pool, schema: esquema });
}
