ALTER TABLE "catalog"."bulk_batch" DROP CONSTRAINT "bulk_batch_mode_check";--> statement-breakpoint
ALTER TABLE "catalog"."bulk_batch" ADD CONSTRAINT "bulk_batch_mode_check" CHECK ("catalog"."bulk_batch"."mode" in ('create', 'bulk-action'));
