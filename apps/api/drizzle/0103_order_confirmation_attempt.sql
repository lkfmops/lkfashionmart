-- COD confirmation attempt ledger: append-only staff record of each attempt
-- to confirm an Order (channel, outcome, reason, next attempt). Recording
-- an attempt does not change Order status and does not message the customer.
-- NOTE (migration-number conflict risk): this is 0103, the next number after
-- 0102 on main at branch time. If another branch lands its own 0103 first,
-- renumber this migration, its journal entry, and its snapshot before merge.
-- The whatsapp schema drops drizzle-kit proposed were removed by hand: that
-- schema is outside drizzle.config schemaFilter but is live (migration 0093)
-- and must not be dropped; the 0103 snapshot keeps its tables unchanged.
CREATE TABLE "orders"."order_confirmation_attempt" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text NOT NULL,
	"channel" text NOT NULL,
	"outcome" text NOT NULL,
	"reason" text,
	"next_attempt_at" timestamp with time zone,
	CONSTRAINT "order_confirmation_attempt_channel_check" CHECK ("orders"."order_confirmation_attempt"."channel" in ('call', 'whatsapp', 'messenger', 'other')),
	CONSTRAINT "order_confirmation_attempt_outcome_check" CHECK ("orders"."order_confirmation_attempt"."outcome" in ('no_answer', 'confirmed', 'hold', 'cancelled', 'callback')),
	CONSTRAINT "order_confirmation_attempt_reason_check" CHECK (("orders"."order_confirmation_attempt"."reason" is null or ("orders"."order_confirmation_attempt"."reason" = btrim("orders"."order_confirmation_attempt"."reason") and length("orders"."order_confirmation_attempt"."reason") between 3 and 500)) and ("orders"."order_confirmation_attempt"."outcome" not in ('no_answer', 'hold', 'cancelled') or "orders"."order_confirmation_attempt"."reason" is not null)),
	CONSTRAINT "order_confirmation_attempt_next_check" CHECK (("orders"."order_confirmation_attempt"."next_attempt_at" is null or "orders"."order_confirmation_attempt"."next_attempt_at" > "orders"."order_confirmation_attempt"."attempted_at") and ("orders"."order_confirmation_attempt"."outcome" <> 'callback' or "orders"."order_confirmation_attempt"."next_attempt_at" is not null) and ("orders"."order_confirmation_attempt"."outcome" not in ('confirmed', 'cancelled') or "orders"."order_confirmation_attempt"."next_attempt_at" is null))
);
--> statement-breakpoint
ALTER TABLE "orders"."order_confirmation_attempt" ADD CONSTRAINT "order_confirmation_attempt_order_id_order_header_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"."order_header"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders"."order_confirmation_attempt" ADD CONSTRAINT "order_confirmation_attempt_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "identity"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_confirmation_attempt_order_idx" ON "orders"."order_confirmation_attempt" USING btree ("order_id","attempted_at","id");--> statement-breakpoint
CREATE INDEX "order_confirmation_attempt_next_idx" ON "orders"."order_confirmation_attempt" USING btree ("next_attempt_at","order_id") WHERE "orders"."order_confirmation_attempt"."next_attempt_at" is not null;
