-- =============================================================================================
-- Migração 0005 do serviço de DESENVOLVIMENTO — segurança e histórico das TRILHAS INDIVIDUAIS (tela 10).
-- Escrita à mão (o drizzle-kit não gera gatilhos nem permissões), no mesmo padrão da 0001 e da 0003. Roda com o
-- papel DONO do banco (desenvolvimento_migrador); o serviço roda com desenvolvimento_app.
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md, docs/dados/papeis-do-banco.md,
-- docs/adr/0028-trilhas-com-plano-copiado-da-padrao.md e docs/servicos/desenvolvimento.md
-- =============================================================================================

-- 1) RLS FORÇADO: as políticas valem até para o dono das tabelas.
ALTER TABLE "trilha" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plano_individual" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Histórico de alterações pelo gatilho da 0001 (registrar_auditoria), na MESMA transação da alteração. Como as
-- etapas ficam na própria linha, o histórico guarda a lista de etapas antes e depois de cada mudança.
CREATE TRIGGER trilha_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "trilha"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

CREATE TRIGGER plano_individual_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "plano_individual"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 3) Permissões mínimas do papel da aplicação (sem DDL).
-- Trilhas: sem DELETE. Trilha que sai da lista é ARQUIVADA; os planos continuam apontando para ela.
GRANT SELECT, INSERT, UPDATE ON "trilha" TO desenvolvimento_app;
--> statement-breakpoint
-- Planos: sem DELETE. Plano encerrado é ARQUIVADO, com o que a consultora registrou.
GRANT SELECT, INSERT, UPDATE ON "plano_individual" TO desenvolvimento_app;
