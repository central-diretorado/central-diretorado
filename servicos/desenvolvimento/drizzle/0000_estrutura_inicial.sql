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
CREATE TABLE "curso" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"categoria" text NOT NULL,
	"arquivado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "curso_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "curso_titulo_tamanho" CHECK (char_length("curso"."titulo") between 2 and 200),
	CONSTRAINT "curso_categoria_valida" CHECK ("curso"."categoria" in ('negocio', 'produtos', 'carreira', 'digital', 'lideranca', 'inicio'))
);
--> statement-breakpoint
ALTER TABLE "curso" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "registro_de_curso" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"curso_id" uuid NOT NULL,
	"consultora_id" uuid NOT NULL,
	"status" text NOT NULL,
	"concluido_em" date,
	"observacoes" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "registro_de_curso_status_valido" CHECK ("registro_de_curso"."status" in ('sem_registro', 'nao_realizado', 'concluido')),
	CONSTRAINT "registro_de_curso_conclusao_consistente" CHECK (("registro_de_curso"."status" = 'concluido') = ("registro_de_curso"."concluido_em" is not null)),
	CONSTRAINT "registro_de_curso_observacoes_tamanho" CHECK (char_length("registro_de_curso"."observacoes") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "registro_de_curso" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "registro_de_curso" ADD CONSTRAINT "registro_de_curso_curso_fk" FOREIGN KEY ("unidade_id","curso_id") REFERENCES "public"."curso"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registro_auditoria_busca_idx" ON "registro_auditoria" USING btree ("unidade_id","tabela","registro_id","ocorrido_em");--> statement-breakpoint
CREATE UNIQUE INDEX "curso_titulo_un" ON "curso" USING btree ("unidade_id",lower("titulo"));--> statement-breakpoint
CREATE UNIQUE INDEX "registro_de_curso_un" ON "registro_de_curso" USING btree ("unidade_id","curso_id","consultora_id");--> statement-breakpoint
CREATE INDEX "registro_de_curso_consultora_idx" ON "registro_de_curso" USING btree ("unidade_id","consultora_id");--> statement-breakpoint
CREATE INDEX "registro_de_curso_conclusao_idx" ON "registro_de_curso" USING btree ("unidade_id","status","concluido_em");--> statement-breakpoint
CREATE POLICY "registro_auditoria_isolamento_por_unidade" ON "registro_auditoria" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "curso_isolamento_por_unidade" ON "curso" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "registro_de_curso_isolamento_por_unidade" ON "registro_de_curso" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);