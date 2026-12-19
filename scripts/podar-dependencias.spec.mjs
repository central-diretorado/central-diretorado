import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { podar } from './podar-dependencias.mjs';

let raiz;

function pacote(caminho, manifesto) {
  mkdirSync(join(raiz, caminho), { recursive: true });
  writeFileSync(join(raiz, caminho, 'package.json'), JSON.stringify({ version: '1.0.0', ...manifesto }));
}

/** Monorepo mínimo: o serviço usa a lib, que tem um peer opcional (como o next do better-auth) já instalado. */
function montarMonorepo() {
  pacote('', { name: 'raiz', private: true });
  pacote('servicos/api', { name: '@central/api', dependencies: { lib: '1' }, devDependencies: { teste: '1' } });
  mkdirSync(join(raiz, 'node_modules/@central'), { recursive: true });
  symlinkSync(join(raiz, 'servicos/api'), join(raiz, 'node_modules/@central/api'), 'junction');
  pacote('node_modules/lib', {
    name: 'lib',
    dependencies: { util: '1' },
    optionalDependencies: { 'binario-linux': '1', 'binario-mac': '1' },
    peerDependencies: { exigido: '1', framework: '1' },
    peerDependenciesMeta: { framework: { optional: true } },
  });
  pacote('node_modules/util', { name: 'util' });
  pacote('node_modules/binario-linux', { name: 'binario-linux' });
  pacote('node_modules/exigido', { name: 'exigido' });
  pacote('node_modules/framework', { name: 'framework', dependencies: { compilador: '1' } });
  pacote('node_modules/compilador', { name: 'compilador' });
  pacote('node_modules/@escopo/do-framework', { name: '@escopo/do-framework' });
  pacote('node_modules/teste', { name: 'teste' });
}

describe('podar-dependencias', () => {
  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), 'podar-'));
  });
  afterEach(() => {
    rmSync(raiz, { recursive: true, force: true });
  });

  it('mantém dependências, opcionais instaladas e peers obrigatórios; apaga peer opcional e o que só ele usa', () => {
    montarMonorepo();
    const apagados = podar(raiz, ['servicos/api']);

    assert.deepEqual(
      apagados.toSorted((a, b) => a.localeCompare(b)),
      ['node_modules/@escopo/do-framework', 'node_modules/compilador', 'node_modules/framework', 'node_modules/teste'],
    );
    for (const mantido of ['lib', 'util', 'binario-linux', 'exigido', '@central/api']) {
      assert.ok(existsSync(join(raiz, 'node_modules', mantido, 'package.json')), `${mantido} deveria ficar`);
    }
    assert.ok(!existsSync(join(raiz, 'node_modules/@escopo')), 'escopo vazio deveria sair');
  });

  it('resolve primeiro no node_modules do próprio pacote, como o Node', () => {
    montarMonorepo();
    pacote('node_modules/lib/node_modules/util', { name: 'util', version: '2.0.0' });
    const apagados = podar(raiz, ['servicos/api']);

    assert.ok(apagados.includes('node_modules/util'), 'a util da raiz não é usada por ninguém');
    assert.ok(existsSync(join(raiz, 'node_modules/lib/node_modules/util/package.json')));
  });

  it('mantém o node_modules do próprio workspace', () => {
    montarMonorepo();
    pacote('servicos/api', { name: '@central/api', dependencies: { lib: '1', local: '1' } });
    pacote('servicos/api/node_modules/local', { name: 'local' });
    pacote('servicos/api/node_modules/sobra', { name: 'sobra' });
    const apagados = podar(raiz, ['servicos/api']);

    assert.ok(existsSync(join(raiz, 'servicos/api/node_modules/local/package.json')));
    assert.ok(apagados.includes('servicos/api/node_modules/sobra'));
  });

  it('falha fechado quando falta uma dependência obrigatória', () => {
    montarMonorepo();
    rmSync(join(raiz, 'node_modules/exigido'), { recursive: true });

    assert.throws(() => podar(raiz, ['servicos/api']), /exigido \(exigido por lib\)/);
    assert.ok(existsSync(join(raiz, 'node_modules/framework')), 'nada é apagado quando falha');
  });

  it('limpa os links do .bin que ficaram sem destino e o lockfile escondido do npm', () => {
    montarMonorepo();
    mkdirSync(join(raiz, 'node_modules/.bin'));
    symlinkSync(join(raiz, 'node_modules/framework'), join(raiz, 'node_modules/.bin/framework'), 'junction');
    symlinkSync(join(raiz, 'node_modules/lib'), join(raiz, 'node_modules/.bin/lib'), 'junction');
    writeFileSync(join(raiz, 'node_modules/.package-lock.json'), '{}');
    podar(raiz, ['servicos/api']);

    assert.deepEqual(readdirSync(join(raiz, 'node_modules/.bin')), ['lib']);
    assert.ok(!existsSync(join(raiz, 'node_modules/.package-lock.json')));
  });
});
