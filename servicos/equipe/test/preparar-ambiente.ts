/**
 * Preparação GLOBAL dos testes de integração do serviço de equipe:
 * - PostgreSQL 18 com os papéis de produção (equipe_migrador dono, equipe_app aplicação) e migrações aplicadas;
 * - RabbitMQ 4 com a troca "central.eventos" e o usuário "equipe" com permissão SÓ de publicar nela
 *   (mesmo modelo de infra/rabbitmq/definicoes.json).
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RabbitMQContainer, type StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import amqp from 'amqplib';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrarEquipe } from '../src/banco/migrar.js';

declare module 'vitest' {
  export interface ProvidedContext {
    bancoUrl: string;
    bancoUrlMigracao: string;
    mensageriaUrl: string;
    mensageriaUrlAdmin: string;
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
      `create role equipe_migrador login password 'migrador-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(
      `create role equipe_app login password 'app-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query('create database central_equipe owner equipe_migrador');
  } finally {
    await admin.end();
  }
  const base = `${banco.getHost()}:${banco.getPort()}/central_equipe`;
  const bancoUrlMigracao = `postgres://equipe_migrador:migrador-teste@${base}`;
  await migrarEquipe(bancoUrlMigracao);
  projeto.provide('bancoUrl', `postgres://equipe_app:app-teste@${base}`);
  projeto.provide('bancoUrlMigracao', bancoUrlMigracao);
}

async function prepararMensageria(projeto: TestProject) {
  mensageria = await new RabbitMQContainer('rabbitmq:4-management-alpine').start();
  const executar = async (comando: string[]) => {
    const resultado = await mensageria!.exec(comando);
    if (resultado.exitCode !== 0) throw new Error(`${comando.join(' ')}: ${resultado.output}`);
  };
  await executar(['rabbitmqctl', 'add_user', 'equipe', 'equipe-teste']);
  // configure: nada | write: só a troca de eventos | read: nada
  await executar(['rabbitmqctl', 'set_permissions', '-p', '/', 'equipe', '^$', '^central\\.eventos$', '^$']);

  const urlAdmin = mensageria.getAmqpUrl();
  const conexao = await amqp.connect(urlAdmin);
  const canal = await conexao.createChannel();
  await canal.assertExchange('central.eventos', 'topic', { durable: true });
  await conexao.close();

  const url = new URL(urlAdmin);
  url.username = 'equipe';
  url.password = 'equipe-teste';
  projeto.provide('mensageriaUrl', url.toString());
  projeto.provide('mensageriaUrlAdmin', urlAdmin);
}

export default async function preparar(projeto: TestProject) {
  await Promise.all([prepararBanco(projeto), prepararMensageria(projeto)]);
  return async () => {
    await Promise.all([banco?.stop(), mensageria?.stop()]);
  };
}
