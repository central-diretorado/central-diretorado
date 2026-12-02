-- =============================================================================================
-- PostgreSQL de DESENVOLVIMENTO: roda UMA vez, quando o volume do container é criado.
-- Para recriar: docker compose down -v && npm run infra:subir
--
-- UM BANCO POR SERVIÇO, cada um com dois papéis (docs/dados/papeis-do-banco.md):
--   <servico>_migrador -> dono do banco, aplica migrações (DDL). NÃO é superusuário.
--   <servico>_app      -> usado pelo serviço: só lê/grava dados, sujeito ao RLS.
-- Um serviço não consegue conectar no banco de outro (REVOKE CONNECT ... FROM PUBLIC).
-- Senhas fixas e públicas DE PROPÓSITO: servem só para a máquina local.
-- =============================================================================================

CREATE ROLE identidade_migrador LOGIN PASSWORD 'migrador-dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE identidade_app      LOGIN PASSWORD 'app-dev'      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE central_identidade OWNER identidade_migrador;
REVOKE ALL ON DATABASE central_identidade FROM PUBLIC;
GRANT CONNECT ON DATABASE central_identidade TO identidade_app;

CREATE ROLE equipe_migrador LOGIN PASSWORD 'migrador-dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE equipe_app      LOGIN PASSWORD 'app-dev'      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE central_equipe OWNER equipe_migrador;
REVOKE ALL ON DATABASE central_equipe FROM PUBLIC;
GRANT CONNECT ON DATABASE central_equipe TO equipe_app;
