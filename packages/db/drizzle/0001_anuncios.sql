CREATE TYPE "public"."posicao_anuncio" AS ENUM('lateral', 'faixa');--> statement-breakpoint
CREATE TABLE "anuncios" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" varchar(80) NOT NULL,
	"anunciante" text NOT NULL,
	"texto" text NOT NULL,
	"imagem_url" text NOT NULL,
	"largura" integer NOT NULL,
	"altura" integer NOT NULL,
	"link" text,
	"posicao" "posicao_anuncio" NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anuncios_slug_unique" UNIQUE("slug")
);
