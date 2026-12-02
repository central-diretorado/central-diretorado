/**
 * Hash de senha com Argon2id.
 *
 * Por que não o padrão do Better Auth (scrypt): o Argon2id é a primeira recomendação da OWASP
 * (Password Storage Cheat Sheet) e os parâmetros abaixo seguem o mínimo recomendado lá:
 * 19 MiB de memória, 2 iterações, paralelismo 1. Decisão: docs/adr/0009-hash-de-senha-argon2id.md.
 *
 * O algoritmo padrão do @node-rs/argon2 já é o Argon2id (o teste de unidade confere o prefixo
 * "$argon2id$"). O hash guarda os próprios parâmetros, então aumentar o custo no futuro não
 * invalida senhas antigas.
 */
import { hash, verify } from '@node-rs/argon2';

export const PARAMETROS_ARGON2 = {
  memoryCost: 19_456, // KiB (19 MiB)
  timeCost: 2,
  parallelism: 1,
} as const;

export function gerarHashDeSenha(senha: string): Promise<string> {
  return hash(senha, PARAMETROS_ARGON2);
}

/** Compara em tempo constante (feito pela biblioteca). Hash corrompido conta como senha errada. */
export async function verificarSenha(hashGravado: string, senha: string): Promise<boolean> {
  try {
    return await verify(hashGravado, senha);
  } catch {
    return false;
  }
}
