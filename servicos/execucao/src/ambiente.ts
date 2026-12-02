/**
 * Variáveis de ambiente do serviço de EXECUÇÃO (lista comentada: docs/guias/configuracao.md).
 * Sem mensageria por enquanto: as tarefas não publicam nem consomem eventos (o painel lê o resumo direto).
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
  PORTA: porta(3336),
  /** Papel de APLICAÇÃO do banco da execução (execucao_app), sujeito ao RLS. */
  BANCO_URL: urlDoBanco,
  BANCO_POOL_MAXIMO: z.coerce.number().int().min(1).max(100).default(10),
  /** Onde buscar a chave PÚBLICA que verifica os tokens de contexto (rota interna da identidade). */
  IDENTIDADE_JWKS_URL: urlHttp,
  /** Mesmas origens públicas do gateway (proteção CSRF em profundidade). */
  ORIGENS_CONFIAVEIS: listaSeparadaPorVirgula.default([]),
});

export type Ambiente = z.output<typeof esquema>;

export function lerAmbiente(variaveis: Record<string, string | undefined> = process.env): Ambiente {
  return validarAmbiente('execucao', esquema, variaveis);
}

export const AMBIENTE = Symbol('AMBIENTE');
