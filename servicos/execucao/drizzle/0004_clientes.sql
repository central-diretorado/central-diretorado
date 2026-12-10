CREATE TABLE "cliente" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"telefone" text,
	"email" text,
	"tipo_de_pele" text,
	"necessidades" text[] DEFAULT '{}'::text[] NOT NULL,
	"interesses" text[] DEFAULT '{}'::text[] NOT NULL,
	"canal_preferido" text,
	"maioridade_confirmada_em" timestamp with time zone NOT NULL,
	"maioridade_confirmada_por" uuid NOT NULL,
	"arquivada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "cliente_unidade_id_id_un" UNIQUE("unidade_id","id"),
	CONSTRAINT "cliente_nome_tamanho" CHECK (char_length("cliente"."nome") between 2 and 120),
	CONSTRAINT "cliente_telefone_formato" CHECK ("cliente"."telefone" ~ '^\+?[0-9]{10,15}$'),
	CONSTRAINT "cliente_email_tamanho" CHECK (char_length("cliente"."email") <= 254),
	CONSTRAINT "cliente_tipo_de_pele_valido" CHECK ("cliente"."tipo_de_pele" in ('seca', 'normal', 'mista', 'oleosa')),
	CONSTRAINT "cliente_necessidades_validas" CHECK ("cliente"."necessidades" <@ array['hidratacao', 'oleosidade', 'cravos_e_poros', 'manchas', 'linhas_finas_e_firmeza', 'luminosidade', 'protecao_solar', 'area_dos_olhos']::text[]),
	CONSTRAINT "cliente_interesses_validos" CHECK ("cliente"."interesses" <@ array['cuidados_com_a_pele', 'maquiagem', 'fragrancias', 'corpo_e_banho', 'linha_masculina', 'kits_e_presentes']::text[]),
	CONSTRAINT "cliente_opcoes_tamanho" CHECK (cardinality("cliente"."necessidades") <= 8 and cardinality("cliente"."interesses") <= 6),
	CONSTRAINT "cliente_canal_preferido_valido" CHECK ("cliente"."canal_preferido" in ('whatsapp', 'ligacao', 'email', 'presencial'))
);
--> statement-breakpoint
ALTER TABLE "cliente" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "configuracao_de_clientes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"nome_da_consultora" text NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	CONSTRAINT "configuracao_de_clientes_unidade_un" UNIQUE("unidade_id"),
	CONSTRAINT "configuracao_de_clientes_nome_tamanho" CHECK (char_length("configuracao_de_clientes"."nome_da_consultora") between 2 and 120)
);
--> statement-breakpoint
ALTER TABLE "configuracao_de_clientes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "consentimento_de_ofertas" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"consente" boolean NOT NULL,
	"data" date NOT NULL,
	"canal" text NOT NULL,
	"texto" text,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"registrado_por" uuid NOT NULL,
	"registrado_por_nome" text NOT NULL,
	CONSTRAINT "consentimento_de_ofertas_canal_valido" CHECK ("consentimento_de_ofertas"."canal" in ('whatsapp', 'ligacao', 'email', 'presencial')),
	CONSTRAINT "consentimento_de_ofertas_texto_coerente" CHECK ("consentimento_de_ofertas"."consente" = ("consentimento_de_ofertas"."texto" is not null)),
	CONSTRAINT "consentimento_de_ofertas_texto_tamanho" CHECK (char_length("consentimento_de_ofertas"."texto") <= 1000),
	CONSTRAINT "consentimento_de_ofertas_data_valida" CHECK ("consentimento_de_ofertas"."data" >= '2000-01-01'::date),
	CONSTRAINT "consentimento_de_ofertas_registrado_por_nome_tamanho" CHECK (char_length("consentimento_de_ofertas"."registrado_por_nome") <= 200)
);
--> statement-breakpoint
ALTER TABLE "consentimento_de_ofertas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "consentimento_de_ofertas" ADD CONSTRAINT "consentimento_de_ofertas_cliente_fk" FOREIGN KEY ("unidade_id","cliente_id") REFERENCES "public"."cliente"("unidade_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cliente_nome_idx" ON "cliente" USING btree ("unidade_id","nome");--> statement-breakpoint
CREATE INDEX "consentimento_de_ofertas_cliente_idx" ON "consentimento_de_ofertas" USING btree ("unidade_id","cliente_id","registrado_em");--> statement-breakpoint
CREATE POLICY "cliente_isolamento_por_unidade" ON "cliente" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "configuracao_de_clientes_isolamento_por_unidade" ON "configuracao_de_clientes" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "consentimento_de_ofertas_isolamento_por_unidade" ON "consentimento_de_ofertas" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);