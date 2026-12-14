ALTER TABLE "materias" ADD COLUMN "falecimento" jsonb;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "dois_fatores_em" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_segredo" text;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_ativado_em" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_ultimo_passo" integer;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_recuperacao" text[] DEFAULT '{}'::text[] NOT NULL;