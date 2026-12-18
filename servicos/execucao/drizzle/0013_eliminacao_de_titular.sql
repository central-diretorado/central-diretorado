-- =============================================================================================
-- Migração 0013 do serviço de EXECUÇÃO — eliminação a pedido da titular na manutenção (ADR 0032, PR 5b-2).
-- Escrita à mão (o drizzle-kit não gera funções, gatilhos nem permissões). Roda com o papel DONO do banco
-- (execucao_migrador). Mesmo desenho da migração 0012 da equipe: a manutenção (execucao_manutencao, sujeita ao RLS)
-- anonimiza ou apaga os registros da pessoa, limpa o histórico deles, apaga as mensagens mortas que citam os IDs e
-- grava titular.eliminacao_concluida na caixa de saída. Por quê: docs/adr/0032-pedidos-de-titulares.md.
-- =============================================================================================

-- 1) Histórico de alterações: o GRANT por coluna (bloco 3) só abre usuario_nome, dados_anteriores e dados_novos. O
--    gatilho decide o VALOR: usuario_nome só vira 'Conta removida'; dados_anteriores e dados_novos só viram NULL ou a
--    mesma cópia com algum "<x>_por_nome" trocado por 'Conta removida' (a venda, o movimento e o consentimento guardam
--    o nome de quem registrou, e o histórico da venda e do movimento copia a linha inteira). Nenhuma outra chave nem
--    outra coluna muda. Vale para qualquer papel. A verificação de partida da manutenção não roda sem ele.
CREATE FUNCTION public.so_troca_nome_de_conta(anterior jsonb, novo jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT novo IS NULL
      OR novo IS NOT DISTINCT FROM anterior
      OR (jsonb_typeof(anterior) = 'object' AND jsonb_typeof(novo) = 'object'
          AND NOT EXISTS (
            SELECT 1
              FROM jsonb_each(anterior) a FULL JOIN jsonb_each(novo) n ON n.key = a.key
             WHERE a.value IS DISTINCT FROM n.value
               AND NOT (a.key IS NOT NULL AND n.key IS NOT NULL
                        AND a.key LIKE '%\_por\_nome'
                        AND n.value = to_jsonb('Conta removida'::text))));
$$;
--> statement-breakpoint
CREATE FUNCTION public.limitar_alteracao_do_historico() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['usuario_nome', 'dados_anteriores', 'dados_novos'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['usuario_nome', 'dados_anteriores', 'dados_novos'])
     OR (NEW.usuario_nome IS DISTINCT FROM OLD.usuario_nome AND NEW.usuario_nome IS DISTINCT FROM 'Conta removida')
     OR NOT public.so_troca_nome_de_conta(OLD.dados_anteriores, NEW.dados_anteriores)
     OR NOT public.so_troca_nome_de_conta(OLD.dados_novos, NEW.dados_novos) THEN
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

-- 2) Permissões mínimas da manutenção nas tabelas da pessoa: UPDATE só nas colunas que a eliminação limpa (a tabela
--    está no ADR 0032), DELETE só nos consentimentos da cliente. SELECT onde o UPDATE e o DELETE filtram. As vendas e
--    os recebimentos ficam: só o nome de quem registrou muda quando a conta é removida. Tudo sob o RLS.
GRANT UPDATE ("titulo", "descricao", "resultado") ON "tarefa" TO execucao_manutencao;
--> statement-breakpoint
GRANT UPDATE ("titulo", "local", "descricao") ON "compromisso" TO execucao_manutencao;
--> statement-breakpoint
GRANT UPDATE ("nome", "telefone", "email", "tipo_de_pele", "necessidades", "interesses", "canal_preferido") ON "cliente" TO execucao_manutencao;
--> statement-breakpoint
GRANT SELECT, UPDATE ("registrado_por_nome"), DELETE ON "consentimento_de_ofertas" TO execucao_manutencao;
--> statement-breakpoint
GRANT SELECT, UPDATE ("criado_por_nome", "cancelada_por_nome") ON "venda" TO execucao_manutencao;
--> statement-breakpoint
GRANT SELECT, UPDATE ("registrado_por_nome", "removido_por_nome") ON "movimento_da_venda" TO execucao_manutencao;
--> statement-breakpoint

-- 3) Histórico: o gatilho de auditoria roda com o papel de quem altera, então a manutenção insere a linha da própria
--    alteração (INSERT). Depois limpa o conteúdo copiado e o nome da conta removida (UPDATE por coluna, com o valor
--    preso pelo gatilho do bloco 1). Sem DELETE: o histórico continua somente acréscimo.
GRANT SELECT, INSERT ON "registro_auditoria" TO execucao_manutencao;
--> statement-breakpoint
GRANT UPDATE ("usuario_nome", "dados_anteriores", "dados_novos") ON "registro_auditoria" TO execucao_manutencao;
--> statement-breakpoint

-- 4) Caixa de saída: a manutenção grava titular.eliminacao_concluida (o relay do serviço no ar publica) e apaga as
--    mensagens mortas que citam os IDs da pessoa. A biblioteca lê a versão do schema antes de gravar.
GRANT USAGE ON SCHEMA "nest_outbox" TO execucao_manutencao;
--> statement-breakpoint
GRANT SELECT ON "nest_outbox".migrations TO execucao_manutencao;
--> statement-breakpoint
GRANT INSERT ON "nest_outbox".messages TO execucao_manutencao;
--> statement-breakpoint
GRANT SELECT, DELETE ON "nest_outbox".dead_letters TO execucao_manutencao;
