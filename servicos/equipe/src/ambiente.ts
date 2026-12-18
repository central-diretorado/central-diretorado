/**
 * Variáveis de ambiente do serviço de EQUIPE (lista comentada: docs/guias/configuracao.md).
 */
import {
  camposComuns,
  exigirEmProducao,
  listaSeparadaPorVirgula,
  porta,
  tempoParaConectarAoBanco,
  urlDoBanco,
  urlHttp,
  validarAmbiente,
} from '@central/nucleo/ambiente';
import { z } from '@central/contratos';

const esquema = z
  .object({
    ...camposComuns,
    PORTA: porta(3335),
    /** Papel de APLICAÇÃO do banco da equipe (equipe_app), sujeito ao RLS. */
    BANCO_URL: urlDoBanco,
    BANCO_POOL_MAXIMO: z.coerce.number().int().min(1).max(100).default(10),
    BANCO_TEMPO_PARA_CONECTAR_MS: tempoParaConectarAoBanco,
    /** Onde buscar a chave PÚBLICA que verifica os tokens de contexto (rota interna da identidade). */
    IDENTIDADE_JWKS_URL: urlHttp,
    /** RabbitMQ com o usuário PRÓPRIO do serviço: publica na troca de eventos e lê só a fila equipe.eventos. */
    MENSAGERIA_URL: z.url({ protocol: /^amqps?$/, error: 'deve ser uma URL amqp(s)://...' }),
    /** Mesmas origens públicas do gateway (proteção CSRF em profundidade). */
    ORIGENS_CONFIAVEIS: listaSeparadaPorVirgula.default([]),
  })
  .superRefine((a, ctx) => {
    const emProducao = a.NODE_ENV === 'production';
    exigirEmProducao(
      ctx,
      emProducao,
      !a.MENSAGERIA_URL.includes('guest:guest'),
      'MENSAGERIA_URL',
      'não use o usuário guest do RabbitMQ em produção.',
    );
  });

export type Ambiente = z.output<typeof esquema>;

export function lerAmbiente(variaveis: Record<string, string | undefined> = process.env): Ambiente {
  return validarAmbiente('equipe', esquema, variaveis);
}

export const AMBIENTE = Symbol('AMBIENTE');
