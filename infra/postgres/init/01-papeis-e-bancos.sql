-- =============================================================================================
-- PostgreSQL de DESENVOLVIMENTO: papéis e bancos de cada serviço.
--
-- Roda sozinho quando o volume do container é criado. É IDEMPOTENTE: num volume que já existe (por exemplo,
-- quando entra um serviço novo), `npm run infra:atualizar-bancos` cria só o que falta, sem apagar dados.
-- Para recriar tudo do zero: docker compose down -v && npm run infra:subir
--
-- UM BANCO POR SERVIÇO, cada um com dois papéis (docs/dados/papeis-do-banco.md):
--   <servico>_migrador -> dono do banco, aplica migrações (DDL). NÃO é superusuário.
--   <servico>_app      -> usado pelo serviço: só lê/grava dados, sujeito ao RLS.
-- Um serviço não consegue conectar no banco de outro (REVOKE CONNECT ... FROM PUBLIC).
-- Senhas fixas e públicas DE PROPÓSITO: servem só para a máquina local.
--
-- Serviço novo com banco: acrescente o nome na lista abaixo.
-- =============================================================================================

\set servicos '{identidade,equipe,execucao,desenvolvimento}'

-- 1) Papéis que ainda não existem. O \gexec executa cada comando gerado pela consulta.
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS', papel, senha)
  FROM unnest(:'servicos'::text[]) AS servico,
       LATERAL (VALUES (servico || '_migrador', 'migrador-dev'), (servico || '_app', 'app-dev')) AS p (papel, senha)
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel)
\gexec

-- 2) Bancos que ainda não existem (CREATE DATABASE não roda dentro de transação nem de bloco DO).
SELECT format('CREATE DATABASE %I OWNER %I', 'central_' || servico, servico || '_migrador')
  FROM unnest(:'servicos'::text[]) AS servico
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'central_' || servico)
\gexec

-- 3) Só o papel de aplicação do próprio serviço conecta no banco dele.
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', 'central_' || servico),
       format('GRANT CONNECT ON DATABASE %I TO %I', 'central_' || servico, servico || '_app')
  FROM unnest(:'servicos'::text[]) AS servico
\gexec
