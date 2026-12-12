// Roda as mesmas etapas do `npm run verificar` (a mesma checagem da CI), grava a saída completa em
// .claude/verificar.log e imprime só o resumo.
//
// Por que existe: a saída inteira das etapas ocupa milhares de linhas. Quem roda (pessoa ou agente) só precisa
// saber o que passou e, se algo falhou, ver o final do erro. O log completo fica no disco para consulta (o
// arquivo está no .git/info/exclude, então nunca entra no git).
//
// As etapas são lidas do script "verificar" do package.json, e não repetidas aqui: assim este script nunca
// diverge do que a CI roda. Cada `npm run <etapa>` separado por `&&` vira uma etapa.
// Antes do test, confere se o Docker responde: os testes de integração usam Testcontainers e, sem Docker,
// falham com um erro longo e confuso. Nesse caso o test é marcado como FALHA com uma mensagem curta.
//
// Uso: node scripts/verificar.mjs
// Sai com código 1 se alguma etapa falhar. Continua nas etapas seguintes, para mostrar tudo o que quebrou de uma
// vez. Sem dependências (só o Node).
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const LOG = '.claude/verificar.log';
const LINHAS_DE_ERRO = 40;

const comando = JSON.parse(readFileSync('package.json', 'utf8')).scripts.verificar;
const etapas = comando.split('&&').map((parte) => {
  const achado = parte.trim().match(/^npm run ([\w:-]+)$/);
  if (!achado) throw new Error(`Parte do script "verificar" que este script não sabe rodar: "${parte.trim()}"`);
  return achado[1];
});

mkdirSync('.claude', { recursive: true });
writeFileSync(LOG, `verificar — ${new Date().toISOString()}\netapas: ${etapas.join(', ')}\n`);

// Roda o npm pelo próprio Node, sem shell, como o scripts/dev.mjs. No Windows, o `npm` é um `npm.cmd`, que o Node só
// executa com shell (correção da CVE-2024-27980), e com shell a linha de comando passa a ser interpretada. Chamado
// por `npm run`, o npm vem em `npm_execpath`; chamado direto (`node scripts/verificar.mjs`), é o npm que acompanha
// este Node: ao lado do executável no Windows, em `lib/node_modules` no Linux e no macOS.
const npm = [
  process.env.npm_execpath,
  join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'),
  join(dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js'),
].find((caminho) => caminho && existsSync(caminho));
if (!npm) {
  console.error('Não achei o npm deste Node. Rode com "npm run verificar".');
  process.exit(1);
}

function rodar(programa, args, gravar = true) {
  return new Promise((resolver) => {
    const filho = spawn(programa, args);
    let saida = '';
    const guardar = (pedaco) => {
      saida += pedaco;
      if (gravar) appendFileSync(LOG, pedaco);
    };
    filho.stdout.on('data', guardar);
    filho.stderr.on('data', guardar);
    // Programa inexistente (ex.: docker não instalado) emite 'error' em vez de sair com código.
    filho.on('error', (erro) => resolver({ codigo: 1, saida: String(erro) }));
    filho.on('close', (codigo) => resolver({ codigo, saida }));
  });
}

const resultados = [];
for (const etapa of etapas) {
  appendFileSync(LOG, `\n===== ${etapa} =====\n`);
  const inicio = Date.now();
  let resultado;
  if (etapa === 'test' && (await rodar('docker', ['info'], false)).codigo !== 0) {
    resultado = { codigo: 1, saida: 'Docker não está rodando', curta: true };
    appendFileSync(LOG, 'Docker não está rodando (docker info falhou); test não foi executado.\n');
  } else {
    resultado = await rodar(process.execPath, [npm, 'run', etapa]);
  }
  const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
  resultados.push({ etapa, ok: resultado.codigo === 0, segundos, ...resultado });
}

for (const r of resultados) console.log(`${r.ok ? 'OK   ' : 'FALHA'} ${r.etapa} (${r.segundos}s)`);

for (const f of resultados.filter((r) => !r.ok)) {
  if (f.curta) {
    console.log(`\n--- ${f.etapa}: ${f.saida} ---`);
    continue;
  }
  console.log(`\n--- ${f.etapa}: últimas ${LINHAS_DE_ERRO} linhas ---`);
  console.log(f.saida.trimEnd().split('\n').slice(-LINHAS_DE_ERRO).join('\n'));
}
console.log(`\nLog completo: ${LOG}`);
if (resultados.some((r) => !r.ok)) process.exitCode = 1;
