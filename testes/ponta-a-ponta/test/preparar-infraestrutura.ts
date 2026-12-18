/**
 * Infraestrutura dos testes ponta a ponta, montada como em produção:
 * - UM servidor PostgreSQL com UM BANCO POR SERVIÇO e papéis separados (dono x aplicação), migrações
 *   aplicadas pelo código de migração de cada serviço;
 * - RabbitMQ com a topologia de infra/rabbitmq/definicoes.json: a troca de eventos, a fila de cada serviço e os
 *   usuários dos serviços (publicam na troca e leem só a própria fila).
 */
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RabbitMQContainer, type StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import { migrarDesenvolvimento } from '@central/desenvolvimento/banco/migrar';
import { migrarEquipe } from '@central/equipe/banco/migrar';
import { migrarExecucao } from '@central/execucao/banco/migrar';
import { migrarIdentidade } from '@central/identidade/banco/migrar';
import pg from 'pg';
import { Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';
// O mesmo MinIO dos testes da identidade, preparado pelo infra/registro/preparar.sh: a identidade não sobe sem ele.
import { type ServidorS3, subirServidorS3 } from '../../../servicos/identidade/test/servidor-s3.js';

declare module 'vitest' {
  export interface ProvidedContext {
    identidadeBancoUrl: string;
    equipeBancoUrl: string;
    execucaoBancoUrl: string;
    desenvolvimentoBancoUrl: string;
    mensageriaUrlEquipe: string;
    mensageriaUrlExecucao: string;
    mensageriaUrlDesenvolvimento: string;
    mensageriaUrlAdmin: string;
    registroEndereco: string;
    mensageriaUrlIdentidade: string;
    /** Papel de manutenção de cada serviço com dado de titular (ADR 0029 e 0032). */
    equipeBancoUrlManutencao: string;
    execucaoBancoUrlManutencao: string;
    desenvolvimentoBancoUrlManutencao: string;
    /**
     * Superusuário do PostgreSQL, com o banco no fim: só a varredura da eliminação, que precisa ler todas as tabelas
     * de todas as unidades (o RLS forçado esconde as linhas até do dono).
     */
    bancoUrlSuperusuario: string;
  }
}

let banco: StartedPostgreSqlContainer | undefined;
let registro: ServidorS3 | undefined;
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
  [banco, mensageria, registro] = await Promise.all([
    new PostgreSqlContainer('postgres:18-alpine').start(),
    novoRabbitMq().start(),
    subirServidorS3(),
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
    for (const servico of ['identidade', 'equipe', 'execucao', 'desenvolvimento']) {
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
  projeto.provide('equipeBancoUrlManutencao', url('equipe', 'manutencao', 'manutencao-teste'));
  projeto.provide('execucaoBancoUrlManutencao', url('execucao', 'manutencao', 'manutencao-teste'));
  projeto.provide('desenvolvimentoBancoUrlManutencao', url('desenvolvimento', 'manutencao', 'manutencao-teste'));
  projeto.provide('bancoUrlSuperusuario', banco.getConnectionUri());

  projeto.provide('mensageriaUrlEquipe', urlDaMensageria('equipe', 'equipe-dev'));
  projeto.provide('mensageriaUrlExecucao', urlDaMensageria('execucao', 'execucao-dev'));
  projeto.provide('mensageriaUrlDesenvolvimento', urlDaMensageria('desenvolvimento', 'desenvolvimento-dev'));
  projeto.provide('registroEndereco', registro.endereco);
  projeto.provide('mensageriaUrlIdentidade', urlDaMensageria('identidade', 'identidade-dev'));
  projeto.provide('mensageriaUrlAdmin', urlDaMensageria('admin', 'admin-dev'));

  return async () => {
    await Promise.all([banco?.stop(), mensageria?.stop(), registro?.container.stop()]);
  };
}
