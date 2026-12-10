// Hook PostToolUse (Edit|Write): roda o Prettier do projeto só no arquivo editado, para o `npm run verificar`
// não falhar no format:check. Usa node_modules/.bin/prettier (sem npx). No Windows o .bin/prettier é um shim sh
// que chama `node <alvo>`; o alvo é lido do shim e executado com node direto, sem shell (nome de arquivo com
// & ou % não vira comando).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, relative, resolve, sep } from 'node:path';

const EXTENSOES = new Set(['.ts', '.tsx', '.js', '.jsx', '.json', '.css', '.md']);

let entrada = {};
try {
  entrada = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0);
}

const raiz = resolve(process.env.CLAUDE_PROJECT_DIR || entrada.cwd || process.cwd());
const arquivo = entrada.tool_input?.file_path ? resolve(entrada.tool_input.file_path) : '';
if (!arquivo || !EXTENSOES.has(extname(arquivo).toLowerCase())) process.exit(0);
if (!arquivo.startsWith(raiz + sep) || !existsSync(arquivo)) process.exit(0); // fora do projeto: memória, scratchpad

const shim = resolve(raiz, 'node_modules/.bin/prettier');
if (!existsSync(shim)) process.exit(0);
const alvoRel = readFileSync(shim, 'utf8').match(/"\$basedir\/([^"]+\.c?js)"/)?.[1];
const alvo = alvoRel ? resolve(raiz, 'node_modules/.bin', alvoRel) : '';
if (!alvo || !existsSync(alvo)) process.exit(0);

try {
  // --ignore-unknown e o .prettierignore da raiz (cwd) respeitados; erro de sintaxe não bloqueia, o verificar pega.
  // Caminho relativo com "/": o Prettier lê "\" de caminho absoluto do Windows como escape de glob.
  const rel = relative(raiz, arquivo).split(sep).join('/');
  execFileSync(process.execPath, [alvo, '--write', '--ignore-unknown', '--log-level', 'warn', rel], {
    cwd: raiz,
    stdio: ['ignore', 'ignore', 'pipe'],
    timeout: 25000,
  });
} catch {
  /* não bloqueia a edição */
}
process.exit(0);
