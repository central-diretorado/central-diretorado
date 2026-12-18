-- Protocolo do pedido na pendência de anonimização (ADR 0032): vai na chave do registro de exclusões, com o nome do
-- serviço, para a regravação depois de uma falha ser reconhecida como repetição. Gerada pelo drizzle-kit.
-- A coluna nasce NOT NULL e sem valor padrão: antes desta versão nenhum serviço publicava pedidos, e a tabela só tinha
-- linhas nos testes. Se uma base local tiver pendência antiga, o ALTER falha ("contains null values"): apague-a antes.
ALTER TABLE "anonimizacao_pendente" ADD COLUMN "protocolo" text NOT NULL;--> statement-breakpoint
ALTER TABLE "anonimizacao_pendente" ADD CONSTRAINT "anonimizacao_pendente_protocolo_formato" CHECK ("anonimizacao_pendente"."protocolo" ~ '^[0-9]{8}-[A-HJ-NP-Z2-9]{6}$');