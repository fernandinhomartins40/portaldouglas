CREATE TYPE "public"."metodo_cobranca" AS ENUM('pix_manual', 'asaas');--> statement-breakpoint
CREATE TYPE "public"."status_cobranca" AS ENUM('pendente', 'paga', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."tipo_anuncio" AS ENUM('comercial', 'institucional');--> statement-breakpoint
CREATE TABLE "anunciantes" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"contato" text DEFAULT '' NOT NULL,
	"whatsapp" varchar(20),
	"documento" varchar(14),
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anunciantes_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "anuncio_cobrancas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anuncio_id" integer NOT NULL,
	"metodo" "metodo_cobranca" DEFAULT 'pix_manual' NOT NULL,
	"txid" varchar(25) NOT NULL,
	"asaas_payment_id" text,
	"valor_centavos" integer NOT NULL,
	"inicio" timestamp (3) with time zone NOT NULL,
	"fim" timestamp (3) with time zone NOT NULL,
	"status" "status_cobranca" DEFAULT 'pendente' NOT NULL,
	"pix_copia_e_cola" text NOT NULL,
	"paga_em" timestamp (3) with time zone,
	"observacao" text DEFAULT '' NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anuncio_contagens" (
	"anuncio_id" integer NOT NULL,
	"dia" date NOT NULL,
	"visualizacoes" integer DEFAULT 0 NOT NULL,
	"cliques" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "anuncio_contagens_anuncio_id_dia_pk" PRIMARY KEY("anuncio_id","dia")
);
--> statement-breakpoint
CREATE TABLE "asaas_eventos" (
	"id" text PRIMARY KEY NOT NULL,
	"evento" text NOT NULL,
	"resultado" text,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuracao_pix" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"chave" text NOT NULL,
	"nome" text NOT NULL,
	"cidade" text NOT NULL,
	"atualizado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "periodos_eleitorais" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"inicio" date NOT NULL,
	"fim" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "anuncios" ADD COLUMN "anunciante_id" integer;--> statement-breakpoint
ALTER TABLE "anuncios" ADD COLUMN "whatsapp" varchar(20);--> statement-breakpoint
ALTER TABLE "anuncios" ADD COLUMN "tipo" "tipo_anuncio" DEFAULT 'comercial' NOT NULL;--> statement-breakpoint
ALTER TABLE "anuncios" ADD COLUMN "cidades" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "anuncios" ADD COLUMN "editorias" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "anuncios" ADD COLUMN "inicio" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "anuncios" ADD COLUMN "fim" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "materias" ADD COLUMN "falecimento" jsonb;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "dois_fatores_em" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_segredo" text;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_ativado_em" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_ultimo_passo" integer;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_recuperacao" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "anuncio_cobrancas" ADD CONSTRAINT "anuncio_cobrancas_anuncio_id_anuncios_id_fk" FOREIGN KEY ("anuncio_id") REFERENCES "public"."anuncios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anuncio_contagens" ADD CONSTRAINT "anuncio_contagens_anuncio_id_anuncios_id_fk" FOREIGN KEY ("anuncio_id") REFERENCES "public"."anuncios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "anuncio_cobrancas_asaas_uq" ON "anuncio_cobrancas" USING btree ("asaas_payment_id");--> statement-breakpoint
CREATE INDEX "anuncio_cobrancas_anuncio_idx" ON "anuncio_cobrancas" USING btree ("anuncio_id");--> statement-breakpoint
ALTER TABLE "anuncios" ADD CONSTRAINT "anuncios_anunciante_id_anunciantes_id_fk" FOREIGN KEY ("anunciante_id") REFERENCES "public"."anunciantes"("id") ON DELETE restrict ON UPDATE no action;