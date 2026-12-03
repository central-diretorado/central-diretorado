-- =============================================================================================
-- Migração 0003 do serviço de EXECUÇÃO — segurança e histórico da AGENDA (tabela compromisso).
-- Escrita à mão (o drizzle-kit não gera gatilhos nem permissões). Mesmo padrão da migração 0001, que criou
-- a função registrar_auditoria. Roda com o papel DONO do banco (execucao_migrador).
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md, docs/dados/papeis-do-banco.md e
-- docs/servicos/execucao.md (agenda)
-- =============================================================================================

-- 1) RLS FORÇADO: a política vale até para o dono da tabela.
ALTER TABLE "compromisso" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Histórico de alterações por gatilho, na MESMA transação da alteração (função da migração 0001).
CREATE TRIGGER compromisso_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "compromisso"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 3) Permissões mínimas do papel da aplicação: sem DELETE. Quem desiste CANCELA o compromisso, e ele
--    continua no histórico.
GRANT SELECT, INSERT, UPDATE ON "compromisso" TO execucao_app;
