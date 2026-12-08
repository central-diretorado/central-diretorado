-- =============================================================================================
-- Migração 0001 do serviço de DESENVOLVIMENTO — segurança e histórico de alterações.
-- Escrita à mão (o drizzle-kit não gera funções, gatilhos nem permissões). Mesmo padrão da migração 0001
-- da equipe e da execução. Roda com o papel DONO do banco (desenvolvimento_migrador); o serviço roda com
-- desenvolvimento_app.
-- Por quê: docs/adr/0006-isolamento-por-unidade-com-rls.md, docs/dados/papeis-do-banco.md,
-- docs/adr/0026-universidade-mk-no-servico-de-desenvolvimento.md e docs/servicos/desenvolvimento.md
-- =============================================================================================

-- 1) O papel da aplicação é criado pela infraestrutura (com senha própria), não pela migração.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'desenvolvimento_app') THEN
    RAISE EXCEPTION 'O papel desenvolvimento_app nao existe. Crie-o antes de migrar (docs/dados/papeis-do-banco.md).';
  END IF;
END
$$;
--> statement-breakpoint

-- 2) RLS FORÇADO: as políticas valem até para o dono das tabelas.
ALTER TABLE "curso" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "registro_de_curso" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "registro_auditoria" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 3) Histórico de alterações por gatilho, na MESMA transação da alteração. Quem alterou vem das
--    variáveis da transação (app.usuario_id e app.usuario_nome), preenchidas a partir do token de contexto.
--    search_path fixo: impede que um objeto homônimo em outro schema seja usado no lugar.
CREATE FUNCTION registrar_auditoria() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_usuario uuid := nullif(current_setting('app.usuario_id', true), '')::uuid;
  v_nome text := nullif(current_setting('app.usuario_nome', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.registro_auditoria (unidade_id, tabela, registro_id, operacao, usuario_id, usuario_nome, dados_novos)
    VALUES (NEW.unidade_id, TG_TABLE_NAME, NEW.id, TG_OP, v_usuario, v_nome, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF to_jsonb(NEW) IS NOT DISTINCT FROM to_jsonb(OLD) THEN
      RETURN NEW;
    END IF;
    INSERT INTO public.registro_auditoria (unidade_id, tabela, registro_id, operacao, usuario_id, usuario_nome, dados_anteriores, dados_novos)
    VALUES (NEW.unidade_id, TG_TABLE_NAME, NEW.id, TG_OP, v_usuario, v_nome, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSE
    INSERT INTO public.registro_auditoria (unidade_id, tabela, registro_id, operacao, usuario_id, usuario_nome, dados_anteriores)
    VALUES (OLD.unidade_id, TG_TABLE_NAME, OLD.id, TG_OP, v_usuario, v_nome, to_jsonb(OLD));
    RETURN OLD;
  END IF;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER curso_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "curso"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

CREATE TRIGGER registro_de_curso_auditoria
AFTER INSERT OR UPDATE OR DELETE ON "registro_de_curso"
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();
--> statement-breakpoint

-- 4) Permissões mínimas do papel da aplicação (sem DDL).
REVOKE ALL ON SCHEMA public FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO desenvolvimento_app;
--> statement-breakpoint
-- Cursos: sem DELETE. Curso que sai do catálogo é ARQUIVADO, e os registros das consultoras continuam.
GRANT SELECT, INSERT, UPDATE ON "curso" TO desenvolvimento_app;
--> statement-breakpoint
-- Registros: sem DELETE. Para desfazer uma marcação, o status volta a "sem registro"; o histórico guarda o anterior.
GRANT SELECT, INSERT, UPDATE ON "registro_de_curso" TO desenvolvimento_app;
--> statement-breakpoint
-- Histórico: somente acréscimo. A aplicação não consegue alterar nem apagar o passado.
GRANT SELECT, INSERT ON "registro_auditoria" TO desenvolvimento_app;
