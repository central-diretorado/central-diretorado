/**
 * Logger dos serviços: o ConsoleLogger do próprio NestJS (sem dependência extra).
 *
 * - Produção: JSON de uma linha por evento (fácil de indexar em qualquer coletor de logs).
 * - Desenvolvimento: texto colorido.
 * - `redact`: mascara chaves sensíveis em QUALQUER profundidade dos objetos logados.
 *   Atenção: mensagens em texto NÃO são mascaradas. Regra do projeto: dados variáveis vão em
 *   objeto (segundo argumento), nunca interpolados na mensagem. Ver docs/seguranca/logs.md.
 */
import { ConsoleLogger, type LogLevel } from '@nestjs/common';

export const CHAVES_MASCARADAS = [
  'password',
  'senha',
  'novaSenha',
  'newPassword',
  'currentPassword',
  'token',
  'secret',
  'segredo',
  'authorization',
  'cookie',
  'set-cookie',
  'accessToken',
  'refreshToken',
  'idToken',
  'chave',
];

export type NivelDeLog = 'debug' | 'info' | 'warn' | 'error';

const NIVEIS: Record<NivelDeLog, LogLevel[]> = {
  debug: ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'],
  info: ['fatal', 'error', 'warn', 'log'],
  warn: ['fatal', 'error', 'warn'],
  error: ['fatal', 'error'],
};

export function criarLogger(opcoes: { servico: string; nivel: NivelDeLog; json: boolean }): ConsoleLogger {
  return new ConsoleLogger({
    json: opcoes.json,
    logLevels: NIVEIS[opcoes.nivel],
    redact: CHAVES_MASCARADAS,
    // Em vários serviços no mesmo coletor, o prefixo identifica a origem de cada linha.
    prefix: opcoes.servico,
  });
}
