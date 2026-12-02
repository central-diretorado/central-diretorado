CREATE TABLE "interacao_potencial" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"potencial_id" uuid NOT NULL,
	"ocorrido_em" date NOT NULL,
	"canal" text NOT NULL,
	"resposta" text,
	"interesse" text,
	"etapa_nova" text,
	"proxima_acao" text,
	"proximo_contato_em" date,
	"registrada_por" uuid,
	"registrada_por_nome" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interacao_potencial_canal_valido" CHECK ("interacao_potencial"."canal" in ('whatsapp', 'telefone', 'presencial', 'redes_sociais', 'email', 'outro')),
	CONSTRAINT "interacao_potencial_interesse_valido" CHECK ("interacao_potencial"."interesse" in ('alto', 'medio', 'baixo', 'nenhum')),
	CONSTRAINT "interacao_potencial_etapa_valida" CHECK ("interacao_potencial"."etapa_nova" in ('novo_contato', 'abordado', 'interessado', 'apresentacao', 'follow_up', 'arquivado')),
	CONSTRAINT "interacao_potencial_resposta_tamanho" CHECK (char_length("interacao_potencial"."resposta") <= 500),
	CONSTRAINT "interacao_potencial_proxima_acao_tamanho" CHECK (char_length("interacao_potencial"."proxima_acao") <= 200)
);
--> statement-breakpoint
ALTER TABLE "interacao_potencial" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "potencial" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"telefone" text,
	"email" text,
	"etapa" text DEFAULT 'novo_contato' NOT NULL,
	"proxima_acao" text,
	"proximo_contato_em" date,
	"ultimo_contato_em" date,
	"iniciadora_id" uuid,
	"consultora_id" uuid,
	"convertido_em" timestamp with time zone,
	"observacoes" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "potencial_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "potencial_nome_tamanho" CHECK (char_length("potencial"."nome") between 2 and 120),
	CONSTRAINT "potencial_etapa_valida" CHECK ("potencial"."etapa" in ('novo_contato', 'abordado', 'interessado', 'apresentacao', 'follow_up', 'inicio', 'arquivado')),
	CONSTRAINT "potencial_conversao_consistente" CHECK (("potencial"."etapa" = 'inicio') = ("potencial"."consultora_id" is not null and "potencial"."convertido_em" is not null)),
	CONSTRAINT "potencial_proxima_acao_tamanho" CHECK (char_length("potencial"."proxima_acao") <= 200),
	CONSTRAINT "potencial_observacoes_tamanho" CHECK (char_length("potencial"."observacoes") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "potencial" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "interacao_potencial" ADD CONSTRAINT "interacao_potencial_potencial_fk" FOREIGN KEY ("unidade_id","potencial_id") REFERENCES "public"."potencial"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "potencial" ADD CONSTRAINT "potencial_iniciadora_fk" FOREIGN KEY ("unidade_id","iniciadora_id") REFERENCES "public"."consultora"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "potencial" ADD CONSTRAINT "potencial_consultora_fk" FOREIGN KEY ("unidade_id","consultora_id") REFERENCES "public"."consultora"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "interacao_potencial_historico_idx" ON "interacao_potencial" USING btree ("unidade_id","potencial_id","ocorrido_em");--> statement-breakpoint
CREATE INDEX "interacao_potencial_dia_idx" ON "interacao_potencial" USING btree ("unidade_id","ocorrido_em");--> statement-breakpoint
CREATE UNIQUE INDEX "potencial_consultora_un" ON "potencial" USING btree ("unidade_id","consultora_id") WHERE "potencial"."consultora_id" is not null;--> statement-breakpoint
CREATE INDEX "potencial_funil_idx" ON "potencial" USING btree ("unidade_id","etapa","proximo_contato_em");--> statement-breakpoint
CREATE INDEX "potencial_unidade_nome_idx" ON "potencial" USING btree ("unidade_id","nome");--> statement-breakpoint
CREATE POLICY "interacao_potencial_isolamento_por_unidade" ON "interacao_potencial" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "potencial_isolamento_por_unidade" ON "potencial" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);