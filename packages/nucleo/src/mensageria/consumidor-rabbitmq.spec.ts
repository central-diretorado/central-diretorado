import { randomUUID } from 'node:crypto';
import { z } from '@central/contratos';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsumeMessage } from 'amqplib';
import type { Servico } from '@central/contratos';
import type { ContextoDaUnidade } from '../banco/banco.js';
import { ErroDoRegistroImutavel } from '../registro-imutavel/registro-imutavel.js';
import {
  AUTOR_DOS_EVENTOS,
  concluirMensagem,
  ConsumidorRabbitMq,
  definirTratador,
  ehErroPassageiro,
  type OpcoesDoConsumidor,
} from './consumidor-rabbitmq.js';

const UNIDADE = randomUUID();

function mensagem(campos: Record<string, unknown> = {}): Buffer {
  return Buffer.from(
    JSON.stringify({
      id: 'mensagem-1',
      tipo: 'teste.ocorrido',
      versao: 1,
      origem: 'identidade',
      unidadeId: UNIDADE,
      ocorridoEm: new Date().toISOString(),
      dados: { valor: 1 },
      ...campos,
    }),
  );
}

function montar({
  falha,
  repetida = false,
  publicador = 'identidade',
}: { falha?: unknown; repetida?: boolean; publicador?: Servico | readonly Servico[] } = {}) {
  const tratados: unknown[] = [];
  const contextos: ContextoDaUnidade[] = [];
  const tratador = definirTratador({
    tipo: 'teste.ocorrido',
    versoes: [1],
    publicador,
    dados: z.strictObject({ valor: z.number() }),
    tratar: async (_tx, envelope) => {
      tratados.push(envelope.dados);
      if (falha) throw falha;
    },
  });
  const banco = {
    naUnidade: async (contexto: ContextoDaUnidade, trabalho: (tx: unknown) => Promise<unknown>) => {
      contextos.push(contexto);
      return trabalho({});
    },
  } as unknown as OpcoesDoConsumidor['banco'];
  const caixaDeEntrada = {
    processInTransaction: async (_tx: unknown, _consumidor: string, _id: string, trabalho: () => Promise<unknown>) =>
      repetida ? { duplicate: true } : { duplicate: false, result: await trabalho() },
  } as unknown as OpcoesDoConsumidor['caixaDeEntrada'];
  const consumidor = new ConsumidorRabbitMq({
    url: 'amqp://teste:teste@localhost:5672/central',
    fila: 'teste.eventos',
    consumidor: 'teste',
    banco,
    caixaDeEntrada,
    tratadores: [tratador],
  });
  return { consumidor, tratados, contextos };
}

let avisos: unknown[][];
let erros: unknown[][];

beforeEach(() => {
  avisos = [];
  erros = [];
  vi.spyOn(Logger.prototype, 'warn').mockImplementation((...args: unknown[]) => void avisos.push(args));
  vi.spyOn(Logger.prototype, 'error').mockImplementation((...args: unknown[]) => void erros.push(args));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ConsumidorRabbitMq.processar', () => {
  it('trata o evento na unidade do envelope, com o autor dos eventos, e confirma', async () => {
    const { consumidor, tratados, contextos } = montar();
    await expect(consumidor.processar(mensagem(), 'identidade')).resolves.toBe('processada');
    expect(tratados).toEqual([{ valor: 1 }]);
    expect(contextos).toEqual([{ unidadeId: UNIDADE, usuarioId: '', ...AUTOR_DOS_EVENTOS }]);
  });

  it('mensagem já processada (mesmo id) é confirmada sem tratar de novo', async () => {
    const { consumidor, tratados } = montar({ repetida: true });
    await expect(consumidor.processar(mensagem(), 'identidade')).resolves.toBe('repetida');
    expect(tratados).toEqual([]);
  });

  it.each([
    ['conteúdo que não é JSON', Buffer.from('{quebrado'), 'identidade', 'envelope inválido'],
    ['envelope sem unidade', mensagem({ unidadeId: 'outra-coisa' }), 'identidade', 'envelope inválido'],
    ['tipo sem tratador', mensagem({ tipo: 'teste.desconhecido' }), 'identidade', 'tipo sem tratador'],
    ['versão desconhecida', mensagem({ versao: 2 }), 'identidade', 'versão desconhecida'],
    ['publicado por outro serviço', mensagem(), 'equipe', 'publicador não autorizado'],
    ['publicado sem user-id', mensagem(), undefined, 'publicador não autorizado'],
    ['origem que não é a do publicador', mensagem({ origem: 'equipe' }), 'identidade', 'publicador não autorizado'],
    ['dados fora do contrato', mensagem({ dados: { valor: 'Fulana' } }), 'identidade', 'dados inválidos'],
  ])('recusa %s, sem tratar e sem dados no log', async (_caso, conteudo, publicadoPor, motivo) => {
    const { consumidor, tratados } = montar();
    await expect(consumidor.processar(conteudo, publicadoPor)).resolves.toBe('recusada');
    expect(tratados).toEqual([]);
    expect(avisos).toEqual([['Evento recusado', expect.objectContaining({ fila: 'teste.eventos', motivo })]]);
    expect(JSON.stringify(avisos)).not.toContain('Fulana');
  });

  it('erro do banco que não passa sozinho (ex.: restrição) recusa a mensagem, para a fila de mortos', async () => {
    const falha = Object.assign(new Error('Failed query: insert ... params: Fulana'), {
      query: 'insert ...',
      params: ['Fulana'],
      cause: { code: '23514', constraint: 'anonimizacao_pendente_com_pessoa' },
    });
    const { consumidor } = montar({ falha });
    await expect(consumidor.processar(mensagem(), 'identidade')).resolves.toBe('recusada');
    expect(erros).toHaveLength(1);
    expect(erros[0]?.[0]).toBe('Evento recusado: falha ao tratar');
    expect(JSON.stringify(erros)).not.toContain('Fulana');
  });

  it('banco fora do ar adia a mensagem, para devolver à fila e tentar de novo', async () => {
    const { consumidor } = montar({
      falha: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
    });
    await expect(consumidor.processar(mensagem(), 'identidade')).resolves.toBe('adiada');
    expect(avisos[0]?.[0]).toBe('Evento adiado: o banco ou o registro imutável não respondeu');
  });

  it('registro imutável sem resposta adia a mensagem', async () => {
    const { consumidor } = montar({
      falha: new ErroDoRegistroImutavel('Sem resposta do registro imutável.', undefined, 'TimeoutError', true),
    });
    await expect(consumidor.processar(mensagem(), 'identidade')).resolves.toBe('adiada');
  });
});

