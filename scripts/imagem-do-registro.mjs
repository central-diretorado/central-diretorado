/**
 * Imagem do MinIO do registro imutável (ADR 0032), lida do serviço `registro` do docker-compose.yml. É a fonte única:
 * os testes (servicos/identidade/test/servidor-s3.ts) sobem a mesma imagem que o compose, e a varredura semanal do
 * Trivy lê o mesmo campo. A atualização é manual, com digest de 7+ dias (docs/seguranca/dependencias.md, seção
 * "Imagem do MinIO").
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const COMPOSE = fileURLToPath(new URL('../docker-compose.yml', import.meta.url));

/** Imagem de cada serviço de um arquivo do compose (a chave `image` no primeiro nível do serviço). */
export function imagensDoCompose(yaml) {
  const imagens = {};
  let servico;
  let naSecaoDeServicos = false;
  for (const linha of yaml.split(/\r?\n/)) {
    if (/^\S/.test(linha)) {
      naSecaoDeServicos = linha.startsWith('services:');
      servico = undefined;
    }
    const novo = /^ {2}([a-z][\w-]*):\s*$/.exec(linha);
    if (naSecaoDeServicos && novo) servico = novo[1];
    const imagem = /^ {4}image:\s*(\S+)\s*$/.exec(linha);
    if (naSecaoDeServicos && servico && imagem) imagens[servico] = imagem[1];
  }
  return imagens;
}

/** A imagem do serviço `registro`, que precisa estar fixada por digest. */
export function imagemDoRegistro(yaml = readFileSync(COMPOSE, 'utf8')) {
  const imagem = imagensDoCompose(yaml).registro;
  if (!imagem) throw new Error('O docker-compose.yml não tem a imagem do serviço "registro".');
  if (!/@sha256:[0-9a-f]{64}$/.test(imagem)) {
    throw new Error('A imagem do serviço "registro" precisa estar fixada por digest (@sha256:...).');
  }
  return imagem;
}
