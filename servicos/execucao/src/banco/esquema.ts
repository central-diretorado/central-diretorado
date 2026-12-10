/**
 * Todas as tabelas do banco do serviço de EXECUÇÃO (o drizzle-kit lê este arquivo para gerar migrações).
 * Ao criar um módulo com tabelas (agenda, passo a passo, clientes), exporte-as aqui.
 */
export * from '../agenda/agenda.schema.js';
export * from '../auditoria/auditoria.schema.js';
export * from '../clientes/clientes.schema.js';
export * from '../tarefas/tarefas.schema.js';
