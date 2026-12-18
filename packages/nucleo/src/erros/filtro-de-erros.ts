/**
 * Filtro global de erros: toda resposta de erro sai no formato Problem Details (RFC 9457),
 * com `codigo` estável e `requisicaoId` para correlacionar com o log.
 *
 * Regras de segurança (docs/api/erros.md):
 * - erro 5xx NUNCA expõe mensagem interna, stack trace, SQL ou nome de tabela ao cliente;
 * - o detalhe técnico vai para o log, identificado pelo requisicaoId;
 * - erros do banco conhecidos viram 4xx com mensagem genérica (sem dados);
 * - banco fora do ar ou lento para conectar vira 503 com `Retry-After`: a requisição pode ser repetida.
 */
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Problema } from '@central/contratos';
import { ThrottlerException } from '@nestjs/throttler';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ehBancoIndisponivel, extrairErroDoBanco, SQLSTATE } from './erro-do-banco.js';

/** Segundos sugeridos no `Retry-After` do 503: o pool reabre a conexão na próxima requisição. */
export const SEGUNDOS_PARA_TENTAR_DE_NOVO = 5;

const TITULOS: Record<number, string> = {
  400: 'Requisição inválida',
  401: 'Não autenticado',
  403: 'Acesso negado',
  404: 'Não encontrado',
  405: 'Método não permitido',
  409: 'Conflito',
  413: 'Conteúdo grande demais',
  415: 'Tipo de conteúdo não suportado',
  422: 'Não foi possível processar',
  429: 'Muitas requisições',
  500: 'Erro interno',
  503: 'Serviço indisponível',
};

const CODIGOS_PADRAO: Record<number, string> = {
  400: 'REQUISICAO_INVALIDA',
  401: 'NAO_AUTENTICADO',
  403: 'ACESSO_NEGADO',
  404: 'NAO_ENCONTRADO',
  405: 'METODO_NAO_PERMITIDO',
  409: 'CONFLITO',
  413: 'CONTEUDO_GRANDE_DEMAIS',
  415: 'TIPO_DE_CONTEUDO_NAO_SUPORTADO',
  422: 'NAO_PROCESSAVEL',
  429: 'MUITAS_REQUISICOES',
  500: 'ERRO_INTERNO',
  503: 'INDISPONIVEL',
};

/**
 * Texto em português para erros que NÃO saíram do nosso código: exceções do Nest, do Fastify ou de
 * bibliotecas, que vêm com mensagem em inglês e às vezes com detalhes internos. Toda exceção lançada pelo
 * nosso código tem `codigo`; a que chega sem ele recebe este texto (docs/api/erros.md).
 */
const DETALHES_PADRAO: Record<number, string> = {
  400: 'A requisição não pôde ser entendida. Verifique os dados enviados.',
  401: 'Entre na sua conta para continuar.',
  403: 'Acesso negado.',
  404: 'Recurso não encontrado.',
  405: 'Método não permitido para este recurso.',
  409: 'A operação conflita com o estado atual do registro.',
  413: 'O conteúdo enviado é grande demais.',
  415: 'Envie os dados em JSON (Content-Type: application/json).',
  422: 'Não foi possível processar os dados enviados.',
  429: 'Muitas tentativas em pouco tempo. Aguarde um pouco e tente de novo.',
};

/**
 * A proteção de CSRF do Nest (`app.enableCsrfProtection`) recusa com ForbiddenException e texto fixo em
 * inglês, sem opção para trocá-lo. Reconhecemos o texto para dar um `codigo` próprio a esse evento de
 * segurança. Se o Nest mudar o texto, a resposta continua sendo um 403 genérico, e o teste do gateway
 * (`gateway.e2e-spec.ts`) acusa a mudança.
 */
const RECUSA_DE_CSRF_DO_NEST = /^Cross-origin request detected/;

/** Erros do Fastify anteriores ao Nest (corpo inválido, grande demais, tipo não suportado). */
const ERROS_DO_FASTIFY: Record<string, number> = {
  FST_ERR_CTP_INVALID_MEDIA_TYPE: 415,
  FST_ERR_CTP_BODY_TOO_LARGE: 413,
  FST_ERR_CTP_INVALID_JSON_BODY: 400,
  FST_ERR_CTP_EMPTY_JSON_BODY: 400,
  FST_ERR_CTP_INVALID_CONTENT_LENGTH: 400,
};

type CorpoDaExcecao = { message?: unknown; codigo?: unknown; erros?: unknown };

