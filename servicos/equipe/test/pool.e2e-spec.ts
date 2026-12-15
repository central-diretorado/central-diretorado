/**
 * O pool de conexões (criarPool, do @central/nucleo) diante de um PostgreSQL real que ENCERRA a conexão.
 * Antes da correção, o `error` emitido pelo node-postgres não tinha ouvinte, e o Node derrubava o serviço: a
 * transação esquecida aberta, encerrada pelo `idle_in_transaction_session_timeout`, bastava para isso.
 * Aqui o processo é o do vitest: sem o ouvinte, o erro sai como exceção não tratada e a execução falha.
 */
import { criarPool } from '@central/nucleo/banco';
import { Logger } from '@nestjs/common';
import pg from 'pg';
import { afterEach, describe, expect, inject, it, vi } from 'vitest';

const pools: pg.Pool[] = [];

function novoPool(): pg.Pool {
  const pool = criarPool({ url: inject('bancoUrl'), maximo: 1, nomeDaAplicacao: 'equipe-teste' });
  pools.push(pool);
  return pool;
}

function encerrada(cliente: pg.ClientBase): Promise<void> {
  return new Promise((resolver) => cliente.once('end', () => resolver()));
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(pools.splice(0).map((pool) => pool.end()));
});

describe('pool de conexões', () => {
  it('a transação esquecida aberta é encerrada pelo banco sem derrubar o serviço', async () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const pool = novoPool();
    const cliente = await pool.connect();
    const fim = encerrada(cliente);
    // O serviço usa 30 s; aqui, 100 ms na própria sessão, para o banco encerrar logo.
    await cliente.query(`set idle_in_transaction_session_timeout = '100ms'`);
    await cliente.query('begin');
    await fim;
    cliente.release();

    expect(aviso).toHaveBeenCalledWith(
      'Conexão com o banco encerrada',
      expect.objectContaining({ aplicacao: 'equipe-teste', tipo: 'banco', codigo: '25P03' }),
    );
    // O release descartou a conexão quebrada: a próxima consulta abre outra.
    const resultado = await pool.query<{ n: number }>('select 1 as n');
    expect(resultado.rows[0]!.n).toBe(1);
  });

  it('a conexão ociosa encerrada pelo banco sai do pool sem derrubar o serviço', async () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const pool = novoPool();
    const cliente = await pool.connect();
    const { rows } = await cliente.query<{ pid: number }>('select pg_backend_pid() as pid');
    const fim = encerrada(cliente);
    cliente.release();

    // Outra conexão do mesmo papel encerra a ociosa, como num reinício ou queda do banco.
    const outro = new pg.Client({ connectionString: inject('bancoUrl') });
    await outro.connect();
    try {
      await outro.query('select pg_terminate_backend($1)', [rows[0]!.pid]);
    } finally {
      await outro.end();
    }
    await fim;

    expect(aviso).toHaveBeenCalledWith(
      'Conexão com o banco encerrada',
      expect.objectContaining({ aplicacao: 'equipe-teste', tipo: 'banco', codigo: '57P01' }),
    );
    expect(pool.totalCount).toBe(0);
    const resultado = await pool.query<{ n: number }>('select 1 as n');
    expect(resultado.rows[0]!.n).toBe(1);
  });
});
