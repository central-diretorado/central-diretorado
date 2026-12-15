CREATE TABLE "anonimizacao_pendente" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"pedido_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"consultora_id" uuid,
	"potencial_id" uuid,
	"cliente_id" uuid,
	"conta_id" uuid,
	"recebida_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anonimizacao_pendente_pedido_un" UNIQUE("pedido_id"),
	CONSTRAINT "anonimizacao_pendente_motivo_valido" CHECK ("anonimizacao_pendente"."motivo" in ('eliminacao', 'oposicao')),
	CONSTRAINT "anonimizacao_pendente_com_pessoa" CHECK (num_nonnulls("anonimizacao_pendente"."consultora_id", "anonimizacao_pendente"."potencial_id", "anonimizacao_pendente"."cliente_id", "anonimizacao_pendente"."conta_id") > 0)
);
--> statement-breakpoint
ALTER TABLE "anonimizacao_pendente" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "anonimizacao_pendente_isolamento_por_unidade" ON "anonimizacao_pendente" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);