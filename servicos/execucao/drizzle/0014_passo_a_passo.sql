CREATE TABLE "aplicacao_de_roteiro" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"roteiro_id" uuid NOT NULL,
	"vinculo_tipo" text,
	"vinculo_id" uuid,
	"inicio" date NOT NULL,
	"estado" text DEFAULT 'ativa' NOT NULL,
	"concluida_em" timestamp with time zone,
	"cancelada_em" timestamp with time zone,
	"motivo_do_cancelamento" text,
	"cancelada_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "aplicacao_de_roteiro_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "aplicacao_de_roteiro_estado_valido" CHECK ("aplicacao_de_roteiro"."estado" in ('ativa', 'concluida', 'cancelada')),
	CONSTRAINT "aplicacao_de_roteiro_vinculo_tipo_valido" CHECK ("aplicacao_de_roteiro"."vinculo_tipo" in ('consultora', 'potencial')),
	CONSTRAINT "aplicacao_de_roteiro_vinculo_completo" CHECK (("aplicacao_de_roteiro"."vinculo_tipo" is null) = ("aplicacao_de_roteiro"."vinculo_id" is null)),
	CONSTRAINT "aplicacao_de_roteiro_motivo_valido" CHECK ("aplicacao_de_roteiro"."motivo_do_cancelamento" in ('aplicado_por_engano', 'nao_se_aplica_mais', 'trocado_por_outro_roteiro')),
	CONSTRAINT "aplicacao_de_roteiro_conclusao_coerente" CHECK (("aplicacao_de_roteiro"."estado" = 'concluida') = ("aplicacao_de_roteiro"."concluida_em" is not null)),
	CONSTRAINT "aplicacao_de_roteiro_cancelamento_coerente" CHECK (("aplicacao_de_roteiro"."estado" = 'cancelada') = ("aplicacao_de_roteiro"."cancelada_em" is not null)
        and ("aplicacao_de_roteiro"."estado" = 'cancelada') = ("aplicacao_de_roteiro"."motivo_do_cancelamento" is not null)
        and ("aplicacao_de_roteiro"."estado" = 'cancelada') = ("aplicacao_de_roteiro"."cancelada_por" is not null))
);
--> statement-breakpoint
ALTER TABLE "aplicacao_de_roteiro" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "roteiro" (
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
	CONSTRAINT "roteiro_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "roteiro_nome_tamanho" CHECK (char_length("roteiro"."nome") between 2 and 100),
	CONSTRAINT "roteiro_descricao_tamanho" CHECK (char_length("roteiro"."descricao") <= 1000),
	CONSTRAINT "roteiro_etapas_validas" CHECK (case when jsonb_typeof("roteiro"."etapas") = 'array' then jsonb_array_length("roteiro"."etapas") <= 30 else false end)
);
--> statement-breakpoint
ALTER TABLE "roteiro" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tarefa" ADD COLUMN "responsavel_consultora_id" uuid;--> statement-breakpoint
ALTER TABLE "tarefa" ADD COLUMN "acompanhante_id" uuid;--> statement-breakpoint
ALTER TABLE "tarefa" ADD COLUMN "aplicacao_de_roteiro_id" uuid;--> statement-breakpoint
ALTER TABLE "tarefa" ADD COLUMN "posicao_no_roteiro" smallint;--> statement-breakpoint
ALTER TABLE "aplicacao_de_roteiro" ADD CONSTRAINT "aplicacao_de_roteiro_roteiro_fk" FOREIGN KEY ("unidade_id","roteiro_id") REFERENCES "public"."roteiro"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "aplicacao_de_roteiro_ativa_un" ON "aplicacao_de_roteiro" USING btree ("unidade_id","roteiro_id",coalesce("vinculo_tipo", ''),coalesce("vinculo_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "aplicacao_de_roteiro"."estado" = 'ativa';--> statement-breakpoint
CREATE INDEX "aplicacao_de_roteiro_vinculo_idx" ON "aplicacao_de_roteiro" USING btree ("unidade_id","vinculo_tipo","vinculo_id");--> statement-breakpoint
CREATE INDEX "aplicacao_de_roteiro_estado_idx" ON "aplicacao_de_roteiro" USING btree ("unidade_id","estado");--> statement-breakpoint
CREATE UNIQUE INDEX "roteiro_nome_un" ON "roteiro" USING btree ("unidade_id",lower("nome"));--> statement-breakpoint
ALTER TABLE "tarefa" ADD CONSTRAINT "tarefa_aplicacao_de_roteiro_fk" FOREIGN KEY ("unidade_id","aplicacao_de_roteiro_id") REFERENCES "public"."aplicacao_de_roteiro"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tarefa_responsavel_consultora_idx" ON "tarefa" USING btree ("unidade_id","responsavel_consultora_id");--> statement-breakpoint
ALTER TABLE "tarefa" ADD CONSTRAINT "tarefa_posicao_no_roteiro_un" UNIQUE("aplicacao_de_roteiro_id","posicao_no_roteiro");--> statement-breakpoint
ALTER TABLE "tarefa" ADD CONSTRAINT "tarefa_um_responsavel" CHECK ("tarefa"."responsavel_id" is null or "tarefa"."responsavel_consultora_id" is null);--> statement-breakpoint
ALTER TABLE "tarefa" ADD CONSTRAINT "tarefa_roteiro_completo" CHECK (("tarefa"."aplicacao_de_roteiro_id" is null) = ("tarefa"."posicao_no_roteiro" is null));--> statement-breakpoint
ALTER TABLE "tarefa" ADD CONSTRAINT "tarefa_posicao_no_roteiro_valida" CHECK ("tarefa"."posicao_no_roteiro" between 0 and 29);--> statement-breakpoint
CREATE POLICY "aplicacao_de_roteiro_isolamento_por_unidade" ON "aplicacao_de_roteiro" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "roteiro_isolamento_por_unidade" ON "roteiro" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);