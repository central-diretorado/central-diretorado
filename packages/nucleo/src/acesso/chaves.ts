/**
 * Geração do par de chaves Ed25519 do token de contexto (sem dependência externa: node:crypto).
 * Usado pelo script de configuração do ambiente de desenvolvimento e pelos testes.
 * Em produção, a chave privada é gerada uma vez e guardada no cofre de segredos (docs/guias/deploy.md).
 */
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { JWK } from 'jose';

export function gerarChavePrivadaDeContexto(kid: string = randomUUID()): JWK {
  const { privateKey } = generateKeyPairSync('ed25519');
  const jwk = privateKey.export({ format: 'jwk' }) as JWK;
  return { ...jwk, kid, alg: 'EdDSA', use: 'sig' };
}
