ALTER TABLE "registro_auditoria" ADD COLUMN "usuario_papel" text;
--> statement-breakpoint

-- Escrito à mão (o drizzle-kit não gera funções). O histórico passa a guardar também o PAPEL de quem alterou
-- (app.usuario_papel, preenchido por naUnidade a partir do token de contexto). A exportação dos dados de uma
-- titular mostra o papel, não o nome de outra pessoa (ADR 0032). Os gatilhos existentes continuam apontando para
-- esta função; o histórico antigo fica com o papel vazio.
CREATE OR REPLACE FUNCTION registrar_auditoria() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_usuario uuid := nullif(current_setting('app.usuario_id', true), '')::uuid;
  v_nome text := nullif(current_setting('app.usuario_nome', true), '');
  v_papel text := nullif(current_setting('app.usuario_papel', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.registro_auditoria (unidade_id, tabela, registro_id, operacao, usuario_id, usuario_nome, usuario_papel, dados_novos)
    VALUES (NEW.unidade_id, TG_TABLE_NAME, NEW.id, TG_OP, v_usuario, v_nome, v_papel, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF to_jsonb(NEW) IS NOT DISTINCT FROM to_jsonb(OLD) THEN
      RETURN NEW;
    END IF;
    INSERT INTO public.registro_auditoria (unidade_id, tabela, registro_id, operacao, usuario_id, usuario_nome, usuario_papel, dados_anteriores, dados_novos)
    VALUES (NEW.unidade_id, TG_TABLE_NAME, NEW.id, TG_OP, v_usuario, v_nome, v_papel, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSE
    INSERT INTO public.registro_auditoria (unidade_id, tabela, registro_id, operacao, usuario_id, usuario_nome, usuario_papel, dados_anteriores)
    VALUES (OLD.unidade_id, TG_TABLE_NAME, OLD.id, TG_OP, v_usuario, v_nome, v_papel, to_jsonb(OLD));
    RETURN OLD;
  END IF;
END;
$$;
