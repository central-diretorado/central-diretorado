// Confere o package-lock.json ANTES de instalar qualquer coisa:
// 1. toda versão que entrou no lockfile (não estava na base) tem a idade mínima do .npmrc (`min-release-age`);
// 2. todo pacote vem do registro do npm, no endereço do próprio nome e versão.
//
// Por que existe: o npm só aplica a idade mínima quando ESCOLHE uma versão (`npm install`). O `npm ci` instala o
// que o lockfile manda, sem conferir a data (testado em 2026-12-03 com o npm 11.20). Assim, um PR que já chega com
// o lockfile pronto passaria pela CI com uma versão nova demais. É o caso das correções de segurança do
// Dependabot, que não esperam o cooldown. Além disso, um lockfile adulterado pode apontar um pacote para o arquivo
// de outro, e o `npm ci` confere só a integridade que o próprio lockfile declara.
//
// Uso: node scripts/verificar-lockfile.mjs [base]
//   base: commit ou ref do git com o lockfile anterior. Padrão: origin/main. Na CI, HEAD^1 (no PR, é a base do
//   merge de teste).
// Exceções à idade: as linhas `min-release-age-exclude[]=pacote` do .npmrc (docs/seguranca/dependencias.md).
// Falha fechado: se o registro não responder, a verificação falha em vez de deixar passar.
// Sem dependências (só o Node), para rodar antes do `npm ci`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as esperar } from 'node:timers/promises';

const REGISTRO = 'https://registry.npmjs.org/';
const DIA_EM_MS = 24 * 60 * 60 * 1000;

/** Idade mínima (em dias) e pacotes com exceção, lidos do texto do .npmrc. */
export function lerNpmrc(texto) {
  let dias = Number.NaN;
  const excecoes = new Set();
  for (const linhaBruta of texto.split(/\r?\n/)) {
    const linha = linhaBruta.trim();
    if (linha === '' || linha.startsWith('#') || linha.startsWith(';')) continue;
    const igual = linha.indexOf('=');
    if (igual < 0) continue;
    const chave = linha.slice(0, igual).trim();
    const valor = linha.slice(igual + 1).trim();
    if (chave === 'min-release-age') dias = Number(valor);
    else if (chave === 'min-release-age-exclude[]') excecoes.add(valor);
  }
  if (!(dias > 0)) throw new Error('o .npmrc não define um min-release-age válido');
  return { dias, excecoes };
}

/**
 * Pacotes do registro no lockfile: as versões ("nome@versão") e os endereços que não conferem.
 * Ficam de fora a raiz, as pastas dos workspaces, os links para workspaces e as dependências embutidas em outro
 * pacote (elas vêm dentro do arquivo do pai).
 */
