-- =============================================================================================
-- Migração 0007 do serviço de EXECUÇÃO — segurança e histórico das VENDAS (tela 05, segunda parte).
-- Escrita à mão (o drizzle-kit não gera FORCE, gatilhos nem permissões). Mesmo padrão da 0003 e da 0005.
-- Roda com o papel DONO do banco (execucao_migrador).
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md e docs/adr/0031-vendas-com-catalogo-e-recebimentos.md
-- =============================================================================================

-- 1) RLS FORÇADO: as políticas valem até para o dono das tabelas.
ALTER TABLE "produto" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "venda" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "item_da_venda" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "movimento_da_venda" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Histórico de alterações (função da migração 0001): produto, venda (o cancelamento) e movimento (a remoção de
--    um recebimento). O item não precisa: só recebe INSERT, e a própria linha é o registro.
CREATE TRIGGER produto_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "produto"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint
CREATE TRIGGER venda_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "venda"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint
CREATE TRIGGER movimento_da_venda_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "movimento_da_venda"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 3) Permissões mínimas do papel da aplicação. Nenhuma tabela de vendas tem DELETE.
-- Produto: o catálogo muda (nome, preço, custo) e o produto sai arquivado, nunca apagado.
GRANT SELECT, INSERT, UPDATE ON "produto" TO execucao_app;
--> statement-breakpoint
-- Venda: não é editada. O UPDATE vale só para as colunas do cancelamento (e de quem mexeu por último): a aplicação
-- não consegue trocar a cliente, o dia nem a venda substituída de uma venda registrada. O UPDATE em alguma coluna
-- também é o que permite o SELECT ... FOR UPDATE que serializa recebimentos e cancelamentos da mesma venda.
GRANT SELECT, INSERT ON "venda" TO execucao_app;
--> statement-breakpoint
GRANT UPDATE (cancelada_em, motivo_do_cancelamento, cancelada_por, cancelada_por_nome, atualizado_em, atualizado_por)
ON "venda" TO execucao_app;
--> statement-breakpoint
-- Item: somente acréscimo. Corrigir uma venda é cancelar e registrar de novo.
GRANT SELECT, INSERT ON "item_da_venda" TO execucao_app;
--> statement-breakpoint
-- Movimento: somente acréscimo, menos a remoção de um recebimento lançado por engano. Data, valor e tipo de um
-- movimento registrado não mudam.
GRANT SELECT, INSERT ON "movimento_da_venda" TO execucao_app;
--> statement-breakpoint
GRANT UPDATE (removido_em, removido_por, removido_por_nome) ON "movimento_da_venda" TO execucao_app;
