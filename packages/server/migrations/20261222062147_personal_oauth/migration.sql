ALTER TABLE "calls"."calls" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "teams"."connection_approvals" ADD COLUMN "personal_client_id" text;--> statement-breakpoint
ALTER TABLE "teams"."connections" ADD COLUMN "owner_id" text;