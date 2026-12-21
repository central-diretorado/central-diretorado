/**
 * Gera os segredos do ambiente de DEMONSTRAÇÃO (docs/guias/demonstracao.md). Roda uma vez, no computador que sobe a
 * demonstração, chamado pelo infra/demo/subir-local.sh.
 *
 * Por que não reaproveita nada do desenvolvimento: as senhas de banco, de mensageria e do registro imutável do
 * repositório são públicas (infra/postgres/init, infra/rabbitmq/definicoes.json, docker-compose.yml). A demonstração fica na internet, então
 * tudo é gerado na hora da subida, só na máquina da demonstração, e nunca entra no git (.gitignore: .env.* e infra/demo/gerado/).
 *
 * Entrada (variáveis de ambiente): DEMO_DOMINIO, CLOUDFLARE_TUNNEL_TOKEN (pode ficar vazio no teste sem túnel),
 * DEMO_CONTA_1_EMAIL, DEMO_CONTA_1_NOME e, opcionais, DEMO_CONTA_2_EMAIL e DEMO_CONTA_2_NOME.
 *
 * Saída (o .env.demo com permissão 600; a pasta gerado/ com 700, só o dono entra):
 *   infra/demo/.env.demo                                   variáveis do compose (segredos, domínio, contas)
 *   infra/demo/gerado/postgres-init/01-papeis-e-bancos.sql cópia do original (cria papéis e bancos)
 *   infra/demo/gerado/postgres-init/02-senhas.sql          troca a senha pública de cada papel por uma nova
 *   infra/demo/gerado/rabbitmq/definicoes.json             topologia original com hashes de senhas novas
 *
 * Não sobrescreve um .env.demo existente (os bancos já foram criados com aquelas senhas); use --forcar só depois de
 * apagar os volumes (infra/demo/remover-local.sh).
 *
 * --mensageria (com um .env.demo existente; o subir-local.sh chama a cada subida): regrava só o
 * gerado/rabbitmq/definicoes.json a partir do definicoes.json atual. Usuário novo do RabbitMQ ganha senha, acrescentada
 * ao .env.demo; as que já existem ficam. O RabbitMQ relê as definições quando reinicia.
 */
import { createHash, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..');
const destinoDoEnv = join(import.meta.dirname, '.env.demo');
const gerado = join(import.meta.dirname, 'gerado');
// Os papéis com LOGIN do infra/postgres/init/01-papeis-e-bancos.sql e os usuários do infra/rabbitmq/definicoes.json.
// O <servico>_lista_unidades é NOLOGIN: não tem senha. O gerar-segredos.spec.mjs confere as listas com esses arquivos
// e com o compose.demo.yml; papel ou usuário novo que faltar aqui quebra o teste.
const SERVICOS_COM_BANCO = ['identidade', 'equipe', 'execucao', 'desenvolvimento'];
const SERVICOS_COM_MANUTENCAO = ['identidade', 'equipe', 'execucao', 'desenvolvimento'];
const USUARIOS_DA_MENSAGERIA = ['admin', 'identidade', 'equipe', 'execucao', 'desenvolvimento'];

function falhar(mensagem) {
  console.error(`gerar-segredos: ${mensagem}`);
  process.exit(1);
}

/** Topologia do RabbitMQ do repositório, com o hash de uma senha gerada para cada usuário. */
function gravarDefinicoesDaMensageria(senhasDaMensageria) {
  const definicoes = JSON.parse(readFileSync(join(raiz, 'infra/rabbitmq/definicoes.json'), 'utf8'));
  for (const usuario of definicoes.users) {
    const nova = senhasDaMensageria[usuario.name];
    if (!nova) falhar(`Usuário do RabbitMQ sem senha gerada: ${usuario.name}. Atualize este script.`);
    usuario.password_hash = hashDoRabbit(nova);
    usuario.hashing_algorithm = 'rabbit_password_hashing_sha256';
  }
  definicoes._comentario = 'Gerado por infra/demo/gerar-segredos.mjs a partir de infra/rabbitmq/definicoes.json.';
  gravarParaContainer(join(gerado, 'rabbitmq/definicoes.json'), `${JSON.stringify(definicoes, null, 2)}\n`);
}

if (process.argv.includes('--mensageria')) {
  if (!existsSync(destinoDoEnv))
    falhar('--mensageria precisa do infra/demo/.env.demo (rode sem a opção na primeira vez).');
  const existente = readFileSync(destinoDoEnv, 'utf8');
  const variaveisAtuais = new Map(
    existente
      .split('\n')
      .filter((linha) => linha.includes('='))
      .map((linha) => [linha.slice(0, linha.indexOf('=')), linha.slice(linha.indexOf('=') + 1)]),
  );
  const senhas = {};
  const novas = [];
  for (const usuario of USUARIOS_DA_MENSAGERIA) {
    const nome = `SENHA_MENSAGERIA_${usuario.toUpperCase()}`;
    const atual = variaveisAtuais.get(nome) || undefined;
    senhas[usuario] = atual ?? randomBytes(32).toString('base64url');
    if (!atual) novas.push(`${nome}=${senhas[usuario]}`);
  }
  // Primeiro o .env.demo: se a gravação parar no meio, a senha nova não fica só no hash.
  if (novas.length > 0) {
    gravarPrivado(destinoDoEnv, `${existente.replace(/\n?$/, '\n')}${novas.join('\n')}\n`);
    console.log(`Senhas novas do RabbitMQ gravadas no infra/demo/.env.demo: ${novas.length}.`);
  }
  gravarDefinicoesDaMensageria(senhas);
  process.exit(0);
}

if (existsSync(destinoDoEnv) && !process.argv.includes('--forcar')) {
  falhar('infra/demo/.env.demo já existe. Os bancos usam essas senhas: apague os volumes antes de gerar de novo.');
}

const dominio = (process.env.DEMO_DOMINIO ?? '').trim().toLowerCase();
if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(dominio)) {
  falhar('DEMO_DOMINIO inválido (ex.: central-demo.palaciosystems.com.br).');
}
const tokenDoTunel = (process.env.CLOUDFLARE_TUNNEL_TOKEN ?? '').trim();
if (tokenDoTunel && !/^[A-Za-z0-9_=+/.-]+$/.test(tokenDoTunel))
  falhar('CLOUDFLARE_TUNNEL_TOKEN com caracteres inválidos.');

