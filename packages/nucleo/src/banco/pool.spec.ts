import { Logger } from '@nestjs/common';
import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarPool } from './pool.js';

// Porta sem banco: o teste não abre conexão; só emite os eventos que o node-postgres emitiria.
const URL_SEM_BANCO = 'postgres://teste:senha-do-teste@127.0.0.1:1/central';

/** Erro que o PostgreSQL manda ao encerrar a transação esquecida aberta (SQLSTATE 25P03). */
function erroDeTransacaoOciosa(): Error {
  return Object.assign(new Error('terminating connection due to idle-in-transaction timeout'), { code: '25P03' });
}

describe('criarPool', () => {
  const abertos: pg.Pool[] = [];
  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(abertos.splice(0).map((pool) => pool.end()));
  });

  function novoPool(): pg.Pool {
    const pool = criarPool({ url: URL_SEM_BANCO, maximo: 1, nomeDaAplicacao: 'equipe-teste' });
    abertos.push(pool);
    return pool;
  }

  it('o banco encerrar uma conexão em uso vai para o log e não derruba o processo', () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const pool = novoPool();
    const cliente = new pg.Client();
    pool.emit('connect', cliente);

    // Sem ouvinte, emit('error') lança a exceção: é o que derrubava o serviço.
    expect(() => cliente.emit('error', erroDeTransacaoOciosa())).not.toThrow();
    expect(aviso).toHaveBeenCalledWith(
      'Conexão com o banco encerrada',
      expect.objectContaining({ aplicacao: 'equipe-teste', tipo: 'banco', codigo: '25P03' }),
    );
  });

  it('o erro de uma conexão ociosa, que o pool repassa, não derruba o processo', () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const pool = novoPool();

    expect(() => pool.emit('error', erroDeTransacaoOciosa(), new pg.Client())).not.toThrow();
  });

  it('o log não leva a URL de conexão, que tem a senha', () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const pool = novoPool();
    const cliente = new pg.Client();
    pool.emit('connect', cliente);

    cliente.emit('error', new Error('Connection terminated unexpectedly'));
    expect(aviso).toHaveBeenCalledOnce();
    expect(JSON.stringify(aviso.mock.calls)).not.toContain('senha-do-teste');
  });
});
