/**
 * Variáveis de ambiente do GATEWAY (lista comentada: docs/guias/configuracao.md).
 */
import {
  camposComuns,
  exigirEmProducao,
  listaSeparadaPorVirgula,
  porta,
  segredo,
  urlHttp,
  validarAmbiente,
} from '@central/nucleo/ambiente';
import { z } from '@central/contratos';

const esquema = z
  .object({
    ...camposComuns,
    PORTA: porta(3333),
    /** Endereços INTERNOS dos serviços (rede privada; nunca expostos à internet). */
    IDENTIDADE_URL: urlHttp,
    EQUIPE_URL: urlHttp,
    EXECUCAO_URL: urlHttp,
    DESENVOLVIMENTO_URL: urlHttp,
    /** Segredo compartilhado SÓ com a identidade: prova que a chamada veio do gateway. */
    CHAVE_DO_GATEWAY: segredo(32),
    /** Origens públicas que podem mandar requisições que alteram dados pelo navegador (a URL da web). */
    ORIGENS_CONFIAVEIS: listaSeparadaPorVirgula,
    /** IPs/CIDRs do proxy reverso (Caddy/balanceador) cujo X-Forwarded-For é confiável. Vazio = ninguém. */
    PROXIES_CONFIAVEIS: listaSeparadaPorVirgula.default([]),
    /** Tempo máximo esperando um serviço responder. */
    TEMPO_LIMITE_DOS_SERVICOS_MS: z.coerce.number().int().min(500).max(60_000).default(10_000),
  })
  .superRefine((a, ctx) => {
    const emProducao = a.NODE_ENV === 'production';
    exigirEmProducao(
      ctx,
      emProducao,
      a.ORIGENS_CONFIAVEIS.every((o) => o.startsWith('https://')),
      'ORIGENS_CONFIAVEIS',
      'use https em produção.',
    );
    exigirEmProducao(
      ctx,
      emProducao,
      a.PROXIES_CONFIAVEIS.length > 0,
      'PROXIES_CONFIAVEIS',
      'em produção o gateway fica atrás do proxy reverso: informe o IP/CIDR dele (o limite de tentativas depende do IP real do cliente).',
    );
  });

export type Ambiente = z.output<typeof esquema>;

export function lerAmbiente(variaveis: Record<string, string | undefined> = process.env): Ambiente {
  return validarAmbiente('gateway', esquema, variaveis);
}

export const AMBIENTE = Symbol('AMBIENTE');
