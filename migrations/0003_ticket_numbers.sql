CREATE TABLE "colabora"."ticket_numbers" (
	"number" text PRIMARY KEY NOT NULL,
	"ticket_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
