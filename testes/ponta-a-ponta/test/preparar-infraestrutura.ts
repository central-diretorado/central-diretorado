/**
 * Infraestrutura dos testes ponta a ponta, montada como em produção:
 * - UM servidor PostgreSQL com UM BANCO POR SERVIÇO e papéis separados (dono x aplicação), migrações
 *   aplicadas pelo código de migração de cada serviço;
 * - RabbitMQ com a troca de eventos e o usuário do serviço de equipe (só publica).
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RabbitMQContainer, type StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import { migrarDesenvolvimento } from '@central/desenvolvimento/banco/migrar';
import { migrarEquipe } from '@central/equipe/banco/migrar';
import { migrarExecucao } from '@central/execucao/banco/migrar';
import { migrarIdentidade } from '@central/identidade/banco/migrar';
import amqp from 'amqplib';
import pg from 'pg';
import { Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    identidadeBancoUrl: string;
    equipeBancoUrl: string;
    execucaoBancoUrl: string;
    desenvolvimentoBancoUrl: string;
    mensageriaUrlEquipe: string;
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
 * servicos/equipe/test/preparar-ambiente.ts (guia: docs/guias/testes.md).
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

export default async function preparar(projeto: TestProject) {
  [banco, mensageria] = await Promise.all([
    new PostgreSqlContainer('postgres:18-alpine').start(),
    novoRabbitMq().start(),
  ]);

  const admin = new pg.Client({ connectionString: banco.getConnectionUri() });
  await admin.connect();
  try {
    for (const servico of ['identidade', 'equipe', 'execucao', 'desenvolvimento']) {
      await admin.query(
        `create role ${servico}_migrador login password 'migrador-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
      );
      await admin.query(
        `create role ${servico}_app login password 'app-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
      );
      await admin.query(`create database central_${servico} owner ${servico}_migrador`);
    }
    // Manutenção (ADR 0029 e 0032), como no infra/postgres/init: o papel do comando e o dono da lista de unidades.
    for (const servico of ['equipe', 'execucao', 'desenvolvimento']) {
      await admin.query(
        `create role ${servico}_manutencao login password 'manutencao-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
      );
      await admin.query(`create role ${servico}_lista_unidades nologin nosuperuser nocreatedb nocreaterole bypassrls`);
      await admin.query(`grant ${servico}_lista_unidades to ${servico}_migrador with inherit false, set true`);
    }
  } finally {
    await admin.end();
  }
  const url = (servico: string, papel: string, senha: string) =>
    `postgres://${servico}_${papel}:${senha}@${banco!.getHost()}:${banco!.getPort()}/central_${servico}`;
  await migrarIdentidade(url('identidade', 'migrador', 'migrador-teste'));
  await migrarEquipe(url('equipe', 'migrador', 'migrador-teste'));
  await migrarExecucao(url('execucao', 'migrador', 'migrador-teste'));
  await migrarDesenvolvimento(url('desenvolvimento', 'migrador', 'migrador-teste'));
  projeto.provide('identidadeBancoUrl', url('identidade', 'app', 'app-teste'));
  projeto.provide('equipeBancoUrl', url('equipe', 'app', 'app-teste'));
  projeto.provide('execucaoBancoUrl', url('execucao', 'app', 'app-teste'));
  projeto.provide('desenvolvimentoBancoUrl', url('desenvolvimento', 'app', 'app-teste'));

  const executar = async (comando: string[]) => {
    const resultado = await mensageria!.exec(comando);
    if (resultado.exitCode !== 0) throw new Error(`${comando.join(' ')}: ${resultado.output}`);
  };
  await executar(['rabbitmqctl', 'add_user', 'equipe', 'equipe-teste']);
  await executar(['rabbitmqctl', 'set_permissions', '-p', '/', 'equipe', '^$', '^central\\.eventos$', '^$']);
  const urlAdmin = mensageria.getAmqpUrl();
  const conexao = await amqp.connect(urlAdmin);
  await (await conexao.createChannel()).assertExchange('central.eventos', 'topic', { durable: true });
  await conexao.close();
  const urlEquipe = new URL(urlAdmin);
  urlEquipe.username = 'equipe';
  urlEquipe.password = 'equipe-teste';
  projeto.provide('mensageriaUrlEquipe', urlEquipe.toString());
  projeto.provide('mensageriaUrlAdmin', urlAdmin);

  return async () => {
    await Promise.all([banco?.stop(), mensageria?.stop()]);
  };
}
