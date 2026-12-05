CREATE TABLE "acompanhamento_reativacao" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"consultora_id" uuid NOT NULL,
	"etapa" text DEFAULT 'contato' NOT NULL,
	"situacao" text DEFAULT 'em_andamento' NOT NULL,
	"proxima_acao" text,
	"proximo_contato_em" date,
	"ultimo_contato_em" date,
	"observacoes" text,
	"iniciado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"reativada_em" timestamp with time zone,
	"status_confirmado" text,
	"encerrada_em" timestamp with time zone,
	"motivo_do_encerramento" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "acompanhamento_reativacao_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "acompanhamento_reativacao_etapa_valida" CHECK ("acompanhamento_reativacao"."etapa" in ('contato', 'retorno', 'orientacao_de_pedido', 'treinamento', 'acompanhamento')),
	CONSTRAINT "acompanhamento_reativacao_situacao_valida" CHECK ("acompanhamento_reativacao"."situacao" in ('em_andamento', 'reativada', 'encerrada')),
	CONSTRAINT "acompanhamento_reativacao_reativada_consistente" CHECK (("acompanhamento_reativacao"."situacao" = 'reativada') = ("acompanhamento_reativacao"."reativada_em" is not null and "acompanhamento_reativacao"."status_confirmado" is not null)),
	CONSTRAINT "acompanhamento_reativacao_encerrada_consistente" CHECK (("acompanhamento_reativacao"."situacao" = 'encerrada') = ("acompanhamento_reativacao"."encerrada_em" is not null and "acompanhamento_reativacao"."motivo_do_encerramento" is not null)),
	CONSTRAINT "acompanhamento_reativacao_status_formato" CHECK ("acompanhamento_reativacao"."status_confirmado" ~ '^[A-Z0-9]{1,10}$'),
	CONSTRAINT "acompanhamento_reativacao_proxima_acao_tamanho" CHECK (char_length("acompanhamento_reativacao"."proxima_acao") <= 200),
	CONSTRAINT "acompanhamento_reativacao_observacoes_tamanho" CHECK (char_length("acompanhamento_reativacao"."observacoes") <= 2000),
	CONSTRAINT "acompanhamento_reativacao_motivo_tamanho" CHECK (char_length("acompanhamento_reativacao"."motivo_do_encerramento") between 3 and 500)
);
--> statement-breakpoint
ALTER TABLE "acompanhamento_reativacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "configuracao_reativacao" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"status_elegiveis" text[] DEFAULT '{}'::text[] NOT NULL,
	"status_ativos" text[] DEFAULT '{}'::text[] NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	CONSTRAINT "configuracao_reativacao_unidade_un" UNIQUE("unidade_id"),
	CONSTRAINT "configuracao_reativacao_listas_disjuntas" CHECK (not ("configuracao_reativacao"."status_elegiveis" && "configuracao_reativacao"."status_ativos")),
	CONSTRAINT "configuracao_reativacao_tamanho" CHECK (cardinality("configuracao_reativacao"."status_elegiveis") <= 20 and cardinality("configuracao_reativacao"."status_ativos") <= 20)
);
--> statement-breakpoint
ALTER TABLE "configuracao_reativacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "interacao_reativacao" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"acompanhamento_id" uuid NOT NULL,
	"ocorrido_em" date NOT NULL,
	"canal" text NOT NULL,
	"resultado" text,
	"resposta" text,
	"etapa_nova" text,
	"proxima_acao" text,
	"proximo_contato_em" date,
	"registrada_por" uuid,
	"registrada_por_nome" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interacao_reativacao_canal_valido" CHECK ("interacao_reativacao"."canal" in ('whatsapp', 'telefone', 'presencial', 'redes_sociais', 'email', 'outro')),
	CONSTRAINT "interacao_reativacao_resultado_valido" CHECK ("interacao_reativacao"."resultado" in ('sem_retorno', 'retornou', 'pedido_confirmado', 'sem_interesse')),
	CONSTRAINT "interacao_reativacao_etapa_valida" CHECK ("interacao_reativacao"."etapa_nova" in ('contato', 'retorno', 'orientacao_de_pedido', 'treinamento', 'acompanhamento')),
	CONSTRAINT "interacao_reativacao_resposta_tamanho" CHECK (char_length("interacao_reativacao"."resposta") <= 500),
	CONSTRAINT "interacao_reativacao_proxima_acao_tamanho" CHECK (char_length("interacao_reativacao"."proxima_acao") <= 200)
);
--> statement-breakpoint
ALTER TABLE "interacao_reativacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "acompanhamento_reativacao" ADD CONSTRAINT "acompanhamento_reativacao_consultora_fk" FOREIGN KEY ("unidade_id","consultora_id") REFERENCES "public"."consultora"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interacao_reativacao" ADD CONSTRAINT "interacao_reativacao_acompanhamento_fk" FOREIGN KEY ("unidade_id","acompanhamento_id") REFERENCES "public"."acompanhamento_reativacao"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "acompanhamento_reativacao_em_andamento_un" ON "acompanhamento_reativacao" USING btree ("unidade_id","consultora_id") WHERE "acompanhamento_reativacao"."situacao" = 'em_andamento';--> statement-breakpoint
CREATE INDEX "acompanhamento_reativacao_lista_idx" ON "acompanhamento_reativacao" USING btree ("unidade_id","situacao","proximo_contato_em");--> statement-breakpoint
CREATE INDEX "acompanhamento_reativacao_consultora_idx" ON "acompanhamento_reativacao" USING btree ("unidade_id","consultora_id");--> statement-breakpoint
CREATE INDEX "acompanhamento_reativacao_reativada_idx" ON "acompanhamento_reativacao" USING btree ("unidade_id","reativada_em");--> statement-breakpoint
CREATE INDEX "interacao_reativacao_historico_idx" ON "interacao_reativacao" USING btree ("unidade_id","acompanhamento_id","ocorrido_em");--> statement-breakpoint
CREATE POLICY "acompanhamento_reativacao_isolamento_por_unidade" ON "acompanhamento_reativacao" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "configuracao_reativacao_isolamento_por_unidade" ON "configuracao_reativacao" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "interacao_reativacao_isolamento_por_unidade" ON "interacao_reativacao" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);