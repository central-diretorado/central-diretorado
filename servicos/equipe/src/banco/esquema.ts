/**
 * Todas as tabelas do banco do serviço de EQUIPE (o drizzle-kit lê este arquivo para gerar migrações).
 * Ao criar um módulo com tabelas (ex.: reativação), exporte-as aqui.
 * As tabelas da caixa de saída de eventos ficam no schema "nest_outbox" (criadas pela migração 0001).
 */
export * from '../auditoria/auditoria.schema.js';
export * from '../consultoras/consultoras.schema.js';
export * from '../potenciais/potenciais.schema.js';
export * from '../reativacao/reativacao.schema.js';
// Pendência de anonimização dos pedidos de titulares: a mesma tabela nos serviços com dado de titular (ADR 0032).
export { anonimizacaoPendente } from '@central/nucleo/banco';
