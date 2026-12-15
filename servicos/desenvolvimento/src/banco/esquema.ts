/**
 * Todas as tabelas do banco do serviço de DESENVOLVIMENTO (o drizzle-kit lê este arquivo para gerar migrações).
 * Ao criar um módulo com tabelas (ex.: trilhas), exporte-as aqui.
 */
export * from '../auditoria/auditoria.schema.js';
export * from '../cursos/cursos.schema.js';
export * from '../metas/metas.schema.js';
export * from '../trilhas/trilhas.schema.js';
// Pendência de anonimização dos pedidos de titulares: a mesma tabela nos serviços com dado de titular (ADR 0032).
export { anonimizacaoPendente } from '@central/nucleo/banco';
