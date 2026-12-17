/**
 * Todas as tabelas do banco do serviço de IDENTIDADE (o drizzle-kit lê este arquivo para gerar migrações).
 * Nenhum outro serviço acessa este banco: quem precisa de dados de identidade recebe pelo token de
 * contexto ou por eventos.
 */
export * from '../acesso/acesso.schema.js';
export * from '../titulares/titulares.schema.js';
