// Testes do scripts/imagem-do-registro.mjs: rode com `npm run test:scripts`.
// Garante que os testes da identidade e o docker-compose.yml usam a mesma imagem do MinIO, fixada por digest.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { imagemDoRegistro, imagensDoCompose } from './imagem-do-registro.mjs';

const ler = (caminho) => readFileSync(fileURLToPath(new URL(`../${caminho}`, import.meta.url)), 'utf8');
const DIGEST = 'a'.repeat(64);

describe('imagem do registro imutável', () => {
  it('os serviços do MinIO no docker-compose.yml usam a mesma imagem, fixada por digest', () => {
    const imagens = imagensDoCompose(ler('docker-compose.yml'));
    const registro = imagemDoRegistro();
    assert.match(registro, /^cgr\.dev\/chainguard\/minio@sha256:[0-9a-f]{64}$/);
    assert.equal(imagens['registro-preparar'], registro);
  });

  it('o servidor S3 dos testes lê a imagem do compose, sem fixar uma própria', () => {
    const servidor = ler('servicos/identidade/test/servidor-s3.ts');
    assert.match(servidor, /IMAGEM_S3 = imagemDoRegistro\(\)/);
    assert.doesNotMatch(servidor, /sha256:/);
  });

  it('lê a imagem só do primeiro nível de cada serviço', () => {
    const yaml = [
      'services:',
      '  registro:',
      `    image: cgr.dev/chainguard/minio@sha256:${DIGEST}`,
      '    healthcheck:',
      '      image: outra',
      '  web:',
      '    image: web:1',
      'volumes:',
      '  registro:',
      '    image: nao-e-servico',
    ].join('\n');
    assert.deepEqual(imagensDoCompose(yaml), { registro: `cgr.dev/chainguard/minio@sha256:${DIGEST}`, web: 'web:1' });
  });

  it('recusa imagem sem digest e compose sem o serviço', () => {
    assert.throws(
      () => imagemDoRegistro('services:\n  registro:\n    image: cgr.dev/chainguard/minio:latest\n'),
      /digest/,
    );
    assert.throws(() => imagemDoRegistro('services:\n  web:\n    image: web:1\n'), /registro/);
  });
});
