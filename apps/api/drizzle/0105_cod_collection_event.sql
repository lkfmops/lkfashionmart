-- COD collection ledger: append-only staff record of each money event as
-- cash moves from the customer to LKFM's bank account (delivered /
-- collected / remitted / bank_received / discrepancy). order_id is nullable
-- for batch remittances and bank credits anchored by consignment_ref;
-- idempotency_key is unique so a retried submission never records the same
-- money twice. Recording an event does not change any Order status or
-- amount, and no figure is derived: amounts are exactly what staff recorded.
-- NOTE (migration-number conflict risk): this is 0105, the next number after
-- 0104 on main at branch time. If another branch lands its own 0105 first,
-- renumber this migration, its journal entry, and its snapshot before merge.
CREATE TABLE "orders"."cod_collection_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"state" text NOT NULL,
	"amount_bdt" bigint NOT NULL,
	"order_id" uuid,
	"consignment_ref" text,
	"idempotency_key" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cod_collection_event_state_check" CHECK ("orders"."cod_collection_event"."state" in ('delivered', 'collected', 'remitted', 'bank_received', 'discrepancy')),
	CONSTRAINT "cod_collection_event_amount_check" CHECK ("orders"."cod_collection_event"."amount_bdt" between 0 and 9007199254740991),
	CONSTRAINT "cod_collection_event_anchor_check" CHECK ("orders"."cod_collection_event"."order_id" is not null or "orders"."cod_collection_event"."consignment_ref" is not null),
	CONSTRAINT "cod_collection_event_consignment_ref_check" CHECK ("orders"."cod_collection_event"."consignment_ref" is null or ("orders"."cod_collection_event"."consignment_ref" = btrim("orders"."cod_collection_event"."consignment_ref") and length("orders"."cod_collection_event"."consignment_ref") between 1 and 160)),
	CONSTRAINT "cod_collection_event_note_check" CHECK (("orders"."cod_collection_event"."note" is null or ("orders"."cod_collection_event"."note" = btrim("orders"."cod_collection_event"."note") and length("orders"."cod_collection_event"."note") between 3 and 500)) and ("orders"."cod_collection_event"."state" <> 'discrepancy' or "orders"."cod_collection_event"."note" is not null))
);
--> statement-breakpoint
ALTER TABLE "orders"."cod_collection_event" ADD CONSTRAINT "cod_collection_event_order_id_order_header_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"."order_header"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders"."cod_collection_event" ADD CONSTRAINT "cod_collection_event_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "identity"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cod_collection_event_idempotency_uidx" ON "orders"."cod_collection_event" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "cod_collection_event_occurred_idx" ON "orders"."cod_collection_event" USING btree ("occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "cod_collection_event_order_idx" ON "orders"."cod_collection_event" USING btree ("order_id","occurred_at") WHERE "orders"."cod_collection_event"."order_id" is not null;--> statement-breakpoint
CREATE INDEX "cod_collection_event_consignment_idx" ON "orders"."cod_collection_event" USING btree ("consignment_ref","occurred_at") WHERE "orders"."cod_collection_event"."consignment_ref" is not null;--> statement-breakpoint
CREATE INDEX "cod_collection_event_state_idx" ON "orders"."cod_collection_event" USING btree ("state","occurred_at" DESC NULLS LAST);