export function lerLockfile(lockfile) {
  const versoes = new Map();
  const enderecosErrados = [];
  for (const [caminho, pacote] of Object.entries(lockfile.packages ?? {})) {
    if (!caminho.includes('node_modules/') || pacote.link || pacote.inBundle) continue;
    // Com apelido (`npm:`), o caminho tem o apelido e o campo `name` tem o pacote de verdade.
    const nome = pacote.name ?? caminho.slice(caminho.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const esperado = `${REGISTRO}${nome}/-/${nome.split('/').pop()}-${pacote.version}.tgz`;
    if (pacote.resolved !== esperado) enderecosErrados.push({ caminho, resolved: pacote.resolved });
    versoes.set(`${nome}@${pacote.version}`, { nome, versao: pacote.version });
  }
  return { versoes, enderecosErrados };
}

/** Versões do lockfile atual que não estavam no da base. */
export function versoesNovas(base, atual) {
  return [...atual.entries()].filter(([chave]) => !base.has(chave)).map(([, versao]) => versao);
}

/**
 * Data de publicação de cada versão. Consulta o registro uma vez por pacote: só o documento completo do pacote
 * traz as datas. Tenta de novo em erro passageiro e, se não conseguir, lança (falha fechado).
 */
export async function buscarDatas(versoes, { buscar = fetch, tentativas = 3, paralelas = 8, pausa = esperar } = {}) {
  const versoesPorPacote = new Map();
  for (const { nome, versao } of versoes) {
    versoesPorPacote.set(nome, [...(versoesPorPacote.get(nome) ?? []), versao]);
  }
  const datas = new Map();
  const consultar = async (nome) => {
    for (let tentativa = 1; ; tentativa++) {
      try {
        const resposta = await buscar(`${REGISTRO}${nome.replace('/', '%2F')}`, {
          headers: { accept: 'application/json' },
        });
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        const { time = {} } = await resposta.json();
        for (const versao of versoesPorPacote.get(nome)) {
          datas.set(`${nome}@${versao}`, time[versao] ? new Date(time[versao]) : undefined);
        }
        return;
      } catch (erro) {
        if (tentativa >= tentativas) {
          throw new Error(`não foi possível consultar ${nome} no registro (${erro.message})`, { cause: erro });
        }
        await pausa(1000 * tentativa);
      }
    }
  };
  const fila = [...versoesPorPacote.keys()];
  const consultasEmParalelo = Array.from({ length: Math.min(paralelas, fila.length) }, async () => {
    for (let nome = fila.shift(); nome !== undefined; nome = fila.shift()) await consultar(nome);
  });
  await Promise.all(consultasEmParalelo);
  return datas;
}

/** Versões novas que não cumprem a idade mínima. As que têm exceção no .npmrc passam. */
export function versoesNovasDemais({ novas, datas, dias, excecoes, agora = new Date() }) {
  const limite = agora.getTime() - dias * DIA_EM_MS;
  const recusadas = [];
  for (const { nome, versao } of novas) {
    if (excecoes.has(nome)) continue;
    const data = datas.get(`${nome}@${versao}`);
    if (!data) {
      recusadas.push({ nome, versao, motivo: 'sem data de publicação no registro' });
    } else if (data.getTime() > limite) {
      const idade = (agora.getTime() - data.getTime()) / DIA_EM_MS;
      recusadas.push({ nome, versao, motivo: `publicada há ${idade.toFixed(1)} dias` });
    }
  }
  return recusadas;
}

async function principal(base) {
  const { dias, excecoes } = lerNpmrc(readFileSync('.npmrc', 'utf8'));
  const atual = lerLockfile(JSON.parse(readFileSync('package-lock.json', 'utf8')));
  const lockfileDaBase = execFileSync('git', ['show', `${base}:package-lock.json`], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const anterior = lerLockfile(JSON.parse(lockfileDaBase));
  let recusado = false;

  for (const { caminho, resolved } of atual.enderecosErrados) {
    console.error(`✗ ${caminho}: endereço fora do registro ou de outro pacote (${resolved ?? 'sem endereço'})`);
    recusado = true;
  }

  const novas = versoesNovas(anterior.versoes, atual.versoes);
  console.log(`Versões novas no lockfile em relação a ${base}: ${novas.length}. Idade mínima: ${dias} dias.`);
  if (novas.length > 0) {
    const datas = await buscarDatas(novas);
    for (const { nome, versao, motivo } of versoesNovasDemais({ novas, datas, dias, excecoes })) {
      console.error(`✗ ${nome}@${versao}: ${motivo}`);
      recusado = true;
    }
  }

  if (recusado) {
    console.error('Lockfile recusado. O que fazer: docs/seguranca/dependencias.md');
    process.exitCode = 1;
  } else {
    console.log('Lockfile ok.');
  }
}

if (import.meta.main) {
  try {
    await principal(process.argv[2] ?? 'origin/main');
  } catch (erro) {
    console.error(`Não foi possível verificar o lockfile: ${erro.message}`);
    process.exitCode = 1;
  }
}
