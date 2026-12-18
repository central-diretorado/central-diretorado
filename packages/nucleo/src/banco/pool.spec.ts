import { createServer, type Server, type Socket } from 'node:net';
import { Logger } from '@nestjs/common';
import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ehBancoIndisponivel } from '../erros/erro-do-banco.js';
import { criarPool } from './pool.js';

// Porta sem banco: o teste não abre conexão; só emite os eventos que o node-postgres emitiria.
const URL_SEM_BANCO = 'postgres://teste:senha-do-teste@127.0.0.1:1/central';

/** Erro que o PostgreSQL manda ao encerrar a transação esquecida aberta (SQLSTATE 25P03). */
function erroDeTransacaoOciosa(): Error {
  return Object.assign(new Error('terminating connection due to idle-in-transaction timeout'), { code: '25P03' });
}

/** A consulta precisa falhar: devolve o erro do driver. */
async function falha(consulta: Promise<unknown>): Promise<Error> {
  try {
    await consulta;
  } catch (erro) {
    return erro as Error;
  }
  throw new Error('A consulta deveria ter falhado.');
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

  it('banco fora do ar: o erro real do driver é reconhecido como indisponibilidade (503)', async () => {
    expect(ehBancoIndisponivel(await falha(novoPool().query('select 1')))).toBe(true);
  });

  it('banco que aceita a conexão e não responde: passa do tempo de conexão e vira indisponibilidade', async () => {
    // Servidor TCP que aceita e fica calado: como o PostgreSQL num Docker sobrecarregado.
    const sockets: Socket[] = [];
    const calado: Server = createServer((socket) => sockets.push(socket));
    await new Promise<void>((pronto) => calado.listen(0, '127.0.0.1', pronto));
    const endereco = calado.address();
    if (endereco === null || typeof endereco === 'string') throw new Error('sem porta');
    try {
      const pool = criarPool({
        url: `postgres://teste:senha-do-teste@127.0.0.1:${endereco.port}/central`,
        maximo: 1,
        nomeDaAplicacao: 'equipe-teste',
        tempoParaConectarMs: 300,
      });
      abertos.push(pool);
      const [abrindo, naFila] = await Promise.all([
        falha(pool.query('select 1')),
        falha(pool.query('select 1')), // pool cheio: espera na fila
      ]);
      expect(abrindo.message).toBe('Connection terminated due to connection timeout');
      expect(naFila.message).toMatch(/connection timeout|timeout exceeded when trying to connect/);
      expect(ehBancoIndisponivel(abrindo)).toBe(true);
      expect(ehBancoIndisponivel(naFila)).toBe(true);
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise((fechado) => calado.close(fechado));
    }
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
