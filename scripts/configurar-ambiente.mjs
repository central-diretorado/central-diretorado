#!/usr/bin/env node
/**
 * Gera os arquivos .env de DESENVOLVIMENTO a partir dos .env.exemplo, com segredos aleatórios.
 *
 *   npm run configurar             -> cria os que faltam (nunca sobrescreve um .env existente)
 *   npm run configurar -- --forcar -> recria todos (invalida sessões abertas e tokens locais)
 *
 * Por que um script: cada dev precisa de segredos PRÓPRIOS (nunca copiados de colega nem do git), e o
 * gateway e a identidade precisam compartilhar a MESMA chave interna. Fazer isso à mão gera erro.
 * Só usa node:crypto (nenhuma dependência). Guia: docs/guias/como-rodar.md
 */
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..');
const forcar = process.argv.includes('--forcar');

const segredo = () => randomBytes(48).toString('base64');
const { privateKey } = generateKeyPairSync('ed25519');
const chavePrivada = { ...privateKey.export({ format: 'jwk' }), kid: `dev-${randomUUID()}`, alg: 'EdDSA', use: 'sig' };

const valores = {
  BETTER_AUTH_SECRET: segredo(),
  CHAVE_DO_GATEWAY: segredo(),
  // Aspas simples: o valor é JSON (tem aspas duplas). Node (--env-file) e Docker Compose entendem.
  CONTEXTO_CHAVE_PRIVADA: `'${JSON.stringify(chavePrivada)}'`,
};

function preencher(texto) {
  return texto.replace(
    /^(BETTER_AUTH_SECRET|CHAVE_DO_GATEWAY|CONTEXTO_CHAVE_PRIVADA)=.*$/gm,
    (_linha, nome) => `${nome}=${valores[nome]}`,
  );
}

const destinos = [
  { exemplo: 'servicos/identidade/.env.exemplo', destino: 'servicos/identidade/.env' },
  { exemplo: 'servicos/equipe/.env.exemplo', destino: 'servicos/equipe/.env' },
  { exemplo: 'servicos/gateway/.env.exemplo', destino: 'servicos/gateway/.env' },
  { exemplo: 'apps/web/.env.exemplo', destino: 'apps/web/.env' },
  { exemplo: '.env.exemplo', destino: '.env' },
];

for (const { exemplo, destino } of destinos) {
  const caminho = join(raiz, destino);
  if (existsSync(caminho) && !forcar) {
    console.log(`= ${destino} já existe (mantido; use --forcar para recriar)`);
    continue;
  }
  writeFileSync(caminho, preencher(readFileSync(join(raiz, exemplo), 'utf8')), { mode: 0o600 });
  console.log(`+ ${destino} criado`);
}
console.log('\nPronto. Esses arquivos ficam fora do git (.gitignore). Nunca os envie para ninguém.');
