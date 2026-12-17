// Testes do load-handoff.mjs. Rodam com `node --test` (npm run test:scripts), sem rede e sem dependências.
// O hook roda como processo, com um PATH só de teste. O gh falso é o próprio node com outro nome: "gh issue list"
// vira "node issue list", que executa o arquivo `issue` da pasta do projeto de teste. Assim o mesmo teste vale no
// Windows (gh.exe) e no Linux da CI (link simbólico).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('./load-handoff.mjs', import.meta.url));
const WINDOWS = process.platform === 'win32';

let raiz = '';
let binComGh = '';
let binSemGh = '';

before(() => {
  raiz = mkdtempSync(join(tmpdir(), 'load-handoff-'));
  binComGh = join(raiz, 'bin-com-gh');
  binSemGh = join(raiz, 'bin-sem-gh');
  mkdirSync(binComGh);
  mkdirSync(binSemGh);
  if (WINDOWS) copyFileSync(process.execPath, join(binComGh, 'gh.exe'));
  else symlinkSync(process.execPath, join(binComGh, 'gh'));
});

after(() => rmSync(raiz, { recursive: true, force: true }));

let contador = 0;
function projeto({ issues, issue, donos, donosFalham = false, ghTrava = false, ghFalha = false, handoff } = {}) {
  const dir = join(raiz, `projeto-${++contador}`);
  mkdirSync(join(dir, '.claude'), { recursive: true });
  if (handoff !== undefined) writeFileSync(join(dir, '.claude', 'handoff.md'), handoff);
  // `gh issue list|view ...` e `gh api graphql ...`: cada arquivo responde com o JSON combinado.
  const saida = (dados) => `process.stdout.write(${JSON.stringify(JSON.stringify(dados))});`;
  let scriptIssue = `const sub = process.argv[2];\nif (sub === 'list') { ${saida(issues ?? [])} }\nelse { ${saida(issue ?? {})} }`;
  if (ghTrava) scriptIssue = 'setTimeout(() => {}, 30000);';
  if (ghFalha) scriptIssue = 'process.stderr.write("gh: não autenticado");\nprocess.exit(1);';
  writeFileSync(join(dir, 'issue'), scriptIssue);
  writeFileSync(join(dir, 'api'), donosFalham ? 'process.exit(1);' : saida(donos ?? {}));
  return dir;
}

function rodar(dir, { comGh = true } = {}) {
  const pastas = [comGh ? binComGh : binSemGh];
  if (WINDOWS && process.env.SystemRoot) pastas.push(join(process.env.SystemRoot, 'System32'));
  const env = { PATH: pastas.join(delimiter), CLAUDE_PROJECT_DIR: dir };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const comeco = Date.now();
  const r = spawnSync(process.execPath, [HOOK], { input: '{}', encoding: 'utf8', env, timeout: 15000 });
  return { status: r.status, saida: r.stdout ?? '', ms: Date.now() - comeco };
}

const LISTA = [
  { number: 3, title: 'Outra coisa', isPinned: true },
  { number: 9, title: 'Handoff', isPinned: false },
  { number: 64, title: 'Handoff', isPinned: true },
];
const comentario = (login, body, dia, extra = {}) => ({
  author: { login },
  body,
  createdAt: `2026-12-${dia}T10:00:00Z`,
  isMinimized: false,
  ...extra,
});
const ORGANIZACAO = {
  data: {
    repository: {
      owner: {
        __typename: 'Organization',
        login: 'org-ficticia',
        membersWithRole: {
          edges: [
            { role: 'ADMIN', node: { login: 'dona-a' } },
            { role: 'ADMIN', node: { login: 'dona-b' } },
            { role: 'MEMBER', node: { login: 'membro-c' } },
          ],
        },
      },
    },
  },
};
const COMENTARIOS = [
  comentario('dona-a', 'c1 antigo', '10'),
  comentario('dona-b', 'c2', '11'),
  comentario('dona-a', 'c3', '12'),
  comentario('membro-c', 'de quem não é dona', '13'),
  comentario('dependabot', 'de um robô', '13'),
  comentario('dona-b', 'c4', '14'),
  comentario('dona-a', 'c5 recente', '15'),
  comentario('dona-a', 'ocultado', '15', { isMinimized: true }),
];

