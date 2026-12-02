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
CREATE TABLE "tarefa" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"descricao" text,
	"prioridade" text DEFAULT 'media' NOT NULL,
	"estado" text DEFAULT 'pendente' NOT NULL,
	"prazo" date,
	"responsavel_id" uuid,
	"vinculo_tipo" text,
	"vinculo_id" uuid,
	"resultado" text,
	"concluida_em" date,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"atualizado_por" uuid,
	CONSTRAINT "tarefa_titulo_tamanho" CHECK (char_length("tarefa"."titulo") between 2 and 200),
	CONSTRAINT "tarefa_descricao_tamanho" CHECK (char_length("tarefa"."descricao") <= 2000),
	CONSTRAINT "tarefa_resultado_tamanho" CHECK (char_length("tarefa"."resultado") <= 2000),
	CONSTRAINT "tarefa_prioridade_valida" CHECK ("tarefa"."prioridade" in ('alta', 'media', 'baixa')),
	CONSTRAINT "tarefa_estado_valido" CHECK ("tarefa"."estado" in ('pendente', 'em_andamento', 'em_espera', 'concluida', 'cancelada')),
	CONSTRAINT "tarefa_vinculo_tipo_valido" CHECK ("tarefa"."vinculo_tipo" in ('consultora', 'potencial')),
	CONSTRAINT "tarefa_vinculo_completo" CHECK (("tarefa"."vinculo_tipo" is null) = ("tarefa"."vinculo_id" is null)),
	CONSTRAINT "tarefa_conclusao_consistente" CHECK (("tarefa"."estado" = 'concluida') = ("tarefa"."concluida_em" is not null)),
	CONSTRAINT "tarefa_resultado_so_na_conclusao" CHECK ("tarefa"."resultado" is null or "tarefa"."estado" = 'concluida')
);
--> statement-breakpoint
ALTER TABLE "tarefa" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "registro_auditoria_busca_idx" ON "registro_auditoria" USING btree ("unidade_id","tabela","registro_id","ocorrido_em");--> statement-breakpoint
CREATE INDEX "tarefa_lista_idx" ON "tarefa" USING btree ("unidade_id","estado","prazo");--> statement-breakpoint
CREATE INDEX "tarefa_responsavel_idx" ON "tarefa" USING btree ("unidade_id","responsavel_id");--> statement-breakpoint
CREATE INDEX "tarefa_vinculo_idx" ON "tarefa" USING btree ("unidade_id","vinculo_tipo","vinculo_id");--> statement-breakpoint
CREATE POLICY "registro_auditoria_isolamento_por_unidade" ON "registro_auditoria" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tarefa_isolamento_por_unidade" ON "tarefa" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);