import { BadRequestException, ForbiddenException, MethodNotAllowedException, NotFoundException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { describe, expect, it } from 'vitest';
import { descreverErroParaLog, montarProblema } from './filtro-de-erros.js';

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
