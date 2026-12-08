#!/usr/bin/env node
/**
 * Gera os arquivos .env de DESENVOLVIMENTO a partir dos .env.exemplo, com segredos aleatórios.
 *
 *   npm run configurar             -> cria os que faltam; nos que já existem, só acrescenta as variáveis
 *                                     novas do .env.exemplo (nunca muda um valor existente)
 *   npm run configurar -- --forcar -> recria todos (invalida sessões abertas e tokens locais)
 *
 * Por que um script: cada dev precisa de segredos PRÓPRIOS (nunca copiados de colega nem do git), e o
 * gateway e a identidade precisam compartilhar a MESMA chave interna. Fazer isso à mão gera erro.
 * Por que acrescentar: cada serviço valida a configuração ao subir. Quando um .env.exemplo ganha uma
 * variável (ex.: EXECUCAO_URL no gateway, quando entrou o serviço de execução), quem já tinha o ambiente
 * ficaria com o serviço recusando a partida até editar o .env à mão.
 * Só usa node:crypto (nenhuma dependência). Guia: docs/guias/como-rodar.md
 */
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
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
  { exemplo: 'servicos/execucao/.env.exemplo', destino: 'servicos/execucao/.env' },
  { exemplo: 'servicos/desenvolvimento/.env.exemplo', destino: 'servicos/desenvolvimento/.env' },
  { exemplo: 'servicos/gateway/.env.exemplo', destino: 'servicos/gateway/.env' },
  { exemplo: 'apps/web/.env.exemplo', destino: 'apps/web/.env' },
  { exemplo: '.env.exemplo', destino: '.env' },
];

const SEGREDOS = Object.keys(valores);
const nomeDaVariavel = (linha) => /^([A-Z][A-Z0-9_]*)=/.exec(linha)?.[1];

for (const { exemplo, destino } of destinos) {
  const caminho = join(raiz, destino);
  const modelo = readFileSync(join(raiz, exemplo), 'utf8');
  if (!existsSync(caminho) || forcar) {
    writeFileSync(caminho, preencher(modelo), { mode: 0o600 });
    console.log(`+ ${destino} criado`);
    continue;
  }

  // Já existe: nenhum valor muda. Entram só as variáveis que o .env.exemplo ganhou depois, com o valor do exemplo.
  const atual = readFileSync(caminho, 'utf8');
  const definidas = new Set(atual.split(/\r?\n/).map(nomeDaVariavel));
  const novas = modelo.split(/\r?\n/).filter((linha) => {
    const nome = nomeDaVariavel(linha);
    return nome !== undefined && !definidas.has(nome);
  });
  // Segredo novo não é gerado aqui: a chave do gateway, por exemplo, precisa ser a MESMA em dois arquivos, e
  // gerar só de um lado quebraria a comunicação. Nesse caso, quem roda decide recriar tudo com --forcar.
  const segredosQueFaltam = novas.map(nomeDaVariavel).filter((nome) => SEGREDOS.includes(nome));
  const acrescentar = novas.filter((linha) => !SEGREDOS.includes(nomeDaVariavel(linha)));
  if (acrescentar.length > 0) {
    const quebra = atual.includes('\r\n') ? '\r\n' : '\n';
    const antes = atual === '' || atual.endsWith('\n') ? '' : quebra;
    appendFileSync(caminho, antes + acrescentar.join(quebra) + quebra);
    console.log(`~ ${destino} mantido; acrescentado: ${acrescentar.map(nomeDaVariavel).join(', ')}`);
  } else {
    console.log(`= ${destino} já existe (mantido; use --forcar para recriar)`);
  }
  if (segredosQueFaltam.length > 0) {
    console.error(`! ${destino}: falta ${segredosQueFaltam.join(', ')}. Rode "npm run configurar -- --forcar".`);
    process.exitCode = 1;
  }
}
console.log('\nPronto. Esses arquivos ficam fora do git (.gitignore). Nunca os envie para ninguém.');
