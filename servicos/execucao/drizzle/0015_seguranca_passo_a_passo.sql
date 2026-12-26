-- =============================================================================================
-- Migração 0015 do serviço de EXECUÇÃO — segurança e histórico do PASSO A PASSO (tela 06).
-- Escrita à mão (o drizzle-kit não gera FORCE, gatilhos nem permissões). Mesmo padrão da 0003, da 0005 e da 0007.
-- Roda com o papel DONO do banco (execucao_migrador).
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md e
-- docs/adr/0035-passo-a-passo-com-etapas-que-viram-tarefas.md
-- =============================================================================================

-- 1) RLS FORÇADO: as políticas valem até para o dono das tabelas.
ALTER TABLE "roteiro" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "aplicacao_de_roteiro" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Histórico de alterações (função da migração 0001): o roteiro (nome, descrição, etapas, arquivamento) e a
--    aplicação (conclusão, reabertura e cancelamento). As etapas aplicadas são tarefas, que já têm o gatilho.
CREATE TRIGGER roteiro_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "roteiro"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint
CREATE TRIGGER aplicacao_de_roteiro_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "aplicacao_de_roteiro"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 3) Permissões mínimas do papel da aplicação. Nenhuma tabela do passo a passo tem DELETE.
-- Roteiro: muda (nome, descrição, etapas) e sai arquivado, nunca apagado.
GRANT SELECT, INSERT, UPDATE ON "roteiro" TO execucao_app;
--> statement-breakpoint
-- Aplicação: o roteiro, a pessoa e o início não mudam depois de aplicados. O UPDATE vale só para o andamento
-- (conclusão, reabertura e cancelamento) e para quem mexeu por último; ele também é o que permite o
-- SELECT ... FOR UPDATE que serializa o cancelamento e a conclusão das etapas da mesma aplicação.
GRANT SELECT, INSERT ON "aplicacao_de_roteiro" TO execucao_app;
--> statement-breakpoint
GRANT UPDATE (estado, concluida_em, cancelada_em, motivo_do_cancelamento, cancelada_por, atualizado_em, atualizado_por)
ON "aplicacao_de_roteiro" TO execucao_app;
--> statement-breakpoint

-- 4) Tarefa: o UPDATE deixa de valer para a tabela inteira (migração 0001) e passa a valer por coluna. Ficam de fora
--    a unidade, o ID, a autoria da criação e as colunas do passo a passo: uma etapa não troca de aplicação nem de
--    posição depois de criada.
REVOKE UPDATE ON "tarefa" FROM execucao_app;
--> statement-breakpoint
GRANT UPDATE (
  titulo, descricao, prioridade, estado, prazo, responsavel_id, responsavel_consultora_id, acompanhante_id,
  vinculo_tipo, vinculo_id, resultado, concluida_em, atualizado_em, atualizado_por
) ON "tarefa" TO execucao_app;
