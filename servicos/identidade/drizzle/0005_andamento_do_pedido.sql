CREATE TABLE "andamento_do_pedido" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"pedido_id" uuid NOT NULL,
	"servico" text NOT NULL,
	"concluido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"anonimizados" integer NOT NULL,
	"apagados" integer NOT NULL,
	CONSTRAINT "andamento_do_pedido_servico_un" UNIQUE("pedido_id","servico"),
	CONSTRAINT "andamento_do_pedido_servico_valido" CHECK ("andamento_do_pedido"."servico" in ('identidade', 'equipe', 'execucao', 'desenvolvimento')),
	CONSTRAINT "andamento_do_pedido_contagens_validas" CHECK ("andamento_do_pedido"."anonimizados" >= 0 and "andamento_do_pedido"."apagados" >= 0)
);
--> statement-breakpoint
ALTER TABLE "andamento_do_pedido" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "andamento_do_pedido" ADD CONSTRAINT "andamento_do_pedido_pedido_id_pedido_de_titular_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedido_de_titular"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "andamento_do_pedido_isolamento_por_unidade" ON "andamento_do_pedido" AS PERMISSIVE FOR ALL TO public USING (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid) WITH CHECK (unidade_id = nullif(current_setting('app.unidade_id', true), '')::uuid);--> statement-breakpoint

-- Escrito à mão (o drizzle-kit não gera FORCE nem permissões). Andamento dos pedidos de titulares (ADR 0032): RLS
-- forçado, e a aplicação só lê e insere. Uma conclusão não muda depois: sem UPDATE nem DELETE.
ALTER TABLE "andamento_do_pedido" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT ON "andamento_do_pedido" TO identidade_app;
