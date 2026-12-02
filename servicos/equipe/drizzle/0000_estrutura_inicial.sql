CREATE TABLE "registro_auditoria" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"tabela" text NOT NULL,
	"registro_id" uuid NOT NULL,
	"operacao" text NOT NULL,
	"usuario_id" uuid,
	"usuario_nome" text,
	"dados_anteriores" jsonb,
	"dados_novos" jsonb,
	"ocorrido_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registro_auditoria_operacao" CHECK ("registro_auditoria"."operacao" in ('INSERT', 'UPDATE', 'DELETE'))
);
--> statement-breakpoint
ALTER TABLE "registro_auditoria" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "consultora" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"codigo_mk" text,
	"nome" text NOT NULL,
	"telefone" text,
	"email" text,
	"data_inicio" date,
	"iniciadora_id" uuid,
	"status_oficial" text,
	"observacoes" text,
	"usuario_id" uuid,
	"arquivada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "consultora_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "consultora_nome_tamanho" CHECK (char_length("consultora"."nome") between 2 and 120),
	CONSTRAINT "consultora_codigo_mk_formato" CHECK ("consultora"."codigo_mk" ~ '^[A-Z0-9]{3,20}$'),
	CONSTRAINT "consultora_status_oficial_formato" CHECK ("consultora"."status_oficial" ~ '^[A-Z0-9]{1,10}$'),
	CONSTRAINT "consultora_observacoes_tamanho" CHECK (char_length("consultora"."observacoes") <= 2000),
	CONSTRAINT "consultora_iniciadora_diferente" CHECK ("consultora"."iniciadora_id" <> "consultora"."id")
);
--> statement-breakpoint
ALTER TABLE "consultora" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "consultora" ADD CONSTRAINT "consultora_iniciadora_fk" FOREIGN KEY ("unidade_id","iniciadora_id") REFERENCES "public"."consultora"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registro_auditoria_busca_idx" ON "registro_auditoria" USING btree ("unidade_id","tabela","registro_id","ocorrido_em");--> statement-breakpoint
CREATE UNIQUE INDEX "consultora_codigo_mk_un" ON "consultora" USING btree ("unidade_id","codigo_mk") WHERE "consultora"."codigo_mk" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "consultora_usuario_un" ON "consultora" USING btree ("unidade_id","usuario_id") WHERE "consultora"."usuario_id" is not null;--> statement-breakpoint
CREATE INDEX "consultora_unidade_nome_idx" ON "consultora" USING btree ("unidade_id","nome");--> statement-breakpoint
CREATE POLICY "registro_auditoria_isolamento_por_unidade" ON "registro_auditoria" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "consultora_isolamento_por_unidade" ON "consultora" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);