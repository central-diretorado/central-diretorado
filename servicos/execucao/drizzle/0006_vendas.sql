CREATE TABLE "item_da_venda" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"venda_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"posicao" smallint NOT NULL,
	"nome_do_produto" text NOT NULL,
	"quantidade" integer NOT NULL,
	"preco_unitario_em_centavos" integer NOT NULL,
	"custo_unitario_em_centavos" integer,
	CONSTRAINT "item_da_venda_posicao_un" UNIQUE("venda_id","posicao"),
	CONSTRAINT "item_da_venda_posicao_valida" CHECK ("item_da_venda"."posicao" between 0 and 49),
	CONSTRAINT "item_da_venda_nome_tamanho" CHECK (char_length("item_da_venda"."nome_do_produto") between 2 and 120),
	CONSTRAINT "item_da_venda_quantidade_valida" CHECK ("item_da_venda"."quantidade" between 1 and 999),
	CONSTRAINT "item_da_venda_preco_valido" CHECK ("item_da_venda"."preco_unitario_em_centavos" between 0 and 100000000),
	CONSTRAINT "item_da_venda_custo_valido" CHECK ("item_da_venda"."custo_unitario_em_centavos" between 0 and 100000000)
);
--> statement-breakpoint
ALTER TABLE "item_da_venda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "movimento_da_venda" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"venda_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"data" date NOT NULL,
	"valor_em_centavos" integer NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"registrado_por" uuid NOT NULL,
	"registrado_por_nome" text NOT NULL,
	"removido_em" timestamp with time zone,
	"removido_por" uuid,
	"removido_por_nome" text,
	CONSTRAINT "movimento_da_venda_tipo_valido" CHECK ("movimento_da_venda"."tipo" in ('recebimento', 'estorno')),
	CONSTRAINT "movimento_da_venda_data_valida" CHECK ("movimento_da_venda"."data" >= '2000-01-01'::date),
	CONSTRAINT "movimento_da_venda_valor_valido" CHECK ("movimento_da_venda"."valor_em_centavos" between 1 and 100000000),
	CONSTRAINT "movimento_da_venda_remocao_coerente" CHECK (("movimento_da_venda"."removido_em" is null or "movimento_da_venda"."tipo" = 'recebimento')
        and ("movimento_da_venda"."removido_em" is null) = ("movimento_da_venda"."removido_por" is null)
        and ("movimento_da_venda"."removido_em" is null) = ("movimento_da_venda"."removido_por_nome" is null)),
	CONSTRAINT "movimento_da_venda_nomes_tamanho" CHECK (char_length("movimento_da_venda"."registrado_por_nome") <= 200 and char_length("movimento_da_venda"."removido_por_nome") <= 200)
);
--> statement-breakpoint
ALTER TABLE "movimento_da_venda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "produto" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"preco_em_centavos" integer NOT NULL,
	"custo_em_centavos" integer,
	"arquivado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "produto_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "produto_nome_tamanho" CHECK (char_length("produto"."nome") between 2 and 120),
	CONSTRAINT "produto_preco_valido" CHECK ("produto"."preco_em_centavos" between 0 and 100000000),
	CONSTRAINT "produto_custo_valido" CHECK ("produto"."custo_em_centavos" between 0 and 100000000)
);
--> statement-breakpoint
ALTER TABLE "produto" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "venda" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"data" date NOT NULL,
	"substitui_venda_id" uuid,
	"cancelada_em" timestamp with time zone,
	"motivo_do_cancelamento" text,
	"cancelada_por" uuid,
	"cancelada_por_nome" text,
	"criado_por" uuid NOT NULL,
	"criado_por_nome" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	CONSTRAINT "venda_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "venda_substitui_un" UNIQUE("substitui_venda_id"),
	CONSTRAINT "venda_data_valida" CHECK ("venda"."data" >= '2000-01-01'::date),
	CONSTRAINT "venda_nao_substitui_a_si" CHECK ("venda"."substitui_venda_id" <> "venda"."id"),
	CONSTRAINT "venda_motivo_valido" CHECK ("venda"."motivo_do_cancelamento" in ('erro_de_lancamento', 'devolucao', 'desistencia')),
	CONSTRAINT "venda_cancelamento_coerente" CHECK (("venda"."cancelada_em" is null) = ("venda"."motivo_do_cancelamento" is null)
        and ("venda"."cancelada_em" is null) = ("venda"."cancelada_por" is null)
        and ("venda"."cancelada_em" is null) = ("venda"."cancelada_por_nome" is null)),
	CONSTRAINT "venda_nomes_tamanho" CHECK (char_length("venda"."criado_por_nome") <= 200 and char_length("venda"."cancelada_por_nome") <= 200)
);
--> statement-breakpoint
ALTER TABLE "venda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "item_da_venda" ADD CONSTRAINT "item_da_venda_venda_fk" FOREIGN KEY ("unidade_id","venda_id") REFERENCES "public"."venda"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_da_venda" ADD CONSTRAINT "item_da_venda_produto_fk" FOREIGN KEY ("unidade_id","produto_id") REFERENCES "public"."produto"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimento_da_venda" ADD CONSTRAINT "movimento_da_venda_venda_fk" FOREIGN KEY ("unidade_id","venda_id") REFERENCES "public"."venda"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venda" ADD CONSTRAINT "venda_cliente_fk" FOREIGN KEY ("unidade_id","cliente_id") REFERENCES "public"."cliente"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venda" ADD CONSTRAINT "venda_substitui_fk" FOREIGN KEY ("unidade_id","substitui_venda_id") REFERENCES "public"."venda"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_da_venda_venda_idx" ON "item_da_venda" USING btree ("unidade_id","venda_id");--> statement-breakpoint
CREATE INDEX "movimento_da_venda_venda_idx" ON "movimento_da_venda" USING btree ("unidade_id","venda_id");--> statement-breakpoint
CREATE INDEX "movimento_da_venda_data_idx" ON "movimento_da_venda" USING btree ("unidade_id","data");--> statement-breakpoint
CREATE UNIQUE INDEX "produto_nome_un" ON "produto" USING btree ("unidade_id",lower("nome"));--> statement-breakpoint
CREATE INDEX "venda_data_idx" ON "venda" USING btree ("unidade_id","data");--> statement-breakpoint
CREATE INDEX "venda_cliente_idx" ON "venda" USING btree ("unidade_id","cliente_id","data");--> statement-breakpoint
CREATE POLICY "item_da_venda_isolamento_por_unidade" ON "item_da_venda" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "movimento_da_venda_isolamento_por_unidade" ON "movimento_da_venda" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "produto_isolamento_por_unidade" ON "produto" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "venda_isolamento_por_unidade" ON "venda" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);