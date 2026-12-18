/**
 * Preparação GLOBAL dos testes de integração da identidade: PostgreSQL 18 descartável, papéis como
 * em produção (identidade_migrador dono, identidade_app aplicação, identidade_manutencao e identidade_lista_unidades
 * da manutenção; nenhum superusuário) e migrações
 * aplicadas pelo mesmo código de produção. Sobe também o registro imutável (MinIO com Object Lock), sem o qual a
 * identidade não sobe (ADR 0032), e o RabbitMQ com a topologia de infra/rabbitmq/definicoes.json, onde a identidade
 * publica com o usuário dela.
 */
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RabbitMQContainer, type StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import pg from 'pg';
import { Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';
import { migrarIdentidade } from '../src/banco/migrar.js';
import { type ServidorS3, subirServidorS3 } from './servidor-s3.js';

declare module 'vitest' {
  export interface ProvidedContext {
    bancoUrl: string;
    bancoUrlMigracao: string;
    bancoUrlManutencao: string;
    registroEndereco: string;
    mensageriaUrl: string;
    mensageriaUrlAdmin: string;
  }
}

let container: StartedPostgreSqlContainer | undefined;
let servidorS3: ServidorS3 | undefined;
let mensageria: StartedRabbitMQContainer | undefined;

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

export default async function preparar(projeto: TestProject) {
  // Os containers sobem juntos: a partida do MinIO e a do RabbitMQ não somam ao tempo do PostgreSQL.
  const s3 = subirServidorS3();
  const broker = novoRabbitMq().start();
  container = await new PostgreSqlContainer('postgres:18-alpine').start();
  servidorS3 = await s3;
  mensageria = await broker;
  const admin = new pg.Client({ connectionString: container.getConnectionUri() });
  await admin.connect();
  try {
    await admin.query(
      `create role identidade_migrador login password 'migrador-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(
      `create role identidade_app login password 'app-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    // Manutenção (ADR 0029 e 0032), como no infra/postgres/init: o papel do comando e o dono da lista de unidades.
    await admin.query(
      `create role identidade_manutencao login password 'manutencao-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(`create role identidade_lista_unidades nologin nosuperuser nocreatedb nocreaterole bypassrls`);
    await admin.query(`grant identidade_lista_unidades to identidade_migrador with inherit false, set true`);
    await admin.query('create database central_identidade owner identidade_migrador');
  } finally {
    await admin.end();
  }
  const base = `${container.getHost()}:${container.getPort()}/central_identidade`;
  const bancoUrlMigracao = `postgres://identidade_migrador:migrador-teste@${base}`;
  await migrarIdentidade(bancoUrlMigracao);
  projeto.provide('bancoUrl', `postgres://identidade_app:app-teste@${base}`);
  projeto.provide('bancoUrlMigracao', bancoUrlMigracao);
  projeto.provide('bancoUrlManutencao', `postgres://identidade_manutencao:manutencao-teste@${base}`);
  projeto.provide('registroEndereco', servidorS3.endereco);
  projeto.provide('mensageriaUrl', urlDaMensageria('identidade', 'identidade-dev'));
  projeto.provide('mensageriaUrlAdmin', urlDaMensageria('admin', 'admin-dev'));
  return async () => {
    await Promise.all([container?.stop(), servidorS3?.container.stop(), mensageria?.stop()]);
  };
}
