CREATE TYPE "public"."idea_source" AS ENUM('screen', 'mcp');--> statement-breakpoint
CREATE TYPE "public"."idea_status" AS ENUM('pending', 'delivered', 'accepted', 'discarded');--> statement-breakpoint
CREATE TABLE "activity" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_slug" varchar(63) NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"kind" varchar(40) NOT NULL,
	"line" varchar(200) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ideas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_slug" varchar(63) NOT NULL,
	"text" varchar(2000) NOT NULL,
	"source" "idea_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "idea_status" DEFAULT 'pending' NOT NULL,
	"plania_key" varchar(20),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"slug" varchar(63) PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"headline" varchar(200) NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"data" jsonb NOT NULL,
	"snapshot_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_request_ts" text,
	"last_ok" boolean DEFAULT false NOT NULL,
	"plania_version" varchar(40),
	"schema_version" integer,
	"totals" jsonb,
	"headline" jsonb,
	"counts" jsonb
);
--> statement-breakpoint
CREATE INDEX "activity_at_idx" ON "activity" USING btree ("at");--> statement-breakpoint
CREATE INDEX "ideas_status_idx" ON "ideas" USING btree ("status");