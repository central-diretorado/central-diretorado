/**
 * Variáveis de ambiente do serviço de DESENVOLVIMENTO (lista comentada: docs/guias/configuracao.md).
 * Sem mensageria por enquanto: a Universidade MK não publica nem consome eventos (ADR 0026).
 */
import {
  camposComuns,
  listaSeparadaPorVirgula,
  porta,
  urlDoBanco,
  urlHttp,
  validarAmbiente,
} from '@central/nucleo/ambiente';
import { z } from '@central/contratos';

const esquema = z.object({
  ...camposComuns,
  PORTA: porta(3337),
  /** Papel de APLICAÇÃO do banco do desenvolvimento (desenvolvimento_app), sujeito ao RLS. */
  BANCO_URL: urlDoBanco,
  BANCO_POOL_MAXIMO: z.coerce.number().int().min(1).max(100).default(10),
  /** Onde buscar a chave PÚBLICA que verifica os tokens de contexto (rota interna da identidade). */
  IDENTIDADE_JWKS_URL: urlHttp,
  /** Mesmas origens públicas do gateway (proteção CSRF em profundidade). */
  ORIGENS_CONFIAVEIS: listaSeparadaPorVirgula.default([]),
});

export type Ambiente = z.output<typeof esquema>;

export function lerAmbiente(variaveis: Record<string, string | undefined> = process.env): Ambiente {
  return validarAmbiente('desenvolvimento', esquema, variaveis);
}

export const AMBIENTE = Symbol('AMBIENTE');