describe('ConsumidorRabbitMq.processar com mais de um publicador', () => {
  const publicador = ['equipe', 'execucao'] as const;

  it.each(['equipe', 'execucao'] as const)('aceita o evento publicado por %s com a própria origem', async (servico) => {
    const { consumidor, tratados } = montar({ publicador });
    await expect(consumidor.processar(mensagem({ origem: servico }), servico)).resolves.toBe('processada');
    expect(tratados).toEqual([{ valor: 1 }]);
  });

  it.each([
    ['um serviço da lista com a origem de outro', mensagem({ origem: 'execucao' }), 'equipe'],
    ['um serviço fora da lista', mensagem({ origem: 'identidade' }), 'identidade'],
    ['sem user-id', mensagem({ origem: 'equipe' }), undefined],
  ])('recusa %s', async (_caso, conteudo, publicadoPor) => {
    const { consumidor, tratados } = montar({ publicador });
    await expect(consumidor.processar(conteudo, publicadoPor)).resolves.toBe('recusada');
    expect(tratados).toEqual([]);
    expect(avisos).toEqual([['Evento recusado', expect.objectContaining({ motivo: 'publicador não autorizado' })]]);
  });
});

describe('concluirMensagem', () => {
  const mensagemRecebida = { content: mensagem() } as ConsumeMessage;
  const canalFalso = () => ({
    ack: vi.fn<(mensagem: ConsumeMessage) => void>(),
    nack: vi.fn<(mensagem: ConsumeMessage, todasAte?: boolean, devolver?: boolean) => void>(),
  });

  it.each([
    ['processada', 'ack', []],
    ['repetida', 'ack', []],
    ['recusada', 'nack', [false, false]],
  ] as const)('%s: %s', async (desfecho, metodo, argumentos) => {
    const canal = canalFalso();
    await concluirMensagem(canal, mensagemRecebida, desfecho, { esperaMs: 0, aoFechar: new AbortController().signal });
    expect(canal[metodo]).toHaveBeenCalledWith(mensagemRecebida, ...argumentos);
  });

  it('adiada: espera e devolve à fila', async () => {
    const canal = canalFalso();
    const inicio = Date.now();
    await concluirMensagem(canal, mensagemRecebida, 'adiada', { esperaMs: 50, aoFechar: new AbortController().signal });
    expect(Date.now() - inicio).toBeGreaterThanOrEqual(45);
    expect(canal.nack).toHaveBeenCalledWith(mensagemRecebida, false, true);
    expect(canal.ack).not.toHaveBeenCalled();
  });

  it('adiada durante o desligamento: não devolve (o broker devolve quando o canal fecha)', async () => {
    const canal = canalFalso();
    const aoFechar = new AbortController();
    const concluindo = concluirMensagem(canal, mensagemRecebida, 'adiada', {
      esperaMs: 60_000,
      aoFechar: aoFechar.signal,
    });
    aoFechar.abort();
    await concluindo;
    expect(canal.nack).not.toHaveBeenCalled();
    expect(canal.ack).not.toHaveBeenCalled();
  });
});

describe('ehErroPassageiro', () => {
  it.each([
    ['conexão recusada', Object.assign(new Error('x'), { code: 'ECONNREFUSED' }), true],
    ['banco reiniciando (57P01)', { code: '57P01' }, true],
    ['falha de conexão (08006) dentro do erro do Drizzle', { message: 'Failed query', cause: { code: '08006' } }, true],
    ['conexão que caiu, sem SQLSTATE', { cause: new Error('Connection terminated unexpectedly') }, true],
    ['conflito de serialização (40001)', { code: '40001' }, true],
    ['violação de restrição (23514)', { code: '23514' }, false],
    ['sem permissão (42501)', { code: '42501' }, false],
    ['erro qualquer', new Error('inesperado'), false],
    ['registro imutável sem resposta', new ErroDoRegistroImutavel('x', undefined, 'TimeoutError', true), true],
    ['registro imutável com erro 503', new ErroDoRegistroImutavel('x', 503, 'SlowDown'), true],
    ['registro imutável com limite (429)', new ErroDoRegistroImutavel('x', 429), true],
    ['registro imutável recusou (403)', new ErroDoRegistroImutavel('x', 403, 'AccessDenied'), false],
    ['identificador fora do formato', new ErroDoRegistroImutavel('x'), false],
  ])('%s → %s', (_caso, erro, esperado) => {
    expect(ehErroPassageiro(erro)).toBe(esperado);
  });
});
