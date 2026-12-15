/**
 * Todas as tabelas do banco do serviço de EXECUÇÃO (o drizzle-kit lê este arquivo para gerar migrações).
 * Ao criar um módulo com tabelas (agenda, passo a passo, clientes, vendas), exporte-as aqui.
 */
export * from '../agenda/agenda.schema.js';
export * from '../auditoria/auditoria.schema.js';
export * from '../clientes/clientes.schema.js';
export * from '../tarefas/tarefas.schema.js';
export * from '../vendas/vendas.schema.js';
// Pendência de anonimização dos pedidos de titulares: a mesma tabela nos serviços com dado de titular (ADR 0032).
export { anonimizacaoPendente } from '@central/nucleo/banco';
