// Testes do verificar-lockfile.mjs. Rodam com `node --test` (npm run test:scripts), sem dependências.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buscarDatas, lerLockfile, lerNpmrc, versoesNovas, versoesNovasDemais } from './verificar-lockfile.mjs';

const REGISTRO = 'https://registry.npmjs.org/';
const doRegistro = (nome, versao) => ({
  version: versao,
  resolved: `${REGISTRO}${nome}/-/${nome.split('/').pop()}-${versao}.tgz`,
  integrity: 'sha512-ficticio',
});
const semPausa = async () => {};

describe('lerNpmrc', () => {
  it('lê a idade mínima e as exceções, ignorando comentários', () => {
    const texto = '# comentário\nmin-release-age=7\n; outro\nmin-release-age-exclude[]=cross-spawn\nsave-exact=true\n';
    const { dias, excecoes } = lerNpmrc(texto);
    assert.equal(dias, 7);
    assert.deepEqual([...excecoes], ['cross-spawn']);
  });

  it('recusa .npmrc sem idade mínima válida', () => {
    assert.throws(() => lerNpmrc('save-exact=true'), /min-release-age/);
    assert.throws(() => lerNpmrc('min-release-age=abc'), /min-release-age/);
    assert.throws(() => lerNpmrc('min-release-age=0'), /min-release-age/);
  });
});

describe('lerLockfile', () => {
  it('lista os pacotes do registro e ignora raiz, workspaces, links e embutidos', () => {
    const { versoes, enderecosErrados } = lerLockfile({
      packages: {
        '': { name: 'raiz' },
        'apps/web': { name: '@central/web', version: '0.1.0' },
        'node_modules/@central/web': { link: true, resolved: 'apps/web' },
        'node_modules/react': doRegistro('react', '19.0.0'),
        'node_modules/@types/node': doRegistro('@types/node', '26.6.6'),
        'apps/web/node_modules/react': doRegistro('react', '18.3.1'),
        'node_modules/pai/node_modules/embutido': { version: '1.0.0', inBundle: true },
      },
    });
    assert.deepEqual(new Set(versoes.keys()), new Set(['@types/node@26.6.6', 'react@18.3.1', 'react@19.0.0']));
    assert.deepEqual(enderecosErrados, []);
  });

  it('usa o nome real do pacote com apelido (npm:)', () => {
    const { versoes, enderecosErrados } = lerLockfile({
      packages: { 'node_modules/string-width-cjs': { name: 'string-width', ...doRegistro('string-width', '4.2.3') } },
    });
    assert.ok(versoes.has('string-width@4.2.3'));
    assert.deepEqual(enderecosErrados, []);
  });

  it('aponta endereço fora do registro, de outro pacote ou ausente', () => {
    const { enderecosErrados } = lerLockfile({
      packages: {
        'node_modules/a': { version: '1.0.0', resolved: 'https://exemplo.invalid/a-1.0.0.tgz' },
        'node_modules/b': { version: '1.0.0', resolved: `${REGISTRO}outro/-/outro-1.0.0.tgz` },
        'node_modules/c': { version: '1.0.0' },
      },
    });
    assert.deepEqual(
      enderecosErrados.map((e) => e.caminho),
      ['node_modules/a', 'node_modules/b', 'node_modules/c'],
    );
  });
});

describe('versoesNovas', () => {
  it('devolve só as versões que não estavam na base', () => {
    const base = new Map([['react@19.0.0', { nome: 'react', versao: '19.0.0' }]]);
    const atual = new Map([...base, ['react@19.0.1', { nome: 'react', versao: '19.0.1' }]]);
    assert.deepEqual(versoesNovas(base, atual), [{ nome: 'react', versao: '19.0.1' }]);
  });
});

describe('versoesNovasDemais', () => {
  it('recusa versão nova demais e versão sem data; aceita exceção e versão no limite', () => {
    const agora = new Date('2026-12-10T12:00:00Z');
    const datas = new Map([
      ['antiga@1.0.0', new Date('2026-12-01T00:00:00Z')],
      ['no-limite@1.0.0', new Date('2026-12-03T12:00:00Z')],
      ['nova@1.0.0', new Date('2026-12-09T12:00:00Z')],
      ['com-excecao@1.0.0', new Date('2026-12-09T12:00:00Z')],
    ]);
    const novas = ['antiga', 'no-limite', 'nova', 'com-excecao', 'sem-data'].map((nome) => ({ nome, versao: '1.0.0' }));
    const recusadas = versoesNovasDemais({ novas, datas, dias: 7, excecoes: new Set(['com-excecao']), agora });
    assert.deepEqual(
      recusadas.map((r) => r.nome),
      ['nova', 'sem-data'],
    );
    assert.match(recusadas[0].motivo, /há 1\.0 dias/);
    assert.match(recusadas[1].motivo, /sem data/);
  });
});

describe('buscarDatas', () => {
  it('consulta o registro uma vez por pacote, com o escopo codificado', async () => {
    const pedidos = [];
    const buscar = async (url) => {
      pedidos.push(url);
      return Response.json({ time: { '1.0.0': '2026-12-01T00:00:00.000Z', '2.0.0': '2026-12-02T00:00:00.000Z' } });
    };
    const versoes = [
      { nome: '@escopo/pacote', versao: '1.0.0' },
      { nome: '@escopo/pacote', versao: '2.0.0' },
      { nome: 'outro', versao: '3.0.0' },
    ];
    const datas = await buscarDatas(versoes, { buscar });
    assert.equal(pedidos.length, 2);
    assert.deepEqual(new Set(pedidos), new Set([`${REGISTRO}@escopo%2Fpacote`, `${REGISTRO}outro`]));
    assert.equal(datas.get('@escopo/pacote@2.0.0').toISOString(), '2026-12-02T00:00:00.000Z');
    assert.equal(datas.get('outro@3.0.0'), undefined);
  });

  it('tenta de novo em erro passageiro', async () => {
    let chamadas = 0;
    const buscar = async () => {
      chamadas += 1;
      if (chamadas < 3) return new Response('', { status: 503 });
      return Response.json({ time: { '1.0.0': '2026-12-01T00:00:00.000Z' } });
    };
    const datas = await buscarDatas([{ nome: 'a', versao: '1.0.0' }], { buscar, pausa: semPausa });
    assert.equal(chamadas, 3);
    assert.ok(datas.get('a@1.0.0'));
  });

  it('falha fechado quando o registro não responde', async () => {
    const buscar = async () => {
      throw new Error('sem rede');
    };
    await assert.rejects(
      buscarDatas([{ nome: 'a', versao: '1.0.0' }], { buscar, pausa: semPausa }),
      /não foi possível consultar a no registro/,
    );
  });
});
