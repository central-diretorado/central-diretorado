/**
 * Tabela `registro_auditoria`: histórico de alterações das tabelas de negócio.
 *
 * Quem escreve aqui é um GATILHO do PostgreSQL (função `registrar_auditoria`, migração 0001),
 * não o código da aplicação. Assim nenhuma alteração escapa do histórico por esquecimento.
 * O papel da aplicação só pode INSERIR e LER (sem UPDATE/DELETE): o histórico é "somente acréscimo".
 * Detalhes e retenção (LGPD): docs/servicos/desenvolvimento.md#histórico-de-alterações.
 */
import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

export const registroAuditoria = pgTable(
  'registro_auditoria',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    tabela: text('tabela').notNull(),
    registroId: uuid('registro_id').notNull(),
    operacao: text('operacao').notNull(),
    /** Usuário que fez a alteração (variável app.usuario_id da transação). Sem FK: o histórico sobrevive ao usuário. */
    usuarioId: uuid('usuario_id'),
    /** Nome de quem alterou NO MOMENTO da alteração (app.usuario_nome). O serviço não tem a tabela de usuários. */
    usuarioNome: text('usuario_nome'),
    /** Papel de quem alterou NO MOMENTO da alteração (app.usuario_papel). A exportação à titular mostra o papel, não o nome. */
    usuarioPapel: text('usuario_papel'),
    dadosAnteriores: jsonb('dados_anteriores'),
    dadosNovos: jsonb('dados_novos'),
    ocorridoEm: timestamp('ocorrido_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('registro_auditoria_busca_idx').on(t.unidadeId, t.tabela, t.registroId, t.ocorridoEm),
    check('registro_auditoria_operacao', sql`${t.operacao} in ('INSERT', 'UPDATE', 'DELETE')`),
    politicaDeIsolamentoPorUnidade('registro_auditoria'),
  ],
).enableRLS();
