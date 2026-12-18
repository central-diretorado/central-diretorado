// Testes do gerar-segredos.mjs. Rodam com `node --test` (npm run test:scripts), sem dependências.
//
// Por quê: papel de banco ou usuário do RabbitMQ novo sem senha na demonstração fica com a senha pública do
// repositório, ou o serviço não sobe. Aqui o script roda de verdade numa cópia temporária, e o resultado é conferido
// com os papéis com LOGIN do SQL de init, os usuários do definicoes.json e as URLs do docker-compose.yml.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';

const raiz = join(import.meta.dirname, '..', '..');
const ler = (caminho) => readFileSync(join(raiz, caminho), 'utf8');

/** Papéis criados pelo SQL de init: listas do \set vezes os sufixos de cada CREATE ROLE, separados por LOGIN. */
function papeisDoInit(sql) {
  const listas = Object.fromEntries(
    [...sql.matchAll(/^\\set (\w+) '\{([^}]*)\}'/gm)].map(([, nome, itens]) => [nome, itens.split(',')]),
  );
  const papeis = { comLogin: new Set(), semLogin: new Set() };
  for (const comando of sql.split('\\gexec')) {
    const tipo = /CREATE ROLE %I (NO)?LOGIN/.exec(comando);
    if (!tipo) continue;
    const lista = /unnest\(:'(\w+)'::text\[\]\)/.exec(comando)?.[1];
    assert.ok(lista && listas[lista], `CREATE ROLE sem lista conhecida: ${comando.trim().slice(0, 80)}`);
    const sufixos = [...comando.matchAll(/servico \|\| '(_\w+)'/g)].map(([, sufixo]) => sufixo);
    assert.ok(sufixos.length > 0, 'CREATE ROLE sem sufixo de papel');
    for (const servico of listas[lista]) {
      for (const sufixo of sufixos) (tipo[1] ? papeis.semLogin : papeis.comLogin).add(`${servico}${sufixo}`);
    }
  }
  return papeis;
}

/** Variáveis de ambiente de cada serviço de um arquivo do compose (só o bloco environment, em formato de mapa). */
function ambientesDoCompose(yaml) {
  const servicos = {};
  let servico;
  let naSecaoDeServicos = false;
  for (const linha of yaml.split('\n')) {
    if (/^\S/.test(linha)) naSecaoDeServicos = linha.startsWith('services:');
    const novo = /^ {2}([a-z][\w-]*):\s*$/.exec(linha);
    if (naSecaoDeServicos && novo) servicos[(servico = novo[1])] = {};
    const variavel = /^ {6}([A-Z][A-Z0-9_]*):\s*(.+)$/.exec(linha);
    if (naSecaoDeServicos && servico && variavel) servicos[servico][variavel[1]] = variavel[2].trim();
  }
  return servicos;
}

/** Serviços de um arquivo do compose com a chave ports, e o valor dela (a primeira linha). */
function portasDoCompose(yaml) {
  const portas = {};
  let servico;
  let naSecaoDeServicos = false;
  for (const linha of yaml.split('\n')) {
    if (/^\S/.test(linha)) naSecaoDeServicos = linha.startsWith('services:');
    const novo = /^ {2}([a-z][\w-]*):\s*$/.exec(linha);
    if (naSecaoDeServicos && novo) servico = novo[1];
    const porta = /^ {4}ports:\s*(.*)$/.exec(linha);
    if (naSecaoDeServicos && servico && porta) portas[servico] = porta[1].trim();
  }
  return portas;
}

let pasta;
let ambiente;
let senhasSql;
let definicoesGeradas;

before(() => {
  pasta = mkdtempSync(join(tmpdir(), 'gerar-segredos-'));
  for (const arquivo of [
    'infra/demo/gerar-segredos.mjs',
    'infra/postgres/init/01-papeis-e-bancos.sql',
    'infra/rabbitmq/definicoes.json',
  ]) {
    mkdirSync(dirname(join(pasta, arquivo)), { recursive: true });
    cpSync(join(raiz, arquivo), join(pasta, arquivo));
  }
  execFileSync(process.execPath, [join(pasta, 'infra/demo/gerar-segredos.mjs')], {
    env: {
      PATH: process.env.PATH,
      DEMO_DOMINIO: 'demo.exemplo.com.br',
      DEMO_CONTA_1_EMAIL: 'pessoa@exemplo.com.br',
      DEMO_CONTA_1_NOME: 'Pessoa de Teste',
    },
    stdio: 'pipe',
  });
  ambiente = Object.fromEntries(
    readFileSync(join(pasta, 'infra/demo/.env.demo'), 'utf8')
      .split('\n')
      .filter((linha) => /^[A-Z]/.test(linha))
      .map((linha) => [linha.slice(0, linha.indexOf('=')), linha.slice(linha.indexOf('=') + 1)]),
  );
  senhasSql = readFileSync(join(pasta, 'infra/demo/gerado/postgres-init/02-senhas.sql'), 'utf8');
  definicoesGeradas = JSON.parse(readFileSync(join(pasta, 'infra/demo/gerado/rabbitmq/definicoes.json'), 'utf8'));
});

