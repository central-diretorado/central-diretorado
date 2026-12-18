-- =============================================================================================
-- Migração 0004 do serviço de IDENTIDADE — manutenção (ADR 0029 e ADR 0032, atualização de 18/12/2026).
-- Escrita à mão, no molde da 0009 da execução. O comando de manutenção (dist/manutencao/reter.js) roda com
-- identidade_manutencao, sujeito ao RLS e unidade a unidade, e apaga o registro de acesso 6 meses depois do fim da
-- sessão (Marco Civil, art. 15). A lista das unidades vem da função manutencao.unidades_com_dados(), que roda com o
-- dono dela, identidade_lista_unidades: sem login, com BYPASSRLS e só com SELECT na coluna unidade_id do
-- registro_de_acesso. Os dois papéis vêm da infraestrutura (BYPASSRLS só superusuário concede;
-- docs/dados/papeis-do-banco.md).
-- =============================================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'identidade_manutencao' AND NOT rolbypassrls AND NOT rolsuper) THEN
    RAISE EXCEPTION 'O papel identidade_manutencao nao existe ou ignora RLS. Crie-o antes de migrar (docs/dados/papeis-do-banco.md; local: npm run infra:atualizar-bancos).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'identidade_lista_unidades' AND rolbypassrls AND NOT rolcanlogin AND NOT rolsuper) THEN
    RAISE EXCEPTION 'O papel identidade_lista_unidades nao existe, tem login ou nao tem BYPASSRLS. Crie-o antes de migrar (docs/dados/papeis-do-banco.md; local: npm run infra:atualizar-bancos).';
  END IF;
END
$$;
--> statement-breakpoint

-- Schema só da manutenção: o papel da lista pode criar objetos aqui, e em nenhum outro lugar.
CREATE SCHEMA "manutencao";
--> statement-breakpoint
REVOKE ALL ON SCHEMA "manutencao" FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE, CREATE ON SCHEMA "manutencao" TO identidade_lista_unidades;
--> statement-breakpoint
GRANT USAGE ON SCHEMA "manutencao" TO identidade_manutencao;
--> statement-breakpoint

-- O que a função lê: só a coluna unidade_id da tabela que a retenção percorre.
GRANT USAGE ON SCHEMA public TO identidade_lista_unidades;
--> statement-breakpoint
GRANT SELECT ("unidade_id") ON "registro_de_acesso" TO identidade_lista_unidades;
--> statement-breakpoint

-- A função nasce com o dono certo: o migrador é membro do papel da lista, com SET e sem INHERIT.
SET ROLE identidade_lista_unidades;
--> statement-breakpoint
CREATE FUNCTION manutencao.unidades_com_dados() RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT DISTINCT unidade_id FROM public.registro_de_acesso
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION manutencao.unidades_com_dados() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION manutencao.unidades_com_dados() TO identidade_manutencao;
--> statement-breakpoint
RESET ROLE;
--> statement-breakpoint

-- O comando apaga o registro de acesso vencido, sob o RLS. Para o filtro, lê só a unidade e o fim da sessão: o IP e as
-- datas de uso continuam fora do alcance dele. Nada nas tabelas da conta (user, session, account...), que não têm
-- unidade_id: a conta sai na hora do pedido, pela aplicação.
GRANT USAGE ON SCHEMA public TO identidade_manutencao;
--> statement-breakpoint
GRANT SELECT ("unidade_id", "fim"), DELETE ON "registro_de_acesso" TO identidade_manutencao;
