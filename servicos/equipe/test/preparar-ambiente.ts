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
import { Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';
import { migrarEquipe } from '../src/banco/migrar.js';

declare module 'vitest' {
  export interface ProvidedContext {
    bancoUrl: string;
    bancoUrlMigracao: string;
    bancoUrlManutencao: string;
    mensageriaUrl: string;
    mensageriaUrlAdmin: string;
  }
}

let banco: StartedPostgreSqlContainer | undefined;
let mensageria: StartedRabbitMQContainer | undefined;

/**
 * O RabbitMQContainer espera a linha "Server startup complete" por no máximo 30 s, e numa máquina lenta o broker
 * passa disso. Aqui a espera é por um healthcheck, até o limite de TESTES_LIMITE_RABBITMQ_S (padrão 120 s), e
 * termina assim que a porta AMQP aceita conexão: o broker só abre a porta no fim da partida.
 * O healthcheck testa a porta com o nc, e não com o rabbitmq-diagnostics: a CLI roda como root e, se chega antes do
 * broker, cria o /var/lib/rabbitmq/.erlang.cookie como root; o broker não consegue lê-lo (eacces) e cai. Igual em
 * testes/ponta-a-ponta/test/preparar-infraestrutura.ts (guia: docs/guias/testes.md).
 */
function novoRabbitMq(): RabbitMQContainer {
  const segundos = Number(process.env['TESTES_LIMITE_RABBITMQ_S'] ?? '120');
  if (!Number.isFinite(segundos) || segundos <= 0) {
    throw new Error('TESTES_LIMITE_RABBITMQ_S deve ser um número de segundos maior que zero.');
  }
  return (
    new RabbitMQContainer('rabbitmq:4-management-alpine')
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
    // Manutenção (ADR 0029 e 0032), como no infra/postgres/init: o papel do comando e o dono da lista de unidades.
    await admin.query(
      `create role equipe_manutencao login password 'manutencao-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(`create role equipe_lista_unidades nologin nosuperuser nocreatedb nocreaterole bypassrls`);
    await admin.query(`grant equipe_lista_unidades to equipe_migrador with inherit false, set true`);
    await admin.query('create database central_equipe owner equipe_migrador');
  } finally {
    await admin.end();
  }
  const base = `${banco.getHost()}:${banco.getPort()}/central_equipe`;
  const bancoUrlMigracao = `postgres://equipe_migrador:migrador-teste@${base}`;
  await migrarEquipe(bancoUrlMigracao);
  projeto.provide('bancoUrl', `postgres://equipe_app:app-teste@${base}`);
  projeto.provide('bancoUrlMigracao', bancoUrlMigracao);
  projeto.provide('bancoUrlManutencao', `postgres://equipe_manutencao:manutencao-teste@${base}`);
}

async function prepararMensageria(projeto: TestProject) {
  mensageria = await novoRabbitMq().start();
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
