CREATE TABLE "colabora"."report_viewers" (
	"actor_id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
