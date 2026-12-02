/**
 * TOKEN DE CONTEXTO: como um serviço sabe, com segurança, quem está pedindo.
 *
 * Fluxo (docs/arquitetura/seguranca-entre-servicos.md):
 *   1. O navegador/app manda o cookie de sessão ao GATEWAY.
 *   2. O gateway pede ao serviço de IDENTIDADE para trocar a sessão por um token de contexto.
 *      A identidade confere sessão, unidade ativa e vínculo AGORA, e assina o token.
 *   3. O gateway repassa o token ao serviço de destino (Authorization: Bearer ...).
 *   4. O serviço confere a assinatura com a CHAVE PÚBLICA da identidade (JWKS) e só então atende.
 *
 * Por que assinatura assimétrica (Ed25519): só a identidade tem a chave privada. Um serviço
 * comprometido consegue LER tokens, mas não consegue FABRICAR um token para outra unidade.
 * Por que 60 segundos: token vazado em log ou memória perde o valor rapidamente; a sessão
 * real continua sendo conferida pela identidade a cada requisição.
 */
import { randomUUID } from 'node:crypto';
import {
  createLocalJWKSet,
  createRemoteJWKSet,
  type JSONWebKeySet,
  type JWK,
  jwtVerify,
  SignJWT,
  importJWK,
} from 'jose';
import { z } from '@central/contratos';

export const EMISSOR_DO_CONTEXTO = 'central-identidade';
export const PUBLICO_DO_CONTEXTO = 'central-servicos';
export const TIPO_DO_TOKEN_DE_CONTEXTO = 'central-contexto+jwt';
export const VALIDADE_DO_CONTEXTO_EM_SEGUNDOS = 60;
const ALGORITMO = 'EdDSA';

/** O que o token afirma. Nomes curtos nas claims para o token ficar pequeno. */
const reivindicacoesSchema = z.object({
  sub: z.uuid(),
  uni: z.uuid(),
  pap: z.string().min(1).max(200),
  nom: z.string().min(1).max(200),
  sid: z.uuid(),
});

export interface ContextoAutenticado {
  usuarioId: string;
  unidadeId: string;
  /** Papel na unidade como gravado pelo Better Auth (pode ter vários, separados por vírgula). */
  papel: string;
  nome: string;
  sessaoId: string;
}

/** Assina um token de contexto. Usado SOMENTE pelo serviço de identidade. */
export async function emitirTokenDeContexto(chavePrivada: JWK, contexto: ContextoAutenticado): Promise<string> {
  if (!chavePrivada.kid) throw new Error('A chave privada de contexto precisa de "kid".');
  const chave = await importJWK(chavePrivada, ALGORITMO);
  return new SignJWT({
    uni: contexto.unidadeId,
    pap: contexto.papel,
    nom: contexto.nome,
    sid: contexto.sessaoId,
  })
    .setProtectedHeader({ alg: ALGORITMO, kid: chavePrivada.kid, typ: TIPO_DO_TOKEN_DE_CONTEXTO })
    .setIssuer(EMISSOR_DO_CONTEXTO)
    .setAudience(PUBLICO_DO_CONTEXTO)
    .setSubject(contexto.usuarioId)
    .setIssuedAt()
    .setExpirationTime(`${VALIDADE_DO_CONTEXTO_EM_SEGUNDOS}s`)
    .setJti(randomUUID())
    .sign(chave);
}

/** Converte a chave privada para o conjunto PÚBLICO publicado em /interno/jwks (nunca publica a parte privada). */
export function chavePublicaDe(chavePrivada: JWK): JWK {
  const { d: _privada, ...publica } = chavePrivada;
  return { ...publica, alg: ALGORITMO, use: 'sig' };
}

export type VerificadorDeContexto = (token: string) => Promise<ContextoAutenticado>;

export class TokenDeContextoInvalido extends Error {
  override readonly name = 'TokenDeContextoInvalido';
}

function criarVerificador(chaves: Parameters<typeof jwtVerify>[1]): VerificadorDeContexto {
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, chaves as never, {
        issuer: EMISSOR_DO_CONTEXTO,
        audience: PUBLICO_DO_CONTEXTO,
        algorithms: [ALGORITMO],
        typ: TIPO_DO_TOKEN_DE_CONTEXTO,
        requiredClaims: ['exp', 'iat', 'sub', 'jti'],
        // Pequena tolerância para relógios levemente diferentes entre containers.
        clockTolerance: 5,
        maxTokenAge: `${VALIDADE_DO_CONTEXTO_EM_SEGUNDOS + 30}s`,
      });
      const reivindicacoes = reivindicacoesSchema.parse(payload);
      return {
        usuarioId: reivindicacoes.sub,
        unidadeId: reivindicacoes.uni,
        papel: reivindicacoes.pap,
        nome: reivindicacoes.nom,
        sessaoId: reivindicacoes.sid,
      };
    } catch {
      // O motivo exato (expirado, assinatura, emissor...) não vai para o cliente.
      throw new TokenDeContextoInvalido('Token de contexto inválido.');
    }
  };
}

/** Produção: busca as chaves públicas na identidade e guarda em cache (troca de chave pelo "kid"). */
export function verificadorPorJwksRemoto(urlDoJwks: string): VerificadorDeContexto {
  return criarVerificador(
    createRemoteJWKSet(new URL(urlDoJwks), {
      timeoutDuration: 3_000,
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60_000,
    }),
  );
}

/** Testes (ou chaves distribuídas por configuração): conjunto de chaves local. */
export function verificadorPorJwksLocal(jwks: JSONWebKeySet): VerificadorDeContexto {
  return criarVerificador(createLocalJWKSet(jwks));
}
