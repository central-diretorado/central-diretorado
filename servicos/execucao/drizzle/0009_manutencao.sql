-- =============================================================================================
-- Migração 0009 do serviço de EXECUÇÃO — base da manutenção (ADR 0029 e ADR 0032, atualização de 15/12/2026).
-- Escrita à mão. O comando de manutenção (dist/manutencao/reter.js) roda com execucao_manutencao, sujeito ao RLS e
-- unidade a unidade. A lista das unidades vem da função manutencao.unidades_com_dados(), que roda com o dono dela,
-- execucao_lista_unidades: sem login, com BYPASSRLS e só com SELECT na coluna unidade_id das tabelas que a retenção
-- percorre. Os dois papéis vêm da infraestrutura (BYPASSRLS só superusuário concede; docs/dados/papeis-do-banco.md).
-- As permissões de anonimizar entram com as tarefas que as usam (ADR 0032, PRs 4 e 5).
-- =============================================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'execucao_manutencao' AND NOT rolbypassrls AND NOT rolsuper) THEN
    RAISE EXCEPTION 'O papel execucao_manutencao nao existe ou ignora RLS. Crie-o antes de migrar (docs/dados/papeis-do-banco.md; local: npm run infra:atualizar-bancos).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'execucao_lista_unidades' AND rolbypassrls AND NOT rolcanlogin AND NOT rolsuper) THEN
    RAISE EXCEPTION 'O papel execucao_lista_unidades nao existe, tem login ou nao tem BYPASSRLS. Crie-o antes de migrar (docs/dados/papeis-do-banco.md; local: npm run infra:atualizar-bancos).';
  END IF;
END
$$;
--> statement-breakpoint

-- Schema só da manutenção: o papel da lista pode criar objetos aqui, e em nenhum outro lugar.
CREATE SCHEMA "manutencao";
--> statement-breakpoint
REVOKE ALL ON SCHEMA "manutencao" FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE, CREATE ON SCHEMA "manutencao" TO execucao_lista_unidades;
--> statement-breakpoint
GRANT USAGE ON SCHEMA "manutencao" TO execucao_manutencao;
--> statement-breakpoint

-- O que a função lê: só a coluna unidade_id das tabelas que a retenção percorre.
GRANT USAGE ON SCHEMA public TO execucao_lista_unidades;
--> statement-breakpoint
GRANT SELECT ("unidade_id") ON "tarefa", "compromisso", "cliente" TO execucao_lista_unidades;
--> statement-breakpoint

-- A função nasce com o dono certo: o migrador é membro do papel da lista, com SET e sem INHERIT.
SET ROLE execucao_lista_unidades;
--> statement-breakpoint
CREATE FUNCTION manutencao.unidades_com_dados() RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT unidade_id FROM public.tarefa
  UNION SELECT unidade_id FROM public.compromisso
  UNION SELECT unidade_id FROM public.cliente
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION manutencao.unidades_com_dados() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION manutencao.unidades_com_dados() TO execucao_manutencao;
--> statement-breakpoint
RESET ROLE;
--> statement-breakpoint

-- O comando de manutenção confere a segurança do banco ao partir (verificarSegurancaDoBanco), como a API, e lê as
-- tabelas que a retenção percorre sob o RLS: sem unidade definida na transação, não vê nada.
GRANT USAGE ON SCHEMA public TO execucao_manutencao;
--> statement-breakpoint
GRANT SELECT ON "tarefa", "compromisso", "cliente" TO execucao_manutencao;
