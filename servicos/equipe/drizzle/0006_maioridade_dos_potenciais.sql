ALTER TABLE "potencial" ADD COLUMN "maioridade_confirmada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "potencial" ADD COLUMN "maioridade_confirmada_por" uuid;--> statement-breakpoint
ALTER TABLE "potencial" ADD CONSTRAINT "potencial_maioridade_consistente" CHECK (("potencial"."maioridade_confirmada_em" is null) = ("potencial"."maioridade_confirmada_por" is null));