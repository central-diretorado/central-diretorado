-- =============================================================================================
-- Migração 0005 do serviço de EXECUÇÃO — segurança e histórico das CLIENTES (tela 05, a ficha).
-- Escrita à mão (o drizzle-kit não gera FORCE, gatilhos nem permissões). Mesmo padrão da 0001 e da 0003.
-- Roda com o papel DONO do banco (execucao_migrador).
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md,
--          docs/adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md e docs/seguranca/lgpd.md
-- =============================================================================================

-- 1) RLS FORÇADO: as políticas valem até para o dono das tabelas.
ALTER TABLE "cliente" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "consentimento_de_ofertas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "configuracao_de_clientes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Histórico de alterações (função da migração 0001): cada mudança na ficha e no nome do consentimento.
--    O consentimento não precisa de gatilho: a própria tabela já é o histórico, só de acréscimo.
CREATE TRIGGER cliente_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "cliente"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint
CREATE TRIGGER configuracao_de_clientes_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "configuracao_de_clientes"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 3) Permissões mínimas do papel da aplicação.
-- Ficha: sem DELETE. A cliente que sai é ARQUIVADA; a eliminação a pedido é um procedimento à parte (ADR 0029).
GRANT SELECT, INSERT, UPDATE ON "cliente" TO execucao_app;
--> statement-breakpoint
-- Consentimento: somente acréscimo. É a prova da base legal das ofertas: a aplicação não consegue reescrever nem
-- apagar uma concessão ou revogação registrada.
GRANT SELECT, INSERT ON "consentimento_de_ofertas" TO execucao_app;
--> statement-breakpoint
-- Configuração: criada na primeira gravação e depois alterada; nunca apagada. Mudar o nome não altera os textos
-- já aceitos, que ficam gravados em cada concessão.
GRANT SELECT, INSERT, UPDATE ON "configuracao_de_clientes" TO execucao_app;
