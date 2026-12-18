/**
 * Variáveis de ambiente do serviço de IDENTIDADE (lista comentada: docs/guias/configuracao.md).
 */
import {
  camposComuns,
  camposDoRegistroImutavel,
  exigirEmProducao,
  listaSeparadaPorVirgula,
  porta,
  segredo,
  tempoParaConectarAoBanco,
  urlDoBanco,
  validarAmbiente,
} from '@central/nucleo/ambiente';
import { z } from '@central/contratos';

/** Segredos de exemplo que NUNCA podem ir para produção (os dos arquivos .env.exemplo). */
const SEGREDOS_DE_EXEMPLO = ['troque-por-um-segredo-aleatorio-de-pelo-menos-32-caracteres'];

const chavePrivadaEd25519 = z
  .string()
  .transform((texto, ctx) => {
    try {
      return JSON.parse(texto) as unknown;
    } catch {
      ctx.addIssue({ code: 'custom', message: 'deve ser um JWK em JSON (gere com npm run configurar na raiz).' });
      return z.NEVER;
    }
  })
  .pipe(
    z.looseObject({
      kty: z.literal('OKP'),
      crv: z.literal('Ed25519'),
      x: z.string().min(1),
      d: z.string().min(1),
      kid: z.string().min(1),
    }),
  );

const esquema = z
  .object({
    ...camposComuns,
    PORTA: porta(3334),
    /** Papel de APLICAÇÃO do banco da identidade (identidade_app). */
    BANCO_URL: urlDoBanco,
    BANCO_POOL_MAXIMO: z.coerce.number().int().min(1).max(100).default(10),
    BANCO_TEMPO_PARA_CONECTAR_MS: tempoParaConectarAoBanco,
    /** Assina os cookies de sessão. Gere com: npx auth secret (ou npm run configurar na raiz). */
    BETTER_AUTH_SECRET: segredo(32),
    /** URL PÚBLICA por onde o navegador acessa a autenticação (o domínio da web). */
    BETTER_AUTH_URL: z.url(),
    /** URL pública da web, usada nos links de convite e de definição de senha. */
    WEB_URL: z.url(),
    /** Origens extras aceitas (além de BETTER_AUTH_URL): ex. "centraldiretorado://" do app. */
    ORIGENS_CONFIAVEIS: listaSeparadaPorVirgula.default([]),
    EMAIL_TRANSPORTE: z.enum(['console', 'desativado']).default('desativado'),
    VERIFICAR_SENHAS_VAZADAS: z.stringbool().optional(),
    /** Segredo compartilhado SÓ com o gateway: prova que a chamada veio dele. */
    CHAVE_DO_GATEWAY: segredo(32),
    /** Chave PRIVADA Ed25519 (JWK) que assina os tokens de contexto. Só este serviço a conhece. */
    CONTEXTO_CHAVE_PRIVADA: chavePrivadaEd25519,
    /** RabbitMQ com o usuário PRÓPRIO do serviço: só publica na troca de eventos (titular.eliminacao_pedida). */
    MENSAGERIA_URL: z.url({ protocol: /^amqps?$/, error: 'deve ser uma URL amqp(s)://...' }),
    /** Lista de pedidos atendidos (ADR 0032): o serviço não sobe sem o bucket com Object Lock. */
    ...camposDoRegistroImutavel,
  })
  .superRefine((a, ctx) => {
    const emProducao = a.NODE_ENV === 'production';
    exigirEmProducao(
      ctx,
      emProducao,
      !SEGREDOS_DE_EXEMPLO.includes(a.BETTER_AUTH_SECRET),
      'BETTER_AUTH_SECRET',
      'o segredo de exemplo não pode ser usado em produção.',
    );
    exigirEmProducao(
      ctx,
      emProducao,
      a.BETTER_AUTH_URL.startsWith('https://'),
      'BETTER_AUTH_URL',
      'use https em produção (cookies de sessão só trafegam com Secure).',
    );
    exigirEmProducao(ctx, emProducao, a.WEB_URL.startsWith('https://'), 'WEB_URL', 'use https em produção.');
    exigirEmProducao(
      ctx,
      emProducao,
      a.EMAIL_TRANSPORTE !== 'console',
      'EMAIL_TRANSPORTE',
      '"console" grava links com tokens nos logs; proibido em produção.',
    );
    exigirEmProducao(
      ctx,
      emProducao,
      !a.ORIGENS_CONFIAVEIS.some((o) => /^(http:|exp:)/.test(o)),
      'ORIGENS_CONFIAVEIS',
      'origens http:// e exp:// (Expo Go) são só para desenvolvimento.',
    );
    exigirEmProducao(
      ctx,
      emProducao,
      a.CHAVE_DO_GATEWAY !== a.BETTER_AUTH_SECRET,
      'CHAVE_DO_GATEWAY',
      'não reutilize o segredo da sessão como chave do gateway.',
    );
    exigirEmProducao(
      ctx,
      emProducao,
      !a.MENSAGERIA_URL.includes('guest:guest'),
      'MENSAGERIA_URL',
      'não use o usuário guest do RabbitMQ em produção.',
    );
  })
  .transform((a) => ({
    ...a,
    // Em produção a verificação de senhas vazadas fica LIGADA por padrão; nos demais, desligada.
    VERIFICAR_SENHAS_VAZADAS: a.VERIFICAR_SENHAS_VAZADAS ?? a.NODE_ENV === 'production',
  }));

export type Ambiente = z.output<typeof esquema>;

export function lerAmbiente(variaveis: Record<string, string | undefined> = process.env): Ambiente {
  return validarAmbiente('identidade', esquema, variaveis);
}

/** Origens confiáveis: a URL pública da autenticação + as extras configuradas. */
export function origensConfiaveis(ambiente: Ambiente): string[] {
  return [...new Set([new URL(ambiente.BETTER_AUTH_URL).origin, ...ambiente.ORIGENS_CONFIAVEIS])];
}

export const AMBIENTE = Symbol('AMBIENTE');