after(() => rmSync(pasta, { recursive: true, force: true }));

describe('gerar-segredos', () => {
  it('troca a senha de todo papel com LOGIN do SQL de init, e de nenhum outro', () => {
    const { comLogin, semLogin } = papeisDoInit(ler('infra/postgres/init/01-papeis-e-bancos.sql'));
    assert.ok(comLogin.has('equipe_app') && comLogin.has('equipe_manutencao'), 'leitura do SQL de init falhou');
    assert.ok(semLogin.has('equipe_lista_unidades'), 'leitura do SQL de init falhou');
    const alterados = new Set(
      [...senhasSql.matchAll(/^ALTER ROLE "([\w]+)" PASSWORD '[\w-]{43}';$/gm)].map((m) => m[1]),
    );
    const emOrdem = (lista) => lista.toSorted((a, b) => a.localeCompare(b));
    assert.deepEqual(emOrdem([...alterados]), emOrdem([...comLogin]));
    for (const papel of comLogin) assert.ok(ambiente[`SENHA_${papel.toUpperCase()}`], `sem SENHA_ para ${papel}`);
    for (const papel of semLogin) assert.ok(!alterados.has(papel), `${papel} é NOLOGIN e não deveria ter senha`);
  });

  it('dá senha nova a todo usuário do definicoes.json', () => {
    const originais = JSON.parse(ler('infra/rabbitmq/definicoes.json')).users;
    assert.deepEqual(
      definicoesGeradas.users.map((u) => u.name),
      originais.map((u) => u.name),
    );
    for (const usuario of definicoesGeradas.users) {
      const original = originais.find((u) => u.name === usuario.name);
      assert.notEqual(usuario.password_hash, original.password_hash, `hash público mantido: ${usuario.name}`);
      assert.ok(ambiente[`SENHA_MENSAGERIA_${usuario.name.toUpperCase()}`], `sem senha para ${usuario.name}`);
    }
  });

  it('o compose.demo.yml troca toda URL com senha do docker-compose.yml por uma com senha gerada', () => {
    const base = ambientesDoCompose(ler('docker-compose.yml'));
    const demo = ambientesDoCompose(ler('infra/demo/compose.demo.yml'));
    let urls = 0;
    for (const [servico, variaveis] of Object.entries(base)) {
      for (const [nome, valor] of Object.entries(variaveis)) {
        if (!/^\w+:\/\/[^:/@\s]+:[^@\s]+@/.test(valor)) continue;
        urls++;
        const nova = demo[servico]?.[nome];
        assert.ok(nova, `${servico}.${nome} fica com a senha pública na demonstração`);
        assert.match(nova, /:\$\{SENHA_[A-Z_]+:\?\}@/, `${servico}.${nome} sem senha gerada`);
      }
    }
    assert.ok(urls >= 10, 'leitura do docker-compose.yml falhou');
  });

  it('o compose.demo.yml não publica nenhuma porta que o docker-compose.yml publica', () => {
    const base = portasDoCompose(ler('docker-compose.yml'));
    const demo = portasDoCompose(ler('infra/demo/compose.demo.yml'));
    assert.ok(Object.keys(base).length >= 3, 'leitura do docker-compose.yml falhou');
    for (const servico of Object.keys(base)) {
      assert.equal(demo[servico], '!reset []', `${servico} publica porta na demonstração`);
    }
  });

  it('o compose.demo.yml troca toda senha de exemplo (-dev) do docker-compose.yml por uma gerada', () => {
    const base = ambientesDoCompose(ler('docker-compose.yml'));
    const demo = ambientesDoCompose(ler('infra/demo/compose.demo.yml'));
    let senhas = 0;
    for (const [servico, variaveis] of Object.entries(base)) {
      for (const [nome, valor] of Object.entries(variaveis)) {
        if (!/-dev\b/.test(valor)) continue;
        senhas++;
        assert.match(
          demo[servico]?.[nome] ?? '',
          /\$\{[A-Z_]+:\?[^}]*\}/,
          `${servico}.${nome} fica com a senha pública`,
        );
      }
    }
    assert.ok(senhas >= 15, 'leitura do docker-compose.yml falhou');
    for (const nome of [
      'SENHA_REGISTRO_ADMIN',
      'SENHA_REGISTRO_IDENTIDADE',
      'SENHA_REGISTRO_MANUTENCAO_EQUIPE',
      'SENHA_REGISTRO_MANUTENCAO_EXECUCAO',
      'SENHA_REGISTRO_MANUTENCAO_DESENVOLVIMENTO',
    ]) {
      assert.match(ambiente[nome] ?? '', /^[A-Za-z0-9_-]{8,40}$/, `${nome}: o MinIO aceita de 8 a 40 caracteres`);
    }
  });

  it('recusa e-mail com caractere que o shell interpreta (o .env.demo é lido com source)', () => {
    const outra = mkdtempSync(join(tmpdir(), 'gerar-segredos-email-'));
    try {
      mkdirSync(join(outra, 'infra/demo'), { recursive: true });
      cpSync(join(raiz, 'infra/demo/gerar-segredos.mjs'), join(outra, 'infra/demo/gerar-segredos.mjs'));
      for (const email of ['a$1@exemplo.com', 'a;b@exemplo.com', 'a`b`@exemplo.com', 'a|b@exemplo.com', 'a(b)@x.com']) {
        assert.throws(
          () =>
            execFileSync(process.execPath, [join(outra, 'infra/demo/gerar-segredos.mjs')], {
              env: { PATH: process.env.PATH, DEMO_DOMINIO: 'demo.exemplo.com.br', DEMO_CONTA_1_EMAIL: email },
              stdio: 'pipe',
            }),
          /E-mail inválido/,
          email,
        );
      }
    } finally {
      rmSync(outra, { recursive: true, force: true });
    }
  });

  it('toda variável obrigatória do compose.demo.yml sai no .env.demo', () => {
    const obrigatorias = new Set(
      [...ler('infra/demo/compose.demo.yml').matchAll(/\$\{([A-Z][A-Z0-9_]*):\?\}/g)].map((m) => m[1]),
    );
    for (const nome of obrigatorias) assert.ok(nome in ambiente, `${nome} não sai no .env.demo`);
  });
  it('--mensageria: usuário novo do RabbitMQ ganha senha num .env.demo antigo, sem mudar as que já existem', () => {
    const arquivoDoEnv = join(pasta, 'infra/demo/.env.demo');
    const completo = readFileSync(arquivoDoEnv, 'utf8');
    // Um .env.demo de antes do usuário da identidade no RabbitMQ.
    const antigo = completo.replace(/^SENHA_MENSAGERIA_IDENTIDADE=.*\n/m, '');
    assert.notEqual(antigo, completo);
    writeFileSync(arquivoDoEnv, antigo);
    const mensageria = () =>
      execFileSync(process.execPath, [join(pasta, 'infra/demo/gerar-segredos.mjs'), '--mensageria'], {
        env: { PATH: process.env.PATH },
        stdio: 'pipe',
      });
    mensageria();
    const depois = readFileSync(arquivoDoEnv, 'utf8');
    assert.ok(depois.startsWith(antigo), 'as variáveis que já existiam mudaram');
    const nova = /^SENHA_MENSAGERIA_IDENTIDADE=([\w-]{43})$/m.exec(depois)?.[1];
    assert.ok(nova, 'sem senha nova para o usuário identidade');
    assert.notEqual(nova, ambiente.SENHA_MENSAGERIA_IDENTIDADE);
    assert.equal(depois, `${antigo}SENHA_MENSAGERIA_IDENTIDADE=${nova}\n`, 'só a senha que faltava entra');
    const definicoes = JSON.parse(readFileSync(join(pasta, 'infra/demo/gerado/rabbitmq/definicoes.json'), 'utf8'));
    const originais = JSON.parse(ler('infra/rabbitmq/definicoes.json')).users;
    assert.deepEqual(
      definicoes.users.map((u) => u.name),
      originais.map((u) => u.name),
    );
    for (const usuario of definicoes.users) {
      const original = originais.find((u) => u.name === usuario.name);
      assert.notEqual(usuario.password_hash, original.password_hash, `hash público mantido: ${usuario.name}`);
      // O hash é da senha do .env.demo: base64(sal de 4 bytes + sha256(sal + senha)).
      const bruto = Buffer.from(usuario.password_hash, 'base64');
      const senha = /^SENHA_MENSAGERIA_(\w+)=(.*)$/gm;
      const daConta = [...depois.matchAll(senha)].find(([, nome]) => nome === usuario.name.toUpperCase())?.[2] ?? '';
      const esperado = createHash('sha256')
        .update(Buffer.concat([bruto.subarray(0, 4), Buffer.from(daConta, 'utf8')]))
        .digest();
      assert.deepEqual(bruto.subarray(4), esperado, `hash não confere com a senha do .env.demo: ${usuario.name}`);
    }
    // Sem usuário novo, o .env.demo fica como está.
    mensageria();
    assert.equal(readFileSync(arquivoDoEnv, 'utf8'), depois);
  });
});
