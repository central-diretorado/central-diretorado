-- =============================================================================================
-- Migração 0003 do serviço de EQUIPE — segurança das tabelas do funil de potenciais.
-- Escrita à mão (o drizzle-kit não gera FORCE, gatilhos nem permissões). Mesmo padrão da 0001.
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md e docs/servicos/equipe.md#potenciais
-- =============================================================================================

-- 1) RLS FORÇADO: as políticas valem até para o dono das tabelas.
ALTER TABLE "potencial" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "interacao_potencial" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Histórico de alterações do cadastro do potencial (mesma função da migração 0001).
--    Os contatos não precisam de gatilho: a própria tabela já é o histórico, e só aceita acréscimo.
CREATE TRIGGER potencial_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "potencial"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 3) Permissões mínimas do papel da aplicação.
-- Potencial: sem DELETE. Quem desiste é ARQUIVADO (etapa), e o histórico continua consultável.
GRANT SELECT, INSERT, UPDATE ON "potencial" TO equipe_app;
--> statement-breakpoint
-- Contatos: somente acréscimo. A aplicação não consegue reescrever nem apagar o que foi registrado.
GRANT SELECT, INSERT ON "interacao_potencial" TO equipe_app;
