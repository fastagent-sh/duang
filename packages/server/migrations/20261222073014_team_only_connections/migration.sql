-- Never turn private history or grants into shared data. Stop for explicit
-- disposition if any exist. Hold the locks through the column drops.
LOCK TABLE "teams"."connections", "teams"."connection_approvals", "calls"."calls" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "teams"."connections" WHERE "owner_id" IS NOT NULL)
     OR EXISTS (SELECT 1 FROM "calls"."calls" WHERE "owner_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'Resolve member-scoped connections and call history before switching to team-only access';
  END IF;
END $$;--> statement-breakpoint
DELETE FROM "teams"."connection_approvals" WHERE "personal_client_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "calls"."calls" DROP COLUMN "owner_id";--> statement-breakpoint
ALTER TABLE "teams"."connection_approvals" DROP COLUMN "personal_client_id";--> statement-breakpoint
ALTER TABLE "teams"."connections" DROP COLUMN "owner_id";