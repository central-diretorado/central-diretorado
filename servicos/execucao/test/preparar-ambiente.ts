/**
 * Preparação GLOBAL dos testes de integração do serviço de execução: PostgreSQL 18 com os papéis de
 * produção (execucao_migrador dono, execucao_app aplicação) e as migrações aplicadas.
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrarExecucao } from '../src/banco/migrar.js';

declare module 'vitest' {
  export interface ProvidedContext {
    bancoUrl: string;
    bancoUrlMigracao: string;
    bancoUrlManutencao: string;
  }
}

let banco: StartedPostgreSqlContainer | undefined;

export default async function preparar(projeto: TestProject) {
  banco = await new PostgreSqlContainer('postgres:18-alpine').start();
  const admin = new pg.Client({ connectionString: banco.getConnectionUri() });
  await admin.connect();
  try {
    await admin.query(
      `create role execucao_migrador login password 'migrador-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(
      `create role execucao_app login password 'app-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    // Manutenção (ADR 0029 e 0032), como no infra/postgres/init: o papel do comando e o dono da lista de unidades.
    await admin.query(
      `create role execucao_manutencao login password 'manutencao-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(`create role execucao_lista_unidades nologin nosuperuser nocreatedb nocreaterole bypassrls`);
    await admin.query(`grant execucao_lista_unidades to execucao_migrador with inherit false, set true`);
    await admin.query('create database central_execucao owner execucao_migrador');
  } finally {
    await admin.end();
  }
  const base = `${banco.getHost()}:${banco.getPort()}/central_execucao`;
  const bancoUrlMigracao = `postgres://execucao_migrador:migrador-teste@${base}`;
  await migrarExecucao(bancoUrlMigracao);
  projeto.provide('bancoUrl', `postgres://execucao_app:app-teste@${base}`);
  projeto.provide('bancoUrlMigracao', bancoUrlMigracao);
  projeto.provide('bancoUrlManutencao', `postgres://execucao_manutencao:manutencao-teste@${base}`);
  return async () => {
    await banco?.stop();
  };
}
