/**
 * Preparação GLOBAL dos testes de integração do serviço de desenvolvimento: PostgreSQL 18 com os papéis de
 * produção (desenvolvimento_migrador dono, desenvolvimento_app aplicação) e as migrações aplicadas.
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrarDesenvolvimento } from '../src/banco/migrar.js';

declare module 'vitest' {
  export interface ProvidedContext {
    bancoUrl: string;
    bancoUrlMigracao: string;
  }
}

let banco: StartedPostgreSqlContainer | undefined;

export default async function preparar(projeto: TestProject) {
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
    await admin.query('create database central_desenvolvimento owner desenvolvimento_migrador');
  } finally {
    await admin.end();
  }
  const base = `${banco.getHost()}:${banco.getPort()}/central_desenvolvimento`;
  const bancoUrlMigracao = `postgres://desenvolvimento_migrador:migrador-teste@${base}`;
  await migrarDesenvolvimento(bancoUrlMigracao);
  projeto.provide('bancoUrl', `postgres://desenvolvimento_app:app-teste@${base}`);
  projeto.provide('bancoUrlMigracao', bancoUrlMigracao);
  return async () => {
    await banco?.stop();
  };
}