export function montarProblema(erro: unknown, requisicaoId: string): Problema {
  let status = HttpStatus.INTERNAL_SERVER_ERROR as number;
  let detalhe: string | undefined;
  let codigo: string | undefined;
  let erros: Problema['erros'];

  if (erro instanceof ThrottlerException) {
    status = 429;
    detalhe = DETALHES_PADRAO[429];
  } else if (erro instanceof HttpException) {
    status = erro.getStatus();
    const resposta = erro.getResponse();
    if (typeof resposta === 'string') {
      detalhe = resposta;
    } else if (typeof resposta === 'object' && resposta !== null) {
      const corpo = resposta as CorpoDaExcecao;
      if (typeof corpo.message === 'string') detalhe = corpo.message;
      if (typeof corpo.codigo === 'string') codigo = corpo.codigo;
      if (Array.isArray(corpo.erros)) erros = corpo.erros as Problema['erros'];
    }
    if (!codigo) {
      // Sem `codigo`, a exceção não é nossa: o texto dela (em inglês, como "Cannot GET /x") não vai ao cliente.
      if (status === 403 && detalhe !== undefined && RECUSA_DE_CSRF_DO_NEST.test(detalhe)) {
        codigo = 'ORIGEM_RECUSADA';
        detalhe = 'Requisição de outra origem recusada. Acesse o sistema pelo endereço oficial.';
      } else {
        detalhe = DETALHES_PADRAO[status];
      }
    }
  } else {
    const codigoFastify = (erro as { code?: unknown } | null)?.code;
    const erroDoBanco = extrairErroDoBanco(erro);
    if (ehBancoIndisponivel(erro)) {
      status = 503;
    } else if (typeof codigoFastify === 'string' && codigoFastify in ERROS_DO_FASTIFY) {
      status = ERROS_DO_FASTIFY[codigoFastify] ?? 400;
      detalhe = DETALHES_PADRAO[status];
    } else if (erroDoBanco?.codigo === SQLSTATE.TEXTO_INVALIDO_PARA_O_TIPO) {
      status = 400;
      detalhe = 'Algum valor enviado está em formato inválido.';
    } else if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_CHECK) {
      status = 400;
      detalhe = 'Algum valor enviado não respeita as regras do cadastro.';
    } else if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE) {
      status = 409;
      detalhe = 'Já existe um registro com esses dados.';
    } else if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_CHAVE_ESTRANGEIRA) {
      status = 422;
      detalhe = 'Um dos registros referenciados não existe nesta unidade.';
    }
  }

  // 5xx: resposta sempre genérica. O detalhe real fica só no log.
  if (status >= 500) {
    detalhe =
      status === 503
        ? 'O serviço está temporariamente indisponível. Tente de novo em instantes.'
        : 'Ocorreu um erro inesperado. Se persistir, informe o código da requisição ao suporte.';
    codigo = CODIGOS_PADRAO[status] ?? 'ERRO_INTERNO';
    erros = undefined;
  }

  return {
    type: 'about:blank',
    title: TITULOS[status] ?? 'Erro',
    status,
    ...(detalhe ? { detail: detalhe } : {}),
    codigo: codigo ?? CODIGOS_PADRAO[status] ?? 'ERRO',
    requisicaoId,
    ...(erros ? { erros } : {}),
  };
}

/** Descrição de erro SEGURA para log: sem SQL nem parâmetros (que podem conter dados pessoais). */
export function descreverErroParaLog(erro: unknown): Record<string, unknown> {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (erroDoBanco) return { tipo: 'banco', ...erroDoBanco };
  // Consulta do Drizzle que falhou sem SQLSTATE (ex.: a conexão caiu no meio): a mensagem traz o SQL e os parâmetros.
  // Fica só a causa, que diz o que aconteceu.
  if (ehConsultaQueFalhou(erro)) return { tipo: 'consulta', causa: descreverErroParaLog(erro.cause) };
  if (erro instanceof Error) return { tipo: erro.name, mensagem: erro.message, pilha: erro.stack };
  return { tipo: typeof erro };
}

function ehConsultaQueFalhou(erro: unknown): erro is Error & { cause: unknown } {
  return erro instanceof Error && 'query' in erro && 'params' in erro;
}

@Catch()
export class FiltroDeErros implements ExceptionFilter {
  private readonly logger = new Logger('Erros');

  catch(erro: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const requisicao = http.getRequest<FastifyRequest>();
    const resposta = http.getResponse<FastifyReply>();
    const problema = montarProblema(erro, requisicao.id);

    const rota = requisicao.routeOptions?.url ?? '(rota desconhecida)';
    if (problema.status >= 500 && erro instanceof HttpException) {
      // 5xx DELIBERADO (ex.: 503 de prontidão enquanto uma dependência sobe): aviso, sem pilha.
      this.logger.warn('Resposta de indisponibilidade', {
        requisicaoId: requisicao.id,
        metodo: requisicao.method,
        rota,
        status: problema.status,
      });
    } else if (problema.status === 503) {
      // Banco fora do ar ou lento para conectar: não é defeito do código, mas precisa ser visto (alerta de operação).
      this.logger.error('Banco indisponível na requisição', {
        requisicaoId: requisicao.id,
        metodo: requisicao.method,
        rota,
        erro: descreverErroParaLog(erro),
      });
    } else if (problema.status >= 500) {
      this.logger.error('Erro não tratado na requisição', {
        requisicaoId: requisicao.id,
        metodo: requisicao.method,
        rota,
        erro: descreverErroParaLog(erro),
      });
    } else if (problema.status === 403 || problema.status === 401) {
      // Evento de segurança: útil para detectar varredura/tentativas (OWASP ASVS V7).
      this.logger.warn('Acesso recusado', {
        requisicaoId: requisicao.id,
        metodo: requisicao.method,
        rota,
        status: problema.status,
        codigo: problema.codigo,
        usuarioId: requisicao.contexto?.usuarioId,
      });
    }

    if (problema.status === 503) void resposta.header('retry-after', String(SEGUNDOS_PARA_TENTAR_DE_NOVO));
    void resposta
      .status(problema.status)
      .header('content-type', 'application/problem+json; charset=utf-8')
      .header('cache-control', 'no-store')
      .send(problema);
  }
}
