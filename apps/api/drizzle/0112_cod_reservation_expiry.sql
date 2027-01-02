CREATE TABLE "orders"."cod_reservation_policy" (
	"id" text PRIMARY KEY NOT NULL,
	"enabled" integer DEFAULT 1 NOT NULL,
	"pending_hours" integer DEFAULT 72 NOT NULL,
	"no_answer_hours" integer DEFAULT 120 NOT NULL,
	"on_hold_hours" integer DEFAULT 168 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "cod_reservation_policy_singleton_check" CHECK ("orders"."cod_reservation_policy"."id" = 'default'),
	CONSTRAINT "cod_reservation_policy_values_check" CHECK ("orders"."cod_reservation_policy"."enabled" in (0, 1) and "orders"."cod_reservation_policy"."pending_hours" between 1 and 1440 and "orders"."cod_reservation_policy"."no_answer_hours" between 1 and 1440 and "orders"."cod_reservation_policy"."on_hold_hours" between 1 and 1440 and "orders"."cod_reservation_policy"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "orders"."order_header" DROP CONSTRAINT "order_initial_state_check";--> statement-breakpoint
ALTER TABLE "orders"."cod_reservation_policy" ADD CONSTRAINT "cod_reservation_policy_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders"."order_header" ADD CONSTRAINT "order_initial_state_check" CHECK (("orders"."order_header"."status" <> 'pending' or "orders"."order_header"."fulfillment_status" = 'not_started')
        and ("orders"."order_header"."status" <> 'no_answer' or "orders"."order_header"."fulfillment_status" = 'not_started')
        and ("orders"."order_header"."status" <> 'on_hold' or "orders"."order_header"."fulfillment_status" in ('not_started', 'awaiting_dispatch'))
        and ("orders"."order_header"."status" <> 'confirmed' or ("orders"."order_header"."fulfillment_status" in ('awaiting_dispatch', 'dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."cancellation_reason" is null and "orders"."order_header"."cancelled_at" is null))
        and ("orders"."order_header"."status" <> 'cancelled' or ("orders"."order_header"."fulfillment_status" = 'cancelled' and "orders"."order_header"."cancelled_at" is not null and "orders"."order_header"."cancelled_at" >= "orders"."order_header"."created_at" and "orders"."order_header"."cancellation_reason" in ('staff_cancelled', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6')))
        and (("orders"."order_header"."status" = 'cancelled' and "orders"."order_header"."cancellation_reason" is not null and "orders"."order_header"."cancelled_at" is not null) or ("orders"."order_header"."status" <> 'cancelled' and "orders"."order_header"."cancellation_reason" is null and "orders"."order_header"."cancelled_at" is null))
        and (("orders"."order_header"."fulfillment_status" in ('dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."dispatch_command_id" is not null and "orders"."order_header"."dispatch_request_fingerprint" is not null and "orders"."order_header"."dispatch_request_fingerprint" ~ '^[0-9a-f]{64}$' and "orders"."order_header"."delivery_operator" is not null and "orders"."order_header"."delivery_operator" = btrim("orders"."order_header"."delivery_operator") and length("orders"."order_header"."delivery_operator") between 2 and 120 and ("orders"."order_header"."dispatched_by" is not null or "orders"."order_header"."delivery_provider" = 'pathao') and "orders"."order_header"."dispatched_at" is not null) or ("orders"."order_header"."fulfillment_status" not in ('dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."dispatch_command_id" is null and "orders"."order_header"."dispatch_request_fingerprint" is null and "orders"."order_header"."delivery_operator" is null and "orders"."order_header"."handoff_reference" is null and "orders"."order_header"."dispatched_by" is null and "orders"."order_header"."dispatched_at" is null))
        and (("orders"."order_header"."fulfillment_status" in ('partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."fulfillment_outcome_reason" is not null and "orders"."order_header"."fulfillment_outcome_reason" = btrim("orders"."order_header"."fulfillment_outcome_reason") and length("orders"."order_header"."fulfillment_outcome_reason") between 3 and 500) or ("orders"."order_header"."fulfillment_status" not in ('partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."fulfillment_outcome_reason" is null))
        and ("orders"."order_header"."handoff_reference" is null or ("orders"."order_header"."handoff_reference" = btrim("orders"."order_header"."handoff_reference") and length("orders"."order_header"."handoff_reference") between 1 and 160)));--> statement-breakpoint
-- The protect_order_header_update trigger allowlists cancellation reasons
-- C1-C5; widen it to C6 (reservation expired) or every expiry cancel raises.
DO $$
DECLARE
  function_definition text;
BEGIN
  SELECT pg_get_functiondef('orders.protect_order_header_update()'::regprocedure)
  INTO function_definition;

  IF position(
    $old$NEW."cancellation_reason" NOT IN ('staff_cancelled', 'C1', 'C2', 'C3', 'C4', 'C5')$old$
    IN function_definition
  ) = 0 THEN
    RAISE EXCEPTION 'Order update guard does not match the expected cancellation reason check';
  END IF;

  function_definition := replace(
    function_definition,
    $old$NEW."cancellation_reason" NOT IN ('staff_cancelled', 'C1', 'C2', 'C3', 'C4', 'C5')$old$,
    $new$NEW."cancellation_reason" NOT IN ('staff_cancelled', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6')$new$
  );

  EXECUTE function_definition;
END
$$;
