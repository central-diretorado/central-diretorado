import {
  type ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  Logger,
  MethodNotAllowedException,
  NotFoundException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { descreverErroParaLog, FiltroDeErros, montarProblema } from './filtro-de-erros.js';

/** Como o Drizzle embrulha a falha do driver: a mensagem junta o SQL e os parâmetros (dados pessoais). */
function consultaQueFalhou(causa: unknown): Error {
  return Object.assign(new Error('Failed query: insert into compromisso ... params: Fulana'), {
    query: 'insert into compromisso ...',
    params: ['Fulana'],
    cause: causa,
  });
}

describe('montarProblema', () => {
  it('erro inesperado vira 500 genérico, sem mensagem interna', () => {
    const problema = montarProblema(new Error('senha do banco: xyz; tabela user'), 'req-1');
    expect(problema).toEqual({
      type: 'about:blank',
      title: 'Erro interno',
      status: 500,
      detail: 'Ocorreu um erro inesperado. Se persistir, informe o código da requisição ao suporte.',
      codigo: 'ERRO_INTERNO',
      requisicaoId: 'req-1',
    });
  });

  it('mantém código e mensagem das exceções da aplicação', () => {
    const problema = montarProblema(
      new ForbiddenException({ codigo: 'SEM_PERMISSAO', message: 'Seu papel não permite.' }),
      'req-2',
    );
    expect(problema).toMatchObject({ status: 403, codigo: 'SEM_PERMISSAO', detail: 'Seu papel não permite.' });
  });

  it('inclui os erros por campo da validação', () => {
    const problema = montarProblema(
      new BadRequestException({
        codigo: 'VALIDACAO',
        message: 'Inválido',
        erros: [{ campo: 'nome', mensagem: 'curto' }],
      }),
      'req-3',
    );
    expect(problema.erros).toEqual([{ campo: 'nome', mensagem: 'curto' }]);
  });

  it('troca a mensagem padrão em inglês do 404 de rota', () => {
    expect(montarProblema(new NotFoundException('Cannot GET /api/x'), 'r').detail).toBe('Recurso não encontrado.');
  });

  it('exceção sem codigo (do framework ou de biblioteca) recebe o texto padrão em português', () => {
    const problema = montarProblema(new MethodNotAllowedException('Method Not Allowed: internal detail'), 'r');
    expect(problema).toMatchObject({
      status: 405,
      codigo: 'METODO_NAO_PERMITIDO',
      detail: 'Método não permitido para este recurso.',
    });
    expect(JSON.stringify(problema)).not.toContain('internal');
  });

  it.each([
    'Cross-origin request detected from Sec-Fetch-Site header',
    'Cross-origin request detected, and/or browser is out of date: Sec-Fetch-Site is missing, and Origin does not match Host',
  ])('recusa de CSRF do Nest ganha codigo próprio e texto em português (%s)', (mensagemDoNest) => {
    expect(montarProblema(new ForbiddenException(mensagemDoNest), 'r')).toMatchObject({
      status: 403,
      codigo: 'ORIGEM_RECUSADA',
      detail: 'Requisição de outra origem recusada. Acesse o sistema pelo endereço oficial.',
    });
  });

  it('erros do Fastify anteriores ao Nest saem com texto em português', () => {
    expect(montarProblema({ code: 'FST_ERR_CTP_INVALID_MEDIA_TYPE' }, 'r')).toMatchObject({
      status: 415,
      codigo: 'TIPO_DE_CONTEUDO_NAO_SUPORTADO',
      detail: 'Envie os dados em JSON (Content-Type: application/json).',
    });
  });

  it('traduz erros conhecidos do PostgreSQL sem expor dados', () => {
    const duplicado = { code: '23505', constraint: 'x', detail: 'Key (email)=(fulana@exemplo.com) already exists.' };
    const problema = montarProblema(
      { name: 'DrizzleQueryError', message: 'Failed query ... params: fulana', cause: duplicado },
      'r',
    );
    expect(problema.status).toBe(409);
    expect(JSON.stringify(problema)).not.toContain('fulana');
    expect(montarProblema({ cause: { code: '22P02' } }, 'r').status).toBe(400);
  });

  it('limite de requisições vira 429 com mensagem em português', () => {
    expect(montarProblema(new ThrottlerException(), 'r')).toMatchObject({ status: 429, codigo: 'MUITAS_REQUISICOES' });
  });

  it('banco lento para conectar vira 503 que pode ser repetido, sem SQL nem parâmetros', () => {
    const problema = montarProblema(
      consultaQueFalhou(new Error('Connection terminated due to connection timeout')),
      'req-503',
    );
    expect(problema).toEqual({
      type: 'about:blank',
      title: 'Serviço indisponível',
      status: 503,
      detail: 'O serviço está temporariamente indisponível. Tente de novo em instantes.',
      codigo: 'INDISPONIVEL',
      requisicaoId: 'req-503',
    });
  });

  it('banco fora do ar, reiniciando ou sem conexões livres também vira 503', () => {
    const casos: unknown[] = [
      new Error('timeout exceeded when trying to connect'),
      consultaQueFalhou(new Error('Connection terminated unexpectedly')),
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' }),
      consultaQueFalhou({ code: '57P01' }), // o banco está desligando
      consultaQueFalhou({ code: '57P03' }), // ainda não aceita conexões
      consultaQueFalhou({ code: '08006' }), // falha de conexão
      consultaQueFalhou({ code: '53300' }), // conexões esgotadas
    ];
    for (const erro of casos) expect(montarProblema(erro, 'r').status).toBe(503);
  });

  it('erro qualquer que só menciona conexão continua 500: o texto do driver precisa ser exato', () => {
    expect(montarProblema(new Error('falhou: Connection terminated unexpectedly'), 'r').status).toBe(500);
    expect(montarProblema(consultaQueFalhou({ code: '23505' }), 'r').status).toBe(409);
  });
});

describe('FiltroDeErros', () => {
  afterEach(() => vi.restoreAllMocks());

  interface RespostaFalsa {
    status(codigo: number): RespostaFalsa;
    header(nome: string, valor: string): RespostaFalsa;
    send(corpo: unknown): RespostaFalsa;
  }

  function responder(erro: unknown) {
    const enviado: { status?: number; cabecalhos: Record<string, string> } = { cabecalhos: {} };
    const resposta: RespostaFalsa = {
      status(codigo) {
        enviado.status = codigo;
        return resposta;
      },
      header(nome, valor) {
        enviado.cabecalhos[nome] = valor;
        return resposta;
      },
      send: () => resposta,
    };
    const requisicao = { id: 'req-1', method: 'POST', routeOptions: { url: '/api/agenda' } };
    const host = {
      switchToHttp: () => ({ getRequest: () => requisicao, getResponse: () => resposta }),
    } as unknown as ArgumentsHost;
    new FiltroDeErros().catch(erro, host);
    return enviado;
  }

  it('banco indisponível: 503 com Retry-After e log próprio, sem SQL nem parâmetros', () => {
    const erroNoLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const enviado = responder(consultaQueFalhou(new Error('Connection terminated due to connection timeout')));
    expect(enviado.status).toBe(503);
    expect(enviado.cabecalhos['retry-after']).toBe('5');
    expect(erroNoLog).toHaveBeenCalledWith(
      'Banco indisponível na requisição',
      expect.objectContaining({ requisicaoId: 'req-1', rota: '/api/agenda' }),
    );
    expect(JSON.stringify(erroNoLog.mock.calls)).not.toMatch(/Fulana|insert into/);
  });

  it('erro inesperado continua 500, sem Retry-After', () => {
    const erroNoLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const enviado = responder(new Error('defeito'));
    expect(enviado.status).toBe(500);
    expect(enviado.cabecalhos['retry-after']).toBeUndefined();
    expect(erroNoLog).toHaveBeenCalledWith('Erro não tratado na requisição', expect.anything());
  });
});

describe('descreverErroParaLog', () => {
  it('de erro do banco registra só SQLSTATE e restrição (nunca SQL nem parâmetros)', () => {
    const erro = {
      message: 'Failed query: select ... params: fulana@exemplo.com',
      cause: { code: '23505', constraint: 'user_email_unique', table: 'user', detail: 'fulana@exemplo.com' },
    };
    const descricao = descreverErroParaLog(erro);
    expect(descricao).toEqual({ tipo: 'banco', codigo: '23505', restricao: 'user_email_unique', tabela: 'user' });
    expect(JSON.stringify(descricao)).not.toContain('fulana');
  });

  it('de consulta que falhou sem SQLSTATE (conexão caiu) registra só a causa, sem SQL nem parâmetros', () => {
    // Como o DrizzleQueryError: a mensagem junta o SQL e os parâmetros.
    const erro = Object.assign(new Error('Failed query: update consultora set nome = $1\nparams: Fulana'), {
      query: 'update consultora set nome = $1',
      params: ['Fulana'],
      cause: new Error('Connection terminated unexpectedly'),
    });
    const descricao = descreverErroParaLog(erro);
    expect(descricao).toMatchObject({
      tipo: 'consulta',
      causa: { tipo: 'Error', mensagem: 'Connection terminated unexpectedly' },
    });
    expect(JSON.stringify(descricao)).not.toMatch(/Fulana|update consultora/);
  });
});
