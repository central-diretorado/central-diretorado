#!/usr/bin/env node
/**
 * Sobe o ambiente de desenvolvimento inteiro num terminal só, com a saída de cada processo identificada:
 * contratos e núcleo em modo "watch", os serviços e a web. Ctrl+C encerra tudo.
 *
 * Antes: npm run infra:subir (PostgreSQL + RabbitMQ), npm run configurar (.env) e npm run banco:migrar.
 * Guia: docs/guias/como-rodar.md
 */
import { spawn } from 'node:child_process';

const processos = [
  { nome: 'contratos ', cor: 90, args: ['run', 'dev', '-w', '@central/contratos'] },
  { nome: 'nucleo    ', cor: 90, args: ['run', 'dev', '-w', '@central/nucleo'] },
  { nome: 'identidade', cor: 35, args: ['run', 'dev', '-w', '@central/identidade'] },
  { nome: 'equipe    ', cor: 36, args: ['run', 'dev', '-w', '@central/equipe'] },
  { nome: 'execucao  ', cor: 34, args: ['run', 'dev', '-w', '@central/execucao'] },
  { nome: 'desenvolv.', cor: 94, args: ['run', 'dev', '-w', '@central/desenvolvimento'] },
  { nome: 'gateway   ', cor: 33, args: ['run', 'dev', '-w', '@central/gateway'] },
  { nome: 'web       ', cor: 32, args: ['run', 'dev', '-w', '@central/web'] },
];

// Roda o npm pelo próprio Node, sem shell. No Windows, o `npm` é um `npm.cmd`, que o Node só executa com shell
// (correção da CVE-2024-27980), e com shell a linha de comando passa a ser interpretada. O `npm run` informa onde
// está o npm em `npm_execpath`.
const npm = process.env.npm_execpath;
if (!npm) {
  console.error('Rode com "npm run dev": o script usa o npm que o chamou.');
  process.exit(1);
}

const filhos = processos.map(({ nome, cor, args }) => {
  const filho = spawn(process.execPath, [npm, ...args], { env: { ...process.env, FORCE_COLOR: '1' } });
  const prefixo = `\x1b[${cor}m[${nome}]\x1b[0m `;
  const escrever = (fluxo) => (dados) => {
    for (const linha of dados.toString().split(/\r?\n/)) if (linha.trim()) fluxo.write(`${prefixo}${linha}\n`);
  };
  filho.stdout.on('data', escrever(process.stdout));
  filho.stderr.on('data', escrever(process.stderr));
  filho.on('exit', (codigo) => process.stdout.write(`${prefixo}terminou (código ${codigo})\n`));
  return filho;
});

function encerrar() {
  for (const filho of filhos) {
    if (filho.exitCode !== null) continue;
    // No Windows, matar o "npm" não mata o node filho: taskkill /T derruba a árvore inteira.
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(filho.pid), '/T', '/F']);
    else filho.kill('SIGTERM');
  }
  setTimeout(() => process.exit(0), 1_500);
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
