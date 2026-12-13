CREATE TYPE "public"."origem_materia" AS ENUM('blogger', 'redacao', 'assessoria', 'leitor');--> statement-breakpoint
CREATE TYPE "public"."papel" AS ENUM('dono', 'editor', 'assessoria', 'anunciante', 'leitor');--> statement-breakpoint
CREATE TYPE "public"."status_materia" AS ENUM('rascunho', 'revisao', 'agendada', 'publicada');--> statement-breakpoint
CREATE TYPE "public"."tipo_midia" AS ENUM('imagem', 'video', 'audio', 'documento');--> statement-breakpoint
CREATE TABLE "cidades" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" varchar(80) NOT NULL,
	"nome" text NOT NULL,
	"uf" varchar(2) NOT NULL,
	CONSTRAINT "cidades_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "editorias" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" varchar(80) NOT NULL,
	"nome" text NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "editorias_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "materias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"url_path" text NOT NULL,
	"blogger_id" text,
	"blogger_url" text,
	"titulo" text NOT NULL,
	"resumo" text DEFAULT '' NOT NULL,
	"corpo_html" text DEFAULT '' NOT NULL,
	"capa_url" text,
	"cidade_id" integer,
	"editoria_id" integer NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"plantao" boolean DEFAULT false NOT NULL,
	"patrocinada" boolean DEFAULT false NOT NULL,
	"status" "status_materia" DEFAULT 'rascunho' NOT NULL,
	"publicada_em" timestamp (3) with time zone,
	"atualizada_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"autor_id" uuid,
	"origem" "origem_materia" DEFAULT 'redacao' NOT NULL,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "midias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"materia_id" uuid,
	"tipo" "tipo_midia" DEFAULT 'imagem' NOT NULL,
	"url" text NOT NULL,
	"origem_url" text,
	"legenda" text,
	"credito" text,
	"largura" integer,
	"altura" integer,
	"ordem" integer DEFAULT 0 NOT NULL,
	"enviado_por" uuid,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expira_em" timestamp (3) with time zone NOT NULL,
	"ultimo_uso_em" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"ip" text,
	"user_agent" text,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"senha_hash" text,
	"papel" "papel" DEFAULT 'leitor' NOT NULL,
	"desativado_em" timestamp (3) with time zone,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "materias" ADD CONSTRAINT "materias_cidade_id_cidades_id_fk" FOREIGN KEY ("cidade_id") REFERENCES "public"."cidades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materias" ADD CONSTRAINT "materias_editoria_id_editorias_id_fk" FOREIGN KEY ("editoria_id") REFERENCES "public"."editorias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materias" ADD CONSTRAINT "materias_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "midias" ADD CONSTRAINT "midias_materia_id_materias_id_fk" FOREIGN KEY ("materia_id") REFERENCES "public"."materias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "midias" ADD CONSTRAINT "midias_enviado_por_usuarios_id_fk" FOREIGN KEY ("enviado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "materias_url_path_uq" ON "materias" USING btree ("url_path");--> statement-breakpoint
CREATE UNIQUE INDEX "materias_blogger_id_uq" ON "materias" USING btree ("blogger_id");--> statement-breakpoint
CREATE INDEX "materias_publicadas_idx" ON "materias" USING btree ("status","publicada_em" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "materias_cidade_idx" ON "materias" USING btree ("cidade_id","publicada_em" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "materias_editoria_idx" ON "materias" USING btree ("editoria_id","publicada_em" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "materias_tags_idx" ON "materias" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "midias_materia_idx" ON "midias" USING btree ("materia_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessoes_token_hash_uq" ON "sessoes" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "sessoes_usuario_idx" ON "sessoes" USING btree ("usuario_id");--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_email_uq" ON "usuarios" USING btree ("email");