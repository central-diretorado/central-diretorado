-- =============================================================================================
-- Migração 0012 do serviço de EQUIPE — eliminação a pedido da titular na manutenção (ADR 0032, PR 5b-1).
-- Escrita à mão (o drizzle-kit não gera funções, gatilhos nem permissões). Roda com o papel DONO do banco
-- (equipe_migrador). A manutenção (equipe_manutencao, sujeita ao RLS) anonimiza ou apaga os registros da pessoa,
-- limpa o histórico deles, apaga as mensagens mortas que citam os IDs e grava titular.eliminacao_concluida na caixa
-- de saída. Por quê de cada bloco: docs/adr/0032-pedidos-de-titulares.md e docs/dados/papeis-do-banco.md.
-- =============================================================================================

-- 1) Histórico de alterações: o GRANT por coluna (bloco 4) só abre usuario_nome, dados_anteriores e dados_novos. O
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

-- 2) Acompanhamento de reativação finalizado continua imutável (migração 0005), com uma exceção: a manutenção
--    (equipe_manutencao) limpa os textos livres da eliminação. Observações e próxima ação viram NULL; o motivo do
--    encerramento, que a tabela exige no acompanhamento encerrado, vira um texto fixo. Nada mais muda.
CREATE OR REPLACE FUNCTION impedir_alteracao_de_acompanhamento_finalizado() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.situacao <> 'em_andamento' THEN
    IF current_user = 'equipe_manutencao'
       AND (to_jsonb(NEW) - ARRAY['observacoes', 'proxima_acao', 'motivo_do_encerramento'])
           IS NOT DISTINCT FROM (to_jsonb(OLD) - ARRAY['observacoes', 'proxima_acao', 'motivo_do_encerramento'])
       AND NEW.observacoes IS NULL
       AND NEW.proxima_acao IS NULL
       AND NEW.motivo_do_encerramento IS NOT DISTINCT FROM
           (CASE WHEN OLD.motivo_do_encerramento IS NULL THEN NULL ELSE 'Removido a pedido da titular' END) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'acompanhamento de reativação finalizado não pode ser alterado'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'acompanhamento_reativacao_finalizado_imutavel';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- 3) Permissões mínimas da manutenção nas tabelas da pessoa: UPDATE só nas colunas que a eliminação limpa (a tabela
--    está no ADR 0032), DELETE só onde ela apaga (o potencial que não virou consultora e os contatos dele). SELECT nos
--    contatos, que o UPDATE e o DELETE filtram. Tudo sob o RLS: sem unidade na transação, nada.
GRANT UPDATE ("nome", "codigo_mk", "telefone", "email", "observacoes", "usuario_id") ON "consultora" TO equipe_manutencao;
--> statement-breakpoint
GRANT UPDATE ("nome", "telefone", "email", "observacoes", "proxima_acao"), DELETE ON "potencial" TO equipe_manutencao;
--> statement-breakpoint
GRANT SELECT, UPDATE ("resposta", "proxima_acao", "registrada_por_nome"), DELETE ON "interacao_potencial" TO equipe_manutencao;
--> statement-breakpoint
GRANT UPDATE ("observacoes", "proxima_acao", "motivo_do_encerramento") ON "acompanhamento_reativacao" TO equipe_manutencao;
--> statement-breakpoint
GRANT SELECT, UPDATE ("resposta", "proxima_acao", "registrada_por_nome") ON "interacao_reativacao" TO equipe_manutencao;
--> statement-breakpoint

-- 4) Histórico: o gatilho de auditoria roda com o papel de quem altera, então a manutenção insere a linha da própria
--    alteração (INSERT). Depois limpa o conteúdo copiado e o autor de conta removida (UPDATE por coluna, com o valor
--    preso pelo gatilho do bloco 1). Sem DELETE: o histórico continua somente acréscimo.
GRANT SELECT, INSERT ON "registro_auditoria" TO equipe_manutencao;
--> statement-breakpoint
GRANT UPDATE ("usuario_nome", "dados_anteriores", "dados_novos") ON "registro_auditoria" TO equipe_manutencao;
--> statement-breakpoint

-- 5) Caixa de saída: a manutenção grava titular.eliminacao_concluida (o relay do serviço no ar publica) e apaga as
--    mensagens mortas que citam os IDs da pessoa. A biblioteca lê a versão do schema antes de gravar.
GRANT USAGE ON SCHEMA "nest_outbox" TO equipe_manutencao;
--> statement-breakpoint
GRANT SELECT ON "nest_outbox".migrations TO equipe_manutencao;
--> statement-breakpoint
GRANT INSERT ON "nest_outbox".messages TO equipe_manutencao;
--> statement-breakpoint
GRANT SELECT, DELETE ON "nest_outbox".dead_letters TO equipe_manutencao;
