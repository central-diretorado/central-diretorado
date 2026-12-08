-- =============================================================================================
-- Migração 0003 do serviço de DESENVOLVIMENTO — segurança e histórico das METAS (tela 11).
-- Escrita à mão (o drizzle-kit não gera gatilhos nem permissões), no mesmo padrão da 0001. Roda com o
-- papel DONO do banco (desenvolvimento_migrador); o serviço roda com desenvolvimento_app.
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md, docs/dados/papeis-do-banco.md,
-- docs/adr/0027-metas-com-fechamento-mensal.md e docs/servicos/desenvolvimento.md
-- =============================================================================================

-- 1) RLS FORÇADO: as políticas valem até para o dono das tabelas.
ALTER TABLE "mes_de_metas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "marco" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Histórico de alterações pelo gatilho da 0001 (registrar_auditoria), na MESMA transação da alteração.
CREATE TRIGGER mes_de_metas_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "mes_de_metas"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

CREATE TRIGGER marco_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "marco"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 3) Permissões mínimas do papel da aplicação (sem DDL).
-- Mês: sem DELETE. Para desfazer o fechamento, o mês é REABERTO; o histórico guarda os números anteriores.
GRANT SELECT, INSERT, UPDATE ON "mes_de_metas" TO desenvolvimento_app;
--> statement-breakpoint
-- Marcos: sem DELETE. Marco que sai da lista é ARQUIVADO.
GRANT SELECT, INSERT, UPDATE ON "marco" TO desenvolvimento_app;
