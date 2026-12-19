// Apaga do node_modules de produção tudo o que os workspaces da imagem não alcançam pelas dependências obrigatórias.
//
// Por que existe: o better-auth (que vem pelo @central/contratos) declara como dependências opcionais (peer opcional)
// o next, o react, o react-dom, o vitest e o drizzle-kit. Quando um pacote opcional já está no lockfile, o npm o
// instala para satisfazê-la, e no monorepo todos estão: o next pela web, o vitest e o drizzle-kit pelos testes e
// migrações. O `npm ci --omit=dev` mantém esses pacotes, e nem `--omit=peer` nem `npm prune` os tiram (testado em
// 19/12/2026 com o npm 11). Assim, a imagem de cada serviço levava o Next.js, o vite, o typescript e três versões do
// esbuild: código que nada executa em produção, mas que entra na superfície de ataque e na varredura de
// vulnerabilidades. Lista e motivo: docs/seguranca/dependencias.md.
//
// O que alcança: a partir dos workspaces informados, `dependencies`, `optionalDependencies` instaladas e
// `peerDependencies` obrigatórias, resolvidas como o Node resolve (node_modules do próprio pacote e dos diretórios
// acima). Peer marcado como opcional em `peerDependenciesMeta` não é seguido. Os links dos workspaces
// (node_modules/@central/*) ficam.
// Falha fechado: dependência obrigatória que não está instalada interrompe o build.
//
// Uso (no estágio de dependências de produção do servicos/Dockerfile):
//   node scripts/podar-dependencias.mjs <raiz> <workspace>...
// Sem dependências (só o Node).
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function lerManifesto(diretorio) {
  return JSON.parse(readFileSync(join(diretorio, 'package.json'), 'utf8'));
}

/** Diretório real do pacote `nome` visto de `origem`, como o Node resolve; undefined se não estiver instalado. */
export function resolverPacote(raiz, origem, nome) {
  let diretorio = origem;
  for (;;) {
    const candidato = join(diretorio, 'node_modules', nome);
    if (existsSync(join(candidato, 'package.json'))) return realpathSync(candidato);
    if (diretorio === raiz) return undefined;
    const acima = dirname(diretorio);
    if (acima === diretorio) return undefined;
    diretorio = acima;
  }
}

/** Nomes que o pacote exige em produção: [obrigatórios, opcionais instalados se houver]. */
function dependenciasDe(manifesto) {
  const opcionaisDoPeer = manifesto.peerDependenciesMeta ?? {};
  const obrigatorias = [
    ...Object.keys(manifesto.dependencies ?? {}),
    ...Object.keys(manifesto.peerDependencies ?? {}).filter((nome) => opcionaisDoPeer[nome]?.optional !== true),
  ];
  const opcionais = Object.keys(manifesto.optionalDependencies ?? {});
  return { obrigatorias: obrigatorias.filter((nome) => !opcionais.includes(nome)), opcionais };
}

/** Diretórios reais de todos os pacotes alcançados a partir dos workspaces. */
export function pacotesAlcancados(raiz, workspaces) {
  const alcancados = new Set();
  const fila = workspaces.map((workspace) => realpathSync(join(raiz, workspace)));
  const faltando = [];
  while (fila.length > 0) {
    const diretorio = fila.pop();
    if (alcancados.has(diretorio)) continue;
    alcancados.add(diretorio);
    const manifesto = lerManifesto(diretorio);
    const { obrigatorias, opcionais } = dependenciasDe(manifesto);
    for (const nome of obrigatorias) {
      const encontrado = resolverPacote(raiz, diretorio, nome);
      if (encontrado === undefined) faltando.push(`${nome} (exigido por ${manifesto.name})`);
      else fila.push(encontrado);
    }
    for (const nome of opcionais) {
      const encontrado = resolverPacote(raiz, diretorio, nome);
      if (encontrado !== undefined) fila.push(encontrado);
    }
  }
  if (faltando.length > 0) throw new Error(`Dependência obrigatória não instalada: ${faltando.join(', ')}`);
  return alcancados;
}

/** Diretórios de pacote dentro de um node_modules (com escopos e node_modules aninhados), sem os links. */
export function pacotesInstalados(nodeModules) {
  const pacotes = [];
  if (!existsSync(nodeModules)) return pacotes;
  for (const entrada of readdirSync(nodeModules)) {
    if (entrada.startsWith('.')) continue;
    const caminho = join(nodeModules, entrada);
    if (lstatSync(caminho).isSymbolicLink()) continue;
    if (entrada.startsWith('@')) {
      for (const subentrada of readdirSync(caminho)) {
        const caminhoNoEscopo = join(caminho, subentrada);
        if (lstatSync(caminhoNoEscopo).isSymbolicLink()) continue;
        pacotes.push(caminhoNoEscopo, ...pacotesInstalados(join(caminhoNoEscopo, 'node_modules')));
      }
      continue;
    }
    pacotes.push(caminho, ...pacotesInstalados(join(caminho, 'node_modules')));
  }
  return pacotes;
}

/** Apaga links do .bin que apontam para pacotes apagados e escopos que ficaram vazios. */
function limparSobras(nodeModules) {
  const bin = join(nodeModules, '.bin');
  if (existsSync(bin)) {
    for (const entrada of readdirSync(bin)) {
      const caminho = join(bin, entrada);
      if (!existsSync(caminho)) unlinkSync(caminho);
    }
  }
  for (const entrada of readdirSync(nodeModules)) {
    const caminho = join(nodeModules, entrada);
    if (entrada.startsWith('@') && readdirSync(caminho).length === 0) rmSync(caminho, { recursive: true });
  }
  // O lockfile escondido do npm descreveria pacotes que não existem mais.
  rmSync(join(nodeModules, '.package-lock.json'), { force: true });
}

/** Apaga os pacotes não alcançados. Devolve os caminhos apagados, relativos à raiz. */
export function podar(raiz, workspaces) {
  const raizReal = realpathSync(raiz);
  const alcancados = pacotesAlcancados(raizReal, workspaces);
  const pastasDeNodeModules = [
    join(raizReal, 'node_modules'),
    ...workspaces.map((w) => join(raizReal, w, 'node_modules')),
  ];
  const apagados = [];
  for (const nodeModules of pastasDeNodeModules) {
    for (const pacote of pacotesInstalados(nodeModules)) {
      if (!existsSync(pacote) || alcancados.has(realpathSync(pacote))) continue;
      rmSync(pacote, { recursive: true });
      apagados.push(pacote.slice(raizReal.length + 1).replaceAll('\\', '/'));
    }
    if (existsSync(nodeModules)) limparSobras(nodeModules);
  }
  return apagados;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [raiz, ...workspaces] = process.argv.slice(2);
  if (raiz === undefined || workspaces.length === 0) {
    console.error('Uso: node scripts/podar-dependencias.mjs <raiz> <workspace>...');
    process.exit(2);
  }
  const apagados = podar(raiz, workspaces);
  console.log(`Pacotes fora do alcance dos workspaces, apagados: ${apagados.length}`);
  for (const caminho of apagados) console.log(`- ${caminho}`);
}
