-- =============================================================================================
-- Migração 0010 do serviço de EQUIPE — pendência de anonimização dos pedidos de titulares (ADR 0032, passo 2
-- da eliminação). Escrita à mão: o drizzle-kit não gera FORCE, permissões nem a troca da função.
-- Roda com o papel DONO do banco (equipe_migrador).
-- O consumidor de titular.eliminacao_pedida roda com o papel da aplicação e só anota a pendência. Quem anonimiza é a
-- manutenção (equipe_manutencao), que depois apaga a linha. Assim a aplicação não ganha permissão de reescrever o
-- histórico (ADR 0029).
-- =============================================================================================

-- 1) RLS FORÇADO: a política vale até para o dono da tabela.
ALTER TABLE "anonimizacao_pendente" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2) Permissões mínimas.
-- Aplicação: só anota. Sem SELECT, UPDATE nem DELETE: quem age sobre a pendência é a manutenção.
GRANT INSERT ON "anonimizacao_pendente" TO equipe_app;
--> statement-breakpoint
-- Manutenção: lê a pendência da unidade e apaga a linha depois de anonimizar.
GRANT SELECT, DELETE ON "anonimizacao_pendente" TO equipe_manutencao;
--> statement-breakpoint

-- 3) A lista de unidades da manutenção passa a incluir as que têm pendência: o pedido é atendido mesmo que os
--    cadastros da pessoa sejam os últimos dados da unidade. A função é refeita pelo dono dela (equipe_lista_unidades);
--    CREATE OR REPLACE mantém o dono e as permissões (EXECUTE só para equipe_manutencao).
GRANT SELECT ("unidade_id") ON "anonimizacao_pendente" TO equipe_lista_unidades;
--> statement-breakpoint
SET ROLE equipe_lista_unidades;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION manutencao.unidades_com_dados() RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT unidade_id FROM public.consultora
  UNION SELECT unidade_id FROM public.potencial
  UNION SELECT unidade_id FROM public.acompanhamento_reativacao
  UNION SELECT unidade_id FROM public.anonimizacao_pendente
$$;
--> statement-breakpoint
RESET ROLE;
