CREATE TYPE "public"."answer_action" AS ENUM('approve', 'changes', 'choose', 'reply', 'comment');--> statement-breakpoint
CREATE TYPE "public"."answer_status" AS ENUM('pending', 'delivered', 'applied', 'refused');--> statement-breakpoint
CREATE TABLE "answer_challenge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"challenge" text NOT NULL,
	"user_id" text NOT NULL,
	"answer" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_slug" varchar(63) NOT NULL,
	"action" "answer_action" NOT NULL,
	"card" uuid,
	"rev" uuid,
	"key" varchar(20),
	"title" varchar(200) NOT NULL,
	"option" integer,
	"text" varchar(2000),
	"status" "answer_status" DEFAULT 'pending' NOT NULL,
	"handed_at" timestamp with time zone,
	"reason" varchar(20),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "card_photo" (
	"id" uuid PRIMARY KEY NOT NULL,
	"jpeg" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "answer_challenge" ADD CONSTRAINT "answer_challenge_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "answers_status_idx" ON "answers" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "answers_card_rev_idx" ON "answers" USING btree ("card","rev") WHERE "answers"."status" <> 'refused';