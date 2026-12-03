CREATE TABLE "compromisso" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"tipo" text NOT NULL,
	"estado" text DEFAULT 'agendado' NOT NULL,
	"data" date NOT NULL,
	"hora_inicio" time(0),
	"hora_fim" time(0),
	"local" text,
	"descricao" text,
	"responsavel_id" uuid,
	"vinculo_tipo" text,
	"vinculo_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "compromisso_titulo_tamanho" CHECK (char_length("compromisso"."titulo") between 2 and 200),
	CONSTRAINT "compromisso_local_tamanho" CHECK (char_length("compromisso"."local") <= 200),
	CONSTRAINT "compromisso_descricao_tamanho" CHECK (char_length("compromisso"."descricao") <= 2000),
	CONSTRAINT "compromisso_tipo_valido" CHECK ("compromisso"."tipo" in ('entrevista_de_inicio', 'apresentacao', 'treinamento', 'retorno', 'reuniao')),
	CONSTRAINT "compromisso_estado_valido" CHECK ("compromisso"."estado" in ('agendado', 'cancelado')),
	CONSTRAINT "compromisso_vinculo_tipo_valido" CHECK ("compromisso"."vinculo_tipo" in ('consultora', 'potencial')),
	CONSTRAINT "compromisso_vinculo_completo" CHECK (("compromisso"."vinculo_tipo" is null) = ("compromisso"."vinculo_id" is null)),
	CONSTRAINT "compromisso_horario_coerente" CHECK ("compromisso"."hora_fim" is null or ("compromisso"."hora_inicio" is not null and "compromisso"."hora_fim" > "compromisso"."hora_inicio"))
);
--> statement-breakpoint
ALTER TABLE "compromisso" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "compromisso_periodo_idx" ON "compromisso" USING btree ("unidade_id","data","hora_inicio");--> statement-breakpoint
CREATE INDEX "compromisso_responsavel_idx" ON "compromisso" USING btree ("unidade_id","responsavel_id","data");--> statement-breakpoint
CREATE INDEX "compromisso_vinculo_idx" ON "compromisso" USING btree ("unidade_id","vinculo_tipo","vinculo_id","data");--> statement-breakpoint
CREATE POLICY "compromisso_isolamento_por_unidade" ON "compromisso" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);