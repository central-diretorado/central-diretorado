/**
 * Preparação GLOBAL dos testes de integração do serviço de desenvolvimento:
 * - PostgreSQL 18 com os papéis de produção (desenvolvimento_migrador dono, desenvolvimento_app aplicação, desenvolvimento_manutencao e
 *   desenvolvimento_lista_unidades) e as migrações aplicadas;
 * - RabbitMQ 4 com a topologia de infra/rabbitmq/definicoes.json e o usuário "identidade", que publica os pedidos de
 *   titulares.
 */
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RabbitMQContainer, type StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import pg from 'pg';
import { Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';
import { migrarDesenvolvimento } from '../src/banco/migrar.js';

declare module 'vitest' {
  export interface ProvidedContext {
    bancoUrl: string;
    bancoUrlMigracao: string;
    bancoUrlManutencao: string;
    mensageriaUrl: string;
    mensageriaUrlAdmin: string;
    mensageriaUrlIdentidade: string;
  }
}

let banco: StartedPostgreSqlContainer | undefined;
let mensageria: StartedRabbitMQContainer | undefined;

async function prepararBanco(projeto: TestProject) {
  banco = await new PostgreSqlContainer('postgres:18-alpine').start();
  const admin = new pg.Client({ connectionString: banco.getConnectionUri() });
  await admin.connect();
  try {
    await admin.query(
      `create role desenvolvimento_migrador login password 'migrador-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(
      `create role desenvolvimento_app login password 'app-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    // Manutenção (ADR 0029 e 0032), como no infra/postgres/init: o papel do comando e o dono da lista de unidades.
    await admin.query(
      `create role desenvolvimento_manutencao login password 'manutencao-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(
      `create role desenvolvimento_lista_unidades nologin nosuperuser nocreatedb nocreaterole bypassrls`,
    );
    await admin.query(`grant desenvolvimento_lista_unidades to desenvolvimento_migrador with inherit false, set true`);
    await admin.query('create database central_desenvolvimento owner desenvolvimento_migrador');
  } finally {
    await admin.end();
  }
  const base = `${banco.getHost()}:${banco.getPort()}/central_desenvolvimento`;
  const bancoUrlMigracao = `postgres://desenvolvimento_migrador:migrador-teste@${base}`;
  await migrarDesenvolvimento(bancoUrlMigracao);
  projeto.provide('bancoUrl', `postgres://desenvolvimento_app:app-teste@${base}`);
  projeto.provide('bancoUrlMigracao', bancoUrlMigracao);
  projeto.provide('bancoUrlManutencao', `postgres://desenvolvimento_manutencao:manutencao-teste@${base}`);
}

/**
 * RabbitMQ 4 com a topologia de infra/rabbitmq/definicoes.json, carregada na partida: a mesma do ambiente local, com a
 * troca de eventos, a fila de cada serviço com a fila de mortos e os usuários com permissões mínimas.
 *
 * A espera é por um healthcheck, até TESTES_LIMITE_RABBITMQ_S (padrão 120 s), e termina quando a porta AMQP aceita
 * conexão: o broker só abre a porta no fim da partida. O healthcheck usa o nc, e não o rabbitmq-diagnostics: a CLI roda
 * como root e, se chega antes do broker, cria o cookie do Erlang como root, e o broker cai sem conseguir lê-lo.
 */
function novoRabbitMq(): RabbitMQContainer {
  const segundos = Number(process.env['TESTES_LIMITE_RABBITMQ_S'] ?? '120');
  if (!Number.isFinite(segundos) || segundos <= 0) {
    throw new Error('TESTES_LIMITE_RABBITMQ_S deve ser um número de segundos maior que zero.');
  }
  const definicoes = fileURLToPath(new URL('../../../infra/rabbitmq/definicoes.json', import.meta.url));
  return (
    new RabbitMQContainer('rabbitmq:4-management-alpine')
      .withCopyFilesToContainer([{ source: definicoes, target: '/etc/rabbitmq/definicoes.json' }])
      .withCopyContentToContainer([
        {
          content: 'load_definitions = /etc/rabbitmq/definicoes.json\n',
          target: '/etc/rabbitmq/conf.d/90-definicoes.conf',
        },
      ])
      // As falhas dentro do startPeriod não contam: o container só fica "unhealthy" depois do limite.
      .withHealthCheck({
        test: ['CMD', 'nc', '-z', '-w', '1', '127.0.0.1', '5672'],
        interval: 1_000,
        timeout: 5_000,
        retries: 3,
        startPeriod: segundos * 1_000,
      })
      .withWaitStrategy(Wait.forHealthCheck())
      .withStartupTimeout(segundos * 1_000)
  );
}

/** URL do vhost "central" com um usuário do definicoes.json (senhas públicas de desenvolvimento) ou de teste. */
function urlDaMensageria(usuario: string, senha: string): string {
  return `amqp://${usuario}:${senha}@${mensageria!.getHost()}:${mensageria!.getMappedPort(5672)}/central`;
}

/**
 * Usuário "identidade", que publica os pedidos de titulares: só escreve na troca de eventos. Ainda não está no
 * definicoes.json porque a identidade ainda não publica; aqui o teste faz as vezes dela.
 */
async function criarUsuarioDaIdentidade(): Promise<void> {
  for (const comando of [
    ['rabbitmqctl', 'add_user', 'identidade', 'identidade-teste'],
    ['rabbitmqctl', 'set_permissions', '-p', 'central', 'identidade', '^$', '^central\\.eventos$', '^$'],
  ]) {
    const resultado = await mensageria!.exec(comando);
    if (resultado.exitCode !== 0) throw new Error(`${comando.join(' ')}: ${resultado.output}`);
  }
}

async function prepararMensageria(projeto: TestProject) {
  mensageria = await novoRabbitMq().start();
  await criarUsuarioDaIdentidade();
  projeto.provide('mensageriaUrl', urlDaMensageria('desenvolvimento', 'desenvolvimento-dev'));
  projeto.provide('mensageriaUrlAdmin', urlDaMensageria('admin', 'admin-dev'));
  projeto.provide('mensageriaUrlIdentidade', urlDaMensageria('identidade', 'identidade-teste'));
}

export default async function preparar(projeto: TestProject) {
  await Promise.all([prepararBanco(projeto), prepararMensageria(projeto)]);
  return async () => {
    await Promise.all([banco?.stop(), mensageria?.stop()]);
  };
}