const contas = [1, 2].map((n) => ({
  email: (process.env[`DEMO_CONTA_${n}_EMAIL`] ?? '').trim().toLowerCase(),
  nome: (process.env[`DEMO_CONTA_${n}_NOME`] ?? '').trim(),
}));
if (!contas[0].email) falhar('Informe DEMO_CONTA_1_EMAIL.');
for (const conta of contas.filter((c) => c.email)) {
  // Só caracteres que o shell não interpreta: o subir-local.sh lê o .env.demo com `source`.
  if (!/^[a-z0-9._%+-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(conta.email)) {
    falhar(`E-mail inválido: ${conta.email}`);
  }
  if (conta.nome.length < 2 || /['"\n$`\\]/.test(conta.nome)) falhar('Nome da conta: 2+ caracteres, sem aspas nem $.');
}

// base64url: só [A-Za-z0-9_-], então a senha vai direto em URL de conexão, em literal SQL e no .env, sem escapar.
const senha = () => randomBytes(32).toString('base64url');
const segredo = () => randomBytes(48).toString('base64');
// O MinIO recusa segredo com mais de 40 caracteres: 24 bytes dão 32 em base64url (192 bits).
const senhaDoRegistro = () => randomBytes(24).toString('base64url');

/** Hash do RabbitMQ (rabbit_password_hashing_sha256): base64(sal de 4 bytes + sha256(sal + senha)). */
function hashDoRabbit(texto) {
  const sal = randomBytes(4);
  const resumo = createHash('sha256')
    .update(Buffer.concat([sal, Buffer.from(texto, 'utf8')]))
    .digest();
  return Buffer.concat([sal, resumo]).toString('base64');
}

const { privateKey } = generateKeyPairSync('ed25519');
const chavePrivada = { ...privateKey.export({ format: 'jwk' }), kid: `demo-${randomUUID()}`, alg: 'EdDSA', use: 'sig' };

const senhasDoBanco = Object.fromEntries([
  ...SERVICOS_COM_BANCO.flatMap((servico) => [
    [`${servico}_app`, senha()],
    [`${servico}_migrador`, senha()],
  ]),
  ...SERVICOS_COM_MANUTENCAO.map((servico) => [`${servico}_manutencao`, senha()]),
]);
const senhasDaMensageria = Object.fromEntries(USUARIOS_DA_MENSAGERIA.map((usuario) => [usuario, senha()]));

const variaveis = {
  DEMO_DOMINIO: dominio,
  CLOUDFLARE_TUNNEL_TOKEN: tokenDoTunel,
  POSTGRES_PASSWORD: senha(),
  ...Object.fromEntries(Object.entries(senhasDoBanco).map(([papel, valor]) => [`SENHA_${papel.toUpperCase()}`, valor])),
  ...Object.fromEntries(
    Object.entries(senhasDaMensageria).map(([usuario, valor]) => [`SENHA_MENSAGERIA_${usuario.toUpperCase()}`, valor]),
  ),
  SENHA_REGISTRO_ADMIN: senhaDoRegistro(),
  SENHA_REGISTRO_IDENTIDADE: senhaDoRegistro(),
  SENHA_REGISTRO_MANUTENCAO_EQUIPE: senhaDoRegistro(),
  SENHA_REGISTRO_MANUTENCAO_EXECUCAO: senhaDoRegistro(),
  SENHA_REGISTRO_MANUTENCAO_DESENVOLVIMENTO: senhaDoRegistro(),
  BETTER_AUTH_SECRET: segredo(),
  CHAVE_DO_GATEWAY: segredo(),
  // Aspas simples: o valor é JSON (tem aspas duplas). O Docker Compose entende.
  CONTEXTO_CHAVE_PRIVADA: `'${JSON.stringify(chavePrivada)}'`,
  DEMO_CONTA_1_EMAIL: contas[0].email,
  DEMO_CONTA_1_NOME: `'${contas[0].nome}'`,
  DEMO_CONTA_2_EMAIL: contas[1].email,
  DEMO_CONTA_2_NOME: contas[1].email ? `'${contas[1].nome}'` : '',
};

/** Arquivo que só o dono lê (o .env.demo, lido pelo docker compose). */
function gravarPrivado(caminho, conteudo) {
  writeFileSync(caminho, conteudo, { mode: 0o600 });
  chmodSync(caminho, 0o600); // o mode do writeFileSync não muda um arquivo que já existia
}

/**
 * Arquivo montado num container que roda com outro usuário (postgres, rabbitmq): precisa ser legível por ele. O
 * sigilo vem da pasta gerado/ (0700, só o dono entra); dentro do container, o bind mount dá acesso direto
 * às subpastas, sem passar pela de cima.
 */
function gravarParaContainer(caminho, conteudo) {
  writeFileSync(caminho, conteudo, { mode: 0o644 });
  chmodSync(caminho, 0o644);
}

mkdirSync(gerado, { recursive: true, mode: 0o700 });
chmodSync(gerado, 0o700);
for (const subpasta of ['postgres-init', 'rabbitmq']) {
  mkdirSync(join(gerado, subpasta), { recursive: true });
  chmodSync(join(gerado, subpasta), 0o755);
}

// 01: o mesmo SQL do desenvolvimento (cria papéis e bancos). 02: troca a senha pública de cada papel. Os dois rodam
// em ordem, só na criação do volume. O 01 é cópia (não link) para o conjunto montado ficar completo.
gravarParaContainer(
  join(gerado, 'postgres-init/01-papeis-e-bancos.sql'),
  readFileSync(join(raiz, 'infra/postgres/init/01-papeis-e-bancos.sql'), 'utf8'),
);
gravarParaContainer(
  join(gerado, 'postgres-init/02-senhas.sql'),
  [
    '-- Gerado por infra/demo/gerar-segredos.mjs: senhas novas da demonstração (as do 01 são públicas).',
    ...Object.entries(senhasDoBanco).map(([papel, valor]) => `ALTER ROLE "${papel}" PASSWORD '${valor}';`),
    '',
  ].join('\n'),
);

gravarDefinicoesDaMensageria(senhasDaMensageria);

gravarPrivado(
  destinoDoEnv,
  [
    '# Gerado por infra/demo/gerar-segredos.mjs. SEGREDOS: não copie para fora deste computador.',
    ...Object.entries(variaveis).map(([nome, valor]) => `${nome}=${valor}`),
    '',
  ].join('\n'),
);
console.log('Segredos gerados em infra/demo/.env.demo e infra/demo/gerado/ (.env.demo 600; gerado/ 700).');
