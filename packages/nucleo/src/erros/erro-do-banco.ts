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
