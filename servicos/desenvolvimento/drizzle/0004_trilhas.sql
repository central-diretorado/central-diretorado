CREATE TABLE "plano_individual" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"consultora_id" uuid NOT NULL,
	"trilha_id" uuid NOT NULL,
	"objetivo" text,
	"inicio" date NOT NULL,
	"prazo" date,
	"observacoes" text,
	"etapas" jsonb NOT NULL,
	"arquivado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "plano_individual_prazo_depois_do_inicio" CHECK ("plano_individual"."prazo" is null or "plano_individual"."prazo" >= "plano_individual"."inicio"),
	CONSTRAINT "plano_individual_objetivo_tamanho" CHECK (char_length("plano_individual"."objetivo") <= 200),
	CONSTRAINT "plano_individual_observacoes_tamanho" CHECK (char_length("plano_individual"."observacoes") <= 1000),
	CONSTRAINT "plano_individual_etapas_validas" CHECK (case when jsonb_typeof("plano_individual"."etapas") = 'array' then jsonb_array_length("plano_individual"."etapas") <= 60 else false end)
);
--> statement-breakpoint
ALTER TABLE "plano_individual" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trilha" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"etapas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"arquivado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "trilha_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "trilha_nome_tamanho" CHECK (char_length("trilha"."nome") between 2 and 100),
	CONSTRAINT "trilha_descricao_tamanho" CHECK (char_length("trilha"."descricao") <= 1000),
	CONSTRAINT "trilha_etapas_validas" CHECK (case when jsonb_typeof("trilha"."etapas") = 'array' then jsonb_array_length("trilha"."etapas") <= 60 else false end)
);
--> statement-breakpoint
ALTER TABLE "trilha" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plano_individual" ADD CONSTRAINT "plano_individual_trilha_fk" FOREIGN KEY ("unidade_id","trilha_id") REFERENCES "public"."trilha"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "plano_individual_em_andamento_un" ON "plano_individual" USING btree ("unidade_id","consultora_id") WHERE "plano_individual"."arquivado_em" is null;--> statement-breakpoint
CREATE INDEX "plano_individual_trilha_idx" ON "plano_individual" USING btree ("unidade_id","trilha_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trilha_nome_un" ON "trilha" USING btree ("unidade_id",lower("nome"));--> statement-breakpoint
CREATE POLICY "plano_individual_isolamento_por_unidade" ON "plano_individual" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "trilha_isolamento_por_unidade" ON "trilha" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);