-- =============================================================================================
-- Migração 0011 do serviço de DESENVOLVIMENTO — eliminação a pedido da titular na manutenção (ADR 0032, PR 5b-2).
-- Escrita à mão (o drizzle-kit não gera funções, gatilhos nem permissões). Roda com o papel DONO do banco
-- (desenvolvimento_migrador). Mesmo desenho da migração 0012 da equipe: a manutenção (desenvolvimento_manutencao,
-- sujeita ao RLS) limpa os textos livres da consultora, limpa o histórico deles, apaga as mensagens mortas que citam
-- os IDs e grava titular.eliminacao_concluida na caixa de saída. Por quê: docs/adr/0032-pedidos-de-titulares.md.
-- =============================================================================================

-- 1) Histórico de alterações: o GRANT por coluna (bloco 3) só abre usuario_nome, dados_anteriores e dados_novos. O
--    gatilho decide o VALOR: usuario_nome só vira 'Conta removida'; dados_anteriores e dados_novos só viram NULL;
--    nenhuma outra coluna muda. Vale para qualquer papel. A verificação de partida da manutenção não roda sem ele.
CREATE FUNCTION public.limitar_alteracao_do_historico() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['usuario_nome', 'dados_anteriores', 'dados_novos'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['usuario_nome', 'dados_anteriores', 'dados_novos'])
     OR (NEW.usuario_nome IS DISTINCT FROM OLD.usuario_nome AND NEW.usuario_nome IS DISTINCT FROM 'Conta removida')
     OR (NEW.dados_anteriores IS DISTINCT FROM OLD.dados_anteriores AND NEW.dados_anteriores IS NOT NULL)
     OR (NEW.dados_novos IS DISTINCT FROM OLD.dados_novos AND NEW.dados_novos IS NOT NULL) THEN
    RAISE EXCEPTION 'o histórico de alterações só aceita a limpeza da eliminação (ADR 0032)'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'registro_auditoria_so_limpeza';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER registro_auditoria_so_limpeza
BEFORE UPDATE ON "registro_auditoria"
FOR EACH ROW EXECUTE FUNCTION public.limitar_alteracao_do_historico();
--> statement-breakpoint

-- 2) Permissões mínimas da manutenção: UPDATE só nos textos livres que a eliminação limpa (observações dos registros
--    de curso; objetivo, observações e as observações de cada etapa do plano, que ficam na lista JSON `etapas`). Status
--    e datas ficam. Tudo sob o RLS.
GRANT UPDATE ("observacoes") ON "registro_de_curso" TO desenvolvimento_manutencao;
--> statement-breakpoint
GRANT UPDATE ("objetivo", "observacoes", "etapas") ON "plano_individual" TO desenvolvimento_manutencao;
--> statement-breakpoint

-- 3) Histórico: o gatilho de auditoria roda com o papel de quem altera, então a manutenção insere a linha da própria
--    alteração (INSERT). Depois limpa o conteúdo copiado e o autor de conta removida (UPDATE por coluna, com o valor
--    preso pelo gatilho do bloco 1). Sem DELETE: o histórico continua somente acréscimo.
GRANT SELECT, INSERT ON "registro_auditoria" TO desenvolvimento_manutencao;
--> statement-breakpoint
GRANT UPDATE ("usuario_nome", "dados_anteriores", "dados_novos") ON "registro_auditoria" TO desenvolvimento_manutencao;
--> statement-breakpoint

-- 4) Caixa de saída: a manutenção grava titular.eliminacao_concluida (o relay do serviço no ar publica) e apaga as
--    mensagens mortas que citam os IDs da pessoa. A biblioteca lê a versão do schema antes de gravar.
GRANT USAGE ON SCHEMA "nest_outbox" TO desenvolvimento_manutencao;
--> statement-breakpoint
GRANT SELECT ON "nest_outbox".migrations TO desenvolvimento_manutencao;
--> statement-breakpoint
GRANT INSERT ON "nest_outbox".messages TO desenvolvimento_manutencao;
--> statement-breakpoint
GRANT SELECT, DELETE ON "nest_outbox".dead_letters TO desenvolvimento_manutencao;
