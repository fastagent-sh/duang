CREATE TABLE "teams"."team_oauth_apps" (
	"team_id" text,
	"app" text,
	"client_id" text NOT NULL,
	"iv" bytea NOT NULL,
	"ciphertext" bytea NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_oauth_apps_pkey" PRIMARY KEY("team_id","app")
);
--> statement-breakpoint
ALTER TABLE "teams"."team_oauth_apps" ADD CONSTRAINT "team_oauth_apps_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;