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

export default async function preparar(projeto: TestProject) {
  [banco, mensageria] = await Promise.all([
    new PostgreSqlContainer('postgres:18-alpine').start(),
    new RabbitMQContainer('rabbitmq:4-management-alpine').start(),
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
