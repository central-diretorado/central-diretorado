import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { problemasDoTrivyignore } from './verificar-trivyignore.mjs';

const HOJE = new Date('2026-12-19T12:00:00Z');

describe('verificar-trivyignore', () => {
  it('aceita comentários, linhas vazias e exceção com data e motivo', () => {
    const texto = [
      '# cabeçalho',
      '',
      'CVE-2026-12345 exp:2027-03-01 # motivo: a função vulnerável não é chamada pelo serviço',
      '  GHSA-abcd-efgh-ijkl exp:2027-06-19 # motivo: sem correção para o Alpine ainda',
    ].join('\n');
    assert.deepEqual(problemasDoTrivyignore(texto, HOJE), []);
  });

  it('recusa exceção sem data de revisão', () => {
    assert.match(problemasDoTrivyignore('CVE-2026-12345 # motivo: qualquer', HOJE)[0], /linha 1: use/);
  });

  it('recusa exceção sem motivo', () => {
    assert.match(problemasDoTrivyignore('CVE-2026-12345 exp:2027-03-01', HOJE)[0], /linha 1: use/);
    assert.match(problemasDoTrivyignore('CVE-2026-12345 exp:2027-03-01 # motivo:', HOJE)[0], /linha 1: use/);
  });

  it('recusa data inválida e data a mais de 6 meses', () => {
    assert.match(problemasDoTrivyignore('CVE-1 exp:2027-02-30 # motivo: x', HOJE)[0], /data de revisão inválida/);
    assert.match(problemasDoTrivyignore('CVE-1 exp:2027-06-20 # motivo: x', HOJE)[0], /a mais de 6 meses/);
  });

  it('aponta o número da linha de cada problema', () => {
    const texto = '# ok\nCVE-1 exp:2027-01-01 # motivo: x\nCVE-2\nCVE-3 exp:2030-01-01 # motivo: y';
    const problemas = problemasDoTrivyignore(texto, HOJE);
    assert.equal(problemas.length, 2);
    assert.match(problemas[0], /^linha 3:/);
    assert.match(problemas[1], /^linha 4:/);
  });

  it('o .trivyignore do repositório segue a regra', () => {
    const texto = readFileSync(join(import.meta.dirname, '..', '.trivyignore'), 'utf8');
    assert.deepEqual(problemasDoTrivyignore(texto), []);
  });
});
