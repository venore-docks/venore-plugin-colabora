CREATE TABLE "colabora"."tv_screens" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"group_ids" jsonb NOT NULL,
	"owner_email" text NOT NULL,
	"owner_actor_id" text NOT NULL,
	"pin_salt" text NOT NULL,
	"pin_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pin_changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "colabora"."tv_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"screen_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "colabora"."tv_sessions" ADD CONSTRAINT "tv_sessions_screen_id_tv_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "colabora"."tv_screens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "col_tv_sessions_token_uidx" ON "colabora"."tv_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "col_tv_sessions_screen_idx" ON "colabora"."tv_sessions" USING btree ("screen_id");