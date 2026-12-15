-- =============================================================================================
-- Migração 0007 do serviço de DESENVOLVIMENTO — base da manutenção (ADR 0029 e ADR 0032, atualização de 15/12/2026).
-- Escrita à mão. O comando de manutenção (dist/manutencao/reter.js) roda com desenvolvimento_manutencao, sujeito ao RLS e
-- unidade a unidade. A lista das unidades vem da função manutencao.unidades_com_dados(), que roda com o dono dela,
-- desenvolvimento_lista_unidades: sem login, com BYPASSRLS e só com SELECT na coluna unidade_id das tabelas que a retenção
-- percorre. Os dois papéis vêm da infraestrutura (BYPASSRLS só superusuário concede; docs/dados/papeis-do-banco.md).
-- As permissões de anonimizar entram com as tarefas que as usam (ADR 0032, PRs 4 e 5).
-- =============================================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'desenvolvimento_manutencao' AND NOT rolbypassrls AND NOT rolsuper) THEN
    RAISE EXCEPTION 'O papel desenvolvimento_manutencao nao existe ou ignora RLS. Crie-o antes de migrar (docs/dados/papeis-do-banco.md; local: npm run infra:atualizar-bancos).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'desenvolvimento_lista_unidades' AND rolbypassrls AND NOT rolcanlogin AND NOT rolsuper) THEN
    RAISE EXCEPTION 'O papel desenvolvimento_lista_unidades nao existe, tem login ou nao tem BYPASSRLS. Crie-o antes de migrar (docs/dados/papeis-do-banco.md; local: npm run infra:atualizar-bancos).';
  END IF;
END
$$;
--> statement-breakpoint

-- Schema só da manutenção: o papel da lista pode criar objetos aqui, e em nenhum outro lugar.
CREATE SCHEMA "manutencao";
--> statement-breakpoint
REVOKE ALL ON SCHEMA "manutencao" FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE, CREATE ON SCHEMA "manutencao" TO desenvolvimento_lista_unidades;
--> statement-breakpoint
GRANT USAGE ON SCHEMA "manutencao" TO desenvolvimento_manutencao;
--> statement-breakpoint

-- O que a função lê: só a coluna unidade_id das tabelas que a retenção percorre.
GRANT USAGE ON SCHEMA public TO desenvolvimento_lista_unidades;
--> statement-breakpoint
GRANT SELECT ("unidade_id") ON "registro_de_curso", "plano_individual" TO desenvolvimento_lista_unidades;
--> statement-breakpoint

-- A função nasce com o dono certo: o migrador é membro do papel da lista, com SET e sem INHERIT.
SET ROLE desenvolvimento_lista_unidades;
--> statement-breakpoint
CREATE FUNCTION manutencao.unidades_com_dados() RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT unidade_id FROM public.registro_de_curso
  UNION SELECT unidade_id FROM public.plano_individual
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION manutencao.unidades_com_dados() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION manutencao.unidades_com_dados() TO desenvolvimento_manutencao;
--> statement-breakpoint
RESET ROLE;
--> statement-breakpoint

-- O comando de manutenção confere a segurança do banco ao partir (verificarSegurancaDoBanco), como a API, e lê as
-- tabelas que a retenção percorre sob o RLS: sem unidade definida na transação, não vê nada.
GRANT USAGE ON SCHEMA public TO desenvolvimento_manutencao;
--> statement-breakpoint
GRANT SELECT ON "registro_de_curso", "plano_individual" TO desenvolvimento_manutencao;
