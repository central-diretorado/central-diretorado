CREATE TABLE "marco" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"criterio" text,
	"data_alvo" date,
	"alcancado_em" date,
	"observacoes" text,
	"arquivado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "marco_nome_tamanho" CHECK (char_length("marco"."nome") between 2 and 100),
	CONSTRAINT "marco_criterio_tamanho" CHECK (char_length("marco"."criterio") <= 1000),
	CONSTRAINT "marco_observacoes_tamanho" CHECK (char_length("marco"."observacoes") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "marco" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mes_de_metas" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"mes" date NOT NULL,
	"meta_pontos" integer,
	"meta_inicios" integer,
	"meta_ativas" integer,
	"meta_a3" integer,
	"pontos" integer,
	"inicios" integer,
	"ativas" integer,
	"a3" integer,
	"observacoes" text,
	"fechado_em" timestamp with time zone,
	"fechado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "mes_de_metas_dia_1" CHECK (extract(day from "mes_de_metas"."mes") = 1),
	CONSTRAINT "mes_de_metas_meta_pontos_valida" CHECK ("mes_de_metas"."meta_pontos" is null or "mes_de_metas"."meta_pontos" between 0 and 10000000),
	CONSTRAINT "mes_de_metas_meta_inicios_valida" CHECK ("mes_de_metas"."meta_inicios" is null or "mes_de_metas"."meta_inicios" between 0 and 10000000),
	CONSTRAINT "mes_de_metas_meta_ativas_valida" CHECK ("mes_de_metas"."meta_ativas" is null or "mes_de_metas"."meta_ativas" between 0 and 10000000),
	CONSTRAINT "mes_de_metas_meta_a3_valida" CHECK ("mes_de_metas"."meta_a3" is null or "mes_de_metas"."meta_a3" between 0 and 10000000),
	CONSTRAINT "mes_de_metas_pontos_validos" CHECK ("mes_de_metas"."pontos" is null or "mes_de_metas"."pontos" between 0 and 10000000),
	CONSTRAINT "mes_de_metas_inicios_validos" CHECK ("mes_de_metas"."inicios" is null or "mes_de_metas"."inicios" between 0 and 10000000),
	CONSTRAINT "mes_de_metas_ativas_validas" CHECK ("mes_de_metas"."ativas" is null or "mes_de_metas"."ativas" between 0 and 10000000),
	CONSTRAINT "mes_de_metas_a3_valido" CHECK ("mes_de_metas"."a3" is null or "mes_de_metas"."a3" between 0 and 10000000),
	CONSTRAINT "mes_de_metas_fechamento_consistente" CHECK (("mes_de_metas"."fechado_em" is not null) = ("mes_de_metas"."inicios" is not null and "mes_de_metas"."ativas" is not null and "mes_de_metas"."a3" is not null)),
	CONSTRAINT "mes_de_metas_realizado_so_no_fechamento" CHECK ("mes_de_metas"."fechado_em" is not null or ("mes_de_metas"."inicios" is null and "mes_de_metas"."ativas" is null and "mes_de_metas"."a3" is null)),
	CONSTRAINT "mes_de_metas_observacoes_tamanho" CHECK (char_length("mes_de_metas"."observacoes") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "mes_de_metas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "marco_nome_un" ON "marco" USING btree ("unidade_id",lower("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "mes_de_metas_un" ON "mes_de_metas" USING btree ("unidade_id","mes");--> statement-breakpoint
CREATE POLICY "marco_isolamento_por_unidade" ON "marco" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "mes_de_metas_isolamento_por_unidade" ON "mes_de_metas" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);