/**
 * Utilitários para reconhecer erros do PostgreSQL sem vazar dados.
 *
 * O Drizzle embrulha o erro do driver (DrizzleQueryError) e a mensagem dele contém o SQL e os
 * PARÂMETROS da consulta (dados pessoais). Por isso nunca logamos a mensagem crua: extraímos só o
 * código SQLSTATE e o nome da restrição, que bastam para diagnosticar.
 */

export interface ErroDoBanco {
  /** SQLSTATE (ex.: 23505 = valor duplicado). */
  codigo: string;
  restricao?: string;
  tabela?: string;
}

export const SQLSTATE = {
  VIOLACAO_DE_UNICIDADE: '23505',
  VIOLACAO_DE_CHAVE_ESTRANGEIRA: '23503',
  VIOLACAO_DE_CHECK: '23514',
  VIOLACAO_DE_NOT_NULL: '23502',
  TEXTO_INVALIDO_PARA_O_TIPO: '22P02',
  VIOLACAO_DE_RLS: '42501',
} as const;

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null;
}

/**
 * Falha de CONEXÃO com o banco (não de consulta): o node-postgres e o pg-pool não dão código a esses erros, só estes
 * textos fixos. Se uma versão nova mudar o texto, a falha volta a ser 500 (e o teste do filtro acusa).
 */
const MENSAGENS_DE_FALHA_DE_CONEXAO = new Set([
  'timeout exceeded when trying to connect', // pg-pool: pool cheio por mais que o tempo de conexão
  'Connection terminated due to connection timeout', // pg-pool: abrir a conexão passou do tempo
  'Connection terminated unexpectedly', // pg: o banco fechou a conexão no meio
  'Connection terminated',
]);

/** Erros de socket do Node ao falar com o banco (fora do ar, reiniciando, rede). */
const CODIGOS_DE_SOCKET = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);

/**
 * SQLSTATE de banco indisponível: classe 08 (exceção de conexão), 57P01 a 57P03 (desligando, reiniciando, ainda não
 * aceita conexões) e 53300 (conexões esgotadas).
 */
function ehSqlstateDeIndisponibilidade(codigo: string): boolean {
  return /^08[0-9A-Z]{3}$/.test(codigo) || ['57P01', '57P02', '57P03', '53300'].includes(codigo);
}

/**
 * O banco não respondeu (conexão recusada, caída ou lenta demais para abrir): a requisição não tem culpa e pode ser
 * repetida. O filtro de erros responde 503 com `Retry-After`, não 500. Procura na cadeia de `cause`, como o Drizzle
 * embrulha o erro do driver.
 */
export function ehBancoIndisponivel(erro: unknown): boolean {
  let atual: unknown = erro;
  for (let profundidade = 0; profundidade < 5 && ehObjeto(atual); profundidade++) {
    const codigo = atual['code'];
    if (typeof codigo === 'string' && (CODIGOS_DE_SOCKET.has(codigo) || ehSqlstateDeIndisponibilidade(codigo))) {
      return true;
    }
    if (atual instanceof Error && MENSAGENS_DE_FALHA_DE_CONEXAO.has(atual.message)) return true;
    atual = atual['cause'];
  }
  return false;
}

/** Procura, na cadeia de `cause`, um erro com cara de erro do PostgreSQL (tem `code` de 5 caracteres). */
export function extrairErroDoBanco(erro: unknown): ErroDoBanco | undefined {
  let atual: unknown = erro;
  for (let profundidade = 0; profundidade < 5 && ehObjeto(atual); profundidade++) {
    const codigo = atual['code'];
    if (typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)) {
      const restricao = atual['constraint'];
      const tabela = atual['table'];
      return {
        codigo,
        ...(typeof restricao === 'string' ? { restricao } : {}),
        ...(typeof tabela === 'string' ? { tabela } : {}),
      };
    }
    atual = atual['cause'];
  }
  return undefined;
}