describe('com a issue fixada "Handoff"', () => {
  it('injeta o corpo e os 3 últimos comentários dos owners da organização, nada de outra conta', () => {
    const dir = projeto({
      issues: LISTA,
      issue: { body: '## Sessão x (maquina)\n- estado', comments: COMENTARIOS },
      donos: ORGANIZACAO,
      handoff: 'arquivo local que não deve aparecer',
    });
    const { status, saida } = rodar(dir);
    assert.equal(status, 0);
    assert.match(saida, /^# Handoff \(issue #64, fixada no GitHub\)/);
    assert.match(saida, /## Sessão x \(maquina\)/);
    assert.match(saida, /2026-12-12: c3[\s\S]*2026-12-14: c4[\s\S]*2026-12-15: c5 recente/);
    for (const fora of ['c1 antigo', 'c2', 'de quem não é dona', 'de um robô', 'ocultado', 'arquivo local']) {
      assert.ok(!saida.includes(fora), `não devia injetar "${fora}"`);
    }
  });

  it('em repositório de uma pessoa, só os comentários dela', () => {
    const dir = projeto({
      issues: LISTA,
      issue: { body: 'corpo', comments: COMENTARIOS },
      donos: { data: { repository: { owner: { __typename: 'User', login: 'dona-b' } } } },
    });
    const { saida } = rodar(dir);
    assert.match(saida, /c2[\s\S]*c4/);
    assert.ok(!saida.includes('c3') && !saida.includes('c5'));
  });

  it('sem confirmar os donos, injeta o corpo e omite os comentários', () => {
    const dir = projeto({ issues: LISTA, issue: { body: 'corpo', comments: COMENTARIOS }, donosFalham: true });
    const { status, saida } = rodar(dir);
    assert.equal(status, 0);
    assert.match(saida, /corpo/);
    assert.match(saida, /comentários omitidos/);
    assert.ok(!saida.includes('c5'));
  });

  it('corta o corpo antes dos comentários e respeita o teto de 6000 caracteres', () => {
    const dir = projeto({
      issues: LISTA,
      issue: { body: 'x'.repeat(20000), comments: COMENTARIOS },
      donos: ORGANIZACAO,
    });
    const { saida } = rodar(dir);
    assert.ok(saida.trimEnd().length <= 6000, `saída com ${saida.length} caracteres`);
    assert.match(saida, /corpo truncado/);
    assert.match(saida, /c5 recente/);
  });
});

describe('sem a issue, ou com o gh falhando, lê o .claude/handoff.md', () => {
  it('projeto sem a issue fixada', () => {
    const dir = projeto({ issues: [{ number: 9, title: 'Handoff', isPinned: false }], handoff: '# local\nconteúdo' });
    const { status, saida } = rodar(dir);
    assert.equal(status, 0);
    assert.equal(saida, '# Handoff da sessão anterior (.claude/handoff.md)\n\n# local\nconteúdo\n');
  });

  it('gh com erro (sem login, sem rede, fora do GitHub)', () => {
    const dir = projeto({ ghFalha: true, handoff: '# local' });
    assert.match(rodar(dir).saida, /^# Handoff da sessão anterior \(\.claude\/handoff\.md\)\n\n# local/);
  });

  it('sem gh no PATH', () => {
    const dir = projeto({ handoff: '# local' });
    const { status, saida } = rodar(dir, { comGh: false });
    assert.equal(status, 0);
    assert.match(saida, /# local/);
  });

  it('gh travado: desiste em 4 s, sem travar a sessão', () => {
    const dir = projeto({ ghTrava: true, handoff: '# local depois do tempo' });
    const { status, saida, ms } = rodar(dir);
    assert.equal(status, 0);
    assert.match(saida, /# local depois do tempo/);
    assert.ok(ms < 8000, `levou ${ms} ms`);
  });
});

describe('sem issue e sem arquivo', () => {
  it('não injeta nada e sai com 0', () => {
    const dir = projeto({ handoff: undefined });
    const { status, saida } = rodar(dir, { comGh: false });
    assert.equal(status, 0);
    assert.equal(saida, '');
  });
});
