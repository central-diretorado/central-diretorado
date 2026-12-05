-- =============================================================================================
-- Migração 0005 do serviço de EQUIPE — segurança das tabelas da reativação (tela 04).
-- Escrita à mão (o drizzle-kit não gera FORCE, gatilhos nem permissões). Mesmo padrão da 0001 e da 0003.
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md e
--          docs/adr/0025-reativacao-confirmada-pelo-status-oficial.md
-- =============================================================================================

-- 1) RLS FORÇADO: as políticas valem até para o dono das tabelas.
ALTER TABLE "configuracao_reativacao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "acompanhamento_reativacao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "interacao_reativacao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Acompanhamento reativado ou encerrado é HISTÓRICO: nem a aplicação o altera. Para tentar de novo, abre-se
--    outro acompanhamento. O serviço já recusa com 409; esta é a defesa no próprio banco, caso o código erre.
CREATE FUNCTION impedir_alteracao_de_acompanhamento_finalizado() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.situacao <> 'em_andamento' THEN
    RAISE EXCEPTION 'acompanhamento de reativação finalizado não pode ser alterado'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'acompanhamento_reativacao_finalizado_imutavel';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER acompanhamento_reativacao_finalizado_imutavel
BEFORE UPDATE ON "acompanhamento_reativacao"
FOR EACH ROW EXECUTE FUNCTION impedir_alteracao_de_acompanhamento_finalizado();
--> statement-breakpoint

-- 3) Histórico de alterações (mesma função da migração 0001): quem mudou a regra da base e cada passo do
--    acompanhamento. Os contatos não precisam de gatilho: a própria tabela já é o histórico, só de acréscimo.
CREATE TRIGGER configuracao_reativacao_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "configuracao_reativacao"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint
CREATE TRIGGER acompanhamento_reativacao_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "acompanhamento_reativacao"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 4) Permissões mínimas do papel da aplicação.
-- Configuração: criada na primeira gravação e depois alterada; nunca apagada (a regra da base fica rastreável).
GRANT SELECT, INSERT, UPDATE ON "configuracao_reativacao" TO equipe_app;
--> statement-breakpoint
-- Acompanhamento: sem DELETE. Quem não volta tem o acompanhamento ENCERRADO, com motivo, e o histórico fica.
GRANT SELECT, INSERT, UPDATE ON "acompanhamento_reativacao" TO equipe_app;
--> statement-breakpoint
-- Contatos: somente acréscimo. A aplicação não consegue reescrever nem apagar o que foi registrado.
GRANT SELECT, INSERT ON "interacao_reativacao" TO equipe_app;
