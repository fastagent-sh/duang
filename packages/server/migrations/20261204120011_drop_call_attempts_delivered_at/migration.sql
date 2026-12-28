DROP INDEX "calls"."call_attempts_undelivered_idx";--> statement-breakpoint
ALTER TABLE "calls"."call_attempts" DROP COLUMN "delivered_at";