CREATE TABLE "pedido_de_titular" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"protocolo" text NOT NULL,
	"tipo" text NOT NULL,
	"consultora_id" uuid,
	"potencial_id" uuid,
	"cliente_id" uuid,
	"conta_id" uuid,
	"situacao" text NOT NULL,
	"recebido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"prazo_em" date NOT NULL,
	"registrado_por" uuid NOT NULL,
	"respondido_em" date,
	"respondido_por" uuid,
	CONSTRAINT "pedido_de_titular_protocolo_un" UNIQUE("protocolo"),
	CONSTRAINT "pedido_de_titular_tipo_valido" CHECK ("pedido_de_titular"."tipo" in ('acesso', 'eliminacao', 'oposicao')),
	CONSTRAINT "pedido_de_titular_situacao_valida" CHECK ("pedido_de_titular"."situacao" in ('em_andamento', 'pronto', 'respondido')),
	CONSTRAINT "pedido_de_titular_com_pessoa" CHECK (num_nonnulls("pedido_de_titular"."consultora_id", "pedido_de_titular"."potencial_id", "pedido_de_titular"."cliente_id", "pedido_de_titular"."conta_id") > 0),
	CONSTRAINT "pedido_de_titular_resposta_completa" CHECK (("pedido_de_titular"."respondido_em" is null) = ("pedido_de_titular"."respondido_por" is null))
);
--> statement-breakpoint
ALTER TABLE "pedido_de_titular" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "registro_de_acesso" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"pedido_id" uuid NOT NULL,
	"conta_id" uuid NOT NULL,
	"endereco_ip" text,
	"inicio" timestamp with time zone NOT NULL,
	"ultima_atividade" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone NOT NULL,
	"copiado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "registro_de_acesso" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "registro_de_acesso" ADD CONSTRAINT "registro_de_acesso_pedido_id_pedido_de_titular_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedido_de_titular"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pedido_de_titular_unidade_recebido_idx" ON "pedido_de_titular" USING btree ("unidade_id","recebido_em" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "registro_de_acesso_unidade_fim_idx" ON "registro_de_acesso" USING btree ("unidade_id","fim");--> statement-breakpoint
CREATE POLICY "pedido_de_titular_isolamento_por_unidade" ON "pedido_de_titular" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "registro_de_acesso_isolamento_por_unidade" ON "registro_de_acesso" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);