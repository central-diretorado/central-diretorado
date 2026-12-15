// Hook SessionStart (startup, /clear e compact): injeta o handoff no contexto da sessão do Claude Code.
// 1. Issue aberta e fixada com o título "Handoff": o corpo e os 3 últimos comentários dos donos do repositório
//    (a pessoa dona, se o repositório é de uma pessoa; os owners, se é de uma organização). Comentário de outra
//    conta ou ocultado não entra: o texto vira contexto do modelo.
// 2. Sem a issue, ou se o gh falhar: o .claude/handoff.md do projeto.
// Nunca trava a sessão: 4 s por chamada do gh, 8 s no total (o settings.json dá 10 s ao hook), e qualquer erro
// termina com saída 0. O gh roda com nome fixo e sem shell. Testes: load-handoff.spec.mjs (npm run test:scripts).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MAX = 6000; // ~1,5 mil tokens: teto para o handoff não virar poluição
const MAX_COMENTARIOS = 2000; // o corpo é cortado antes, para os comentários não se perderem
const TIMEOUT_GH = 4000; // ms por chamada do gh
const ORCAMENTO = 8000; // ms no total
const ULTIMOS_COMENTARIOS = 3;
const inicio = Date.now();

// Owners de organização com mais de 100 membros podem ficar de fora: o comentário deles é omitido, nunca o contrário.
const CONSULTA_DONOS =
  'query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { owner { __typename login ' +
  '... on Organization { membersWithRole(first: 100) { edges { role node { login } } } } } } }';

function lerEntrada() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

function restante() {
  return ORCAMENTO - (Date.now() - inicio);
}

function gh(args, cwd) {
  if (restante() < 500) throw new Error('sem tempo para o gh');
  const saida = execFileSync('gh', args, {
    cwd,
    encoding: 'utf8',
    timeout: Math.min(TIMEOUT_GH, restante()),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' },
  });
  return JSON.parse(saida);
}

function cortar(texto, limite, aviso) {
  if (texto.length <= limite) return texto;
  return texto.slice(0, Math.max(0, limite - aviso.length)) + aviso;
}

function donos(dir) {
  const resposta = gh(
    ['api', 'graphql', '-F', 'owner={owner}', '-F', 'name={repo}', '-f', `query=${CONSULTA_DONOS}`],
    dir,
  );
  const dono = resposta?.data?.repository?.owner;
  if (dono?.__typename === 'User' && dono.login) return new Set([dono.login]);
  const membros = dono?.membersWithRole?.edges ?? [];
  return new Set(membros.filter((m) => m?.role === 'ADMIN' && m.node?.login).map((m) => m.node.login));
}

// Rótulo da máquina no título da seção (`## Sessão <assunto> (<máquina>)`), guardado fora do repositório.
function maquina(dir) {
  if (restante() < 300) return '';
  try {
    const rotulo = execFileSync('git', ['config', '--get', 'handoff.maquina'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: Math.min(1000, restante()),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^[\p{L}\p{N} ._-]{1,40}$/u.test(rotulo) ? rotulo : '';
  } catch {
    return '';
  }
}

function comentariosDosDonos(comentarios, dir) {
  if (!comentarios.length) return '';
  let permitidos;
  try {
    permitidos = donos(dir);
  } catch {
    return '\n\n[comentários omitidos: não deu para confirmar os donos do repositório]';
  }
  const escolhidos = comentarios
    .filter((c) => !c?.isMinimized && permitidos.has(c?.author?.login))
    .slice(-ULTIMOS_COMENTARIOS);
  if (!escolhidos.length) return '';
  const texto =
    '\n\n## Últimos comentários dos donos\n' +
    escolhidos.map((c) => `\n- ${String(c.createdAt ?? '').slice(0, 10)}: ${String(c.body ?? '').trim()}`).join('');
  return cortar(texto, MAX_COMENTARIOS, '\n[comentários truncados]');
}

function daIssue(dir) {
  const issues = gh(['issue', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title,isPinned'], dir);
  const issue = Array.isArray(issues) ? issues.find((i) => i?.isPinned && i.title?.trim() === 'Handoff') : undefined;
  if (!issue || !Number.isInteger(issue.number)) return null;

  const { body, comments } = gh(['issue', 'view', String(issue.number), '--json', 'body,comments'], dir);
  const blocoComentarios = comentariosDosDonos(Array.isArray(comments) ? comments : [], dir);
  const rotulo = maquina(dir);
  const cabecalho =
    `# Handoff (issue #${issue.number}, fixada no GitHub)\n\n` +
    (rotulo ? `Esta máquina: ${rotulo}. ` : 'Máquina sem rótulo: `git config --global handoff.maquina <rótulo>`. ') +
    'Para atualizar, use a skill handoff: ela edita só a seção da sessão e comenta.\n\n';
  const espacoCorpo = MAX - cabecalho.length - blocoComentarios.length;
  const corpo = cortar(
    String(body ?? '').trim(),
    espacoCorpo,
    '\n\n[corpo truncado: compacte a sua seção com /handoff]',
  );
  return cabecalho + corpo + blocoComentarios;
}

function doArquivo(dir) {
  const arquivo = join(dir, '.claude', 'handoff.md');
  if (!existsSync(arquivo)) return null;
  const texto = readFileSync(arquivo, 'utf8').trim();
  if (!texto) return null;
  return (
    '# Handoff da sessão anterior (.claude/handoff.md)\n\n' +
    cortar(texto, MAX, '\n\n[handoff truncado: rode /handoff para compactar]')
  );
}

try {
  const entrada = lerEntrada();
  const dir = resolve(process.env.CLAUDE_PROJECT_DIR || entrada.cwd || process.cwd());

  let texto = null;
  try {
    texto = daIssue(dir);
  } catch {
    texto = null; // gh ausente, sem login, sem rede, sem repositório no GitHub ou tempo esgotado
  }
  if (!texto) {
    try {
      texto = doArquivo(dir);
    } catch {
      texto = null;
    }
  }
  if (texto) process.stdout.write(texto + '\n');
} catch {
  // nunca trava a sessão
}
// Sem process.exit: no Windows a escrita num pipe é assíncrona e sairia cortada.
process.exitCode = 0;
