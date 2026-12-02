-- =============================================================================================
-- Migração 0001 do serviço de IDENTIDADE — permissões mínimas (escrita à mão).
--
-- O drizzle-kit não gera permissões. Roda com o papel DONO do banco (identidade_migrador);
-- o serviço roda com identidade_app. Por quê: docs/dados/papeis-do-banco.md
-- =============================================================================================

-- O papel da aplicação é criado pela infraestrutura (com senha própria), não pela migração.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'identidade_app') THEN
    RAISE EXCEPTION 'O papel identidade_app nao existe. Crie-o antes de migrar (docs/dados/papeis-do-banco.md).';
  END IF;
END
$$;
--> statement-breakpoint

-- Ninguém além dos papéis do serviço usa o schema público deste banco.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO identidade_app;
--> statement-breakpoint

-- Tabelas do Better Auth: ele cria, atualiza e apaga sessões, convites, membros, tokens e contadores.
-- Sem DDL: a aplicação não consegue criar, alterar nem apagar tabelas.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "user", "session", "account", "verification", "organization", "member", "invitation", "rate_limit"
TO identidade_app;
