-- Pathao can confirm pickup/dispatch through a verified webhook or Order
-- Info sync. That provider-confirmed handoff is a system action, so it has
-- no staff dispatched_by; manual dispatch still requires one.
ALTER TABLE "orders"."order_header" DROP CONSTRAINT "order_initial_state_check";--> statement-breakpoint
ALTER TABLE "orders"."order_header" ADD CONSTRAINT "order_initial_state_check" CHECK (("orders"."order_header"."status" <> 'pending' or "orders"."order_header"."fulfillment_status" = 'not_started')
        and ("orders"."order_header"."status" <> 'no_answer' or "orders"."order_header"."fulfillment_status" = 'not_started')
        and ("orders"."order_header"."status" <> 'on_hold' or "orders"."order_header"."fulfillment_status" in ('not_started', 'awaiting_dispatch'))
        and ("orders"."order_header"."status" <> 'confirmed' or ("orders"."order_header"."fulfillment_status" in ('awaiting_dispatch', 'dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."cancellation_reason" is null and "orders"."order_header"."cancelled_at" is null))
        and ("orders"."order_header"."status" <> 'cancelled' or ("orders"."order_header"."fulfillment_status" = 'cancelled' and "orders"."order_header"."cancelled_at" is not null and "orders"."order_header"."cancelled_at" >= "orders"."order_header"."created_at" and "orders"."order_header"."cancellation_reason" in ('staff_cancelled', 'C1', 'C2', 'C3', 'C4', 'C5')))
        and (("orders"."order_header"."status" = 'cancelled' and "orders"."order_header"."cancellation_reason" is not null and "orders"."order_header"."cancelled_at" is not null) or ("orders"."order_header"."status" <> 'cancelled' and "orders"."order_header"."cancellation_reason" is null and "orders"."order_header"."cancelled_at" is null))
        and (("orders"."order_header"."fulfillment_status" in ('dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."dispatch_command_id" is not null and "orders"."order_header"."dispatch_request_fingerprint" is not null and "orders"."order_header"."dispatch_request_fingerprint" ~ '^[0-9a-f]{64}$' and "orders"."order_header"."delivery_operator" is not null and "orders"."order_header"."delivery_operator" = btrim("orders"."order_header"."delivery_operator") and length("orders"."order_header"."delivery_operator") between 2 and 120 and ("orders"."order_header"."dispatched_by" is not null or "orders"."order_header"."delivery_provider" = 'pathao') and "orders"."order_header"."dispatched_at" is not null) or ("orders"."order_header"."fulfillment_status" not in ('dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."dispatch_command_id" is null and "orders"."order_header"."dispatch_request_fingerprint" is null and "orders"."order_header"."delivery_operator" is null and "orders"."order_header"."handoff_reference" is null and "orders"."order_header"."dispatched_by" is null and "orders"."order_header"."dispatched_at" is null))
        and (("orders"."order_header"."fulfillment_status" in ('partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."fulfillment_outcome_reason" is not null and "orders"."order_header"."fulfillment_outcome_reason" = btrim("orders"."order_header"."fulfillment_outcome_reason") and length("orders"."order_header"."fulfillment_outcome_reason") between 3 and 500) or ("orders"."order_header"."fulfillment_status" not in ('partially_delivered', 'delivered', 'delivery_failed', 'returned') and "orders"."order_header"."fulfillment_outcome_reason" is null))
        and ("orders"."order_header"."handoff_reference" is null or ("orders"."order_header"."handoff_reference" = btrim("orders"."order_header"."handoff_reference") and length("orders"."order_header"."handoff_reference") between 1 and 160)));--> statement-breakpoint
DO $$
DECLARE
  function_definition text;
  marker text := $marker$       OR NEW."delivery_operator" IS NULL
       OR NEW."dispatched_by" IS NULL
       OR NEW."dispatched_at" IS NULL$marker$;
  replacement text := $replacement$       OR NEW."delivery_operator" IS NULL
       OR (NEW."dispatched_by" IS NULL
           AND NEW."delivery_provider" IS DISTINCT FROM 'pathao')
       OR NEW."dispatched_at" IS NULL$replacement$;
BEGIN
  SELECT pg_get_functiondef('orders.protect_order_header_update()'::regprocedure)
    INTO function_definition;
  IF position(marker IN function_definition) = 0 THEN
    RAISE EXCEPTION 'Order dispatch guard does not match the expected staff handoff check';
  END IF;
  EXECUTE replace(function_definition, marker, replacement);
END
$$;
