/**
 * Preparação GLOBAL dos testes de integração da identidade: PostgreSQL 18 descartável, papéis como
 * em produção (identidade_migrador dono, identidade_app aplicação; nenhum superusuário) e migrações
 * aplicadas pelo mesmo código de produção.
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrarIdentidade } from '../src/banco/migrar.js';

declare module 'vitest' {
  export interface ProvidedContext {
    bancoUrl: string;
    bancoUrlMigracao: string;
  }
}

let container: StartedPostgreSqlContainer | undefined;

export default async function preparar(projeto: TestProject) {
  container = await new PostgreSqlContainer('postgres:18-alpine').start();
  const admin = new pg.Client({ connectionString: container.getConnectionUri() });
  await admin.connect();
  try {
    await admin.query(
      `create role identidade_migrador login password 'migrador-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query(
      `create role identidade_app login password 'app-teste' nosuperuser nocreatedb nocreaterole nobypassrls`,
    );
    await admin.query('create database central_identidade owner identidade_migrador');
  } finally {
    await admin.end();
  }
  const base = `${container.getHost()}:${container.getPort()}/central_identidade`;
  const bancoUrlMigracao = `postgres://identidade_migrador:migrador-teste@${base}`;
  await migrarIdentidade(bancoUrlMigracao);
  projeto.provide('bancoUrl', `postgres://identidade_app:app-teste@${base}`);
  projeto.provide('bancoUrlMigracao', bancoUrlMigracao);
  return async () => {
    await container?.stop();
  };
}
