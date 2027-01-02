CREATE TABLE "orders"."order_return" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"outcome" text,
	"items" jsonb NOT NULL,
	"consignment_ref" text,
	"reason" text NOT NULL,
	"condition_note" text,
	"received_by" text NOT NULL,
	"inspected_by" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"inspected_at" timestamp with time zone,
	CONSTRAINT "order_return_status_check" CHECK ("orders"."order_return"."status" in ('received', 'inspected', 'closed')),
	CONSTRAINT "order_return_outcome_check" CHECK (("orders"."order_return"."status" = 'received' and "orders"."order_return"."outcome" is null and "orders"."order_return"."inspected_at" is null) or ("orders"."order_return"."status" in ('inspected', 'closed') and "orders"."order_return"."outcome" in ('restockable', 'refund_only', 'exchange', 'rejected') and "orders"."order_return"."inspected_at" is not null and "orders"."order_return"."condition_note" is not null))
);
--> statement-breakpoint
ALTER TABLE "orders"."order_payment" ADD COLUMN "refund_kind" text;--> statement-breakpoint
ALTER TABLE "orders"."order_payment" ADD COLUMN "correction_reason" text;--> statement-breakpoint
ALTER TABLE "orders"."order_return" ADD CONSTRAINT "order_return_order_id_order_header_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"."order_header"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders"."order_return" ADD CONSTRAINT "order_return_received_by_user_id_fk" FOREIGN KEY ("received_by") REFERENCES "identity"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders"."order_return" ADD CONSTRAINT "order_return_inspected_by_user_id_fk" FOREIGN KEY ("inspected_by") REFERENCES "identity"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_return_order_idx" ON "orders"."order_return" USING btree ("order_id","received_at");--> statement-breakpoint
ALTER TABLE "orders"."order_payment" ADD CONSTRAINT "order_payment_refund_kind_check" CHECK (("orders"."order_payment"."refund_kind" is null and "orders"."order_payment"."correction_reason" is null) or ("orders"."order_payment"."refund_kind" = 'returned_goods' and "orders"."order_payment"."correction_reason" is null) or ("orders"."order_payment"."refund_kind" = 'money_correction' and "orders"."order_payment"."correction_reason" is not null and length(btrim("orders"."order_payment"."correction_reason")) between 3 and 500));