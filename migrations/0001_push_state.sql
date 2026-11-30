CREATE TABLE "colabora"."push_state" (
	"ticket_id" integer PRIMARY KEY NOT NULL,
	"state_name" text,
	"owner_id" integer,
	"last_article_id" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
