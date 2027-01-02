ALTER TABLE "orders"."order_header" ADD COLUMN "is_test" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Staff may toggle is_test on its own; the update guard allowlists exact
-- field sets per transition, so teach it this one.
DO $$
DECLARE
  function_definition text;
  marker text := $marker$  IF NEW."advance_paid_bdt" IS DISTINCT FROM OLD."advance_paid_bdt" THEN$marker$;
  test_flag_change text := $change$  IF NEW."is_test" IS DISTINCT FROM OLD."is_test" THEN
    transition_fields := ARRAY['is_test', 'updated_at'];
    IF (to_jsonb(NEW) - transition_fields)
       IS DISTINCT FROM (to_jsonb(OLD) - transition_fields) THEN
      RAISE EXCEPTION 'A test-flag change cannot change other Order details';
    END IF;
    RETURN NEW;
  END IF;

$change$;
BEGIN
  SELECT pg_get_functiondef('orders.protect_order_header_update()'::regprocedure)
    INTO function_definition;

  IF position(marker IN function_definition) = 0 THEN
    RAISE EXCEPTION 'Order update guard does not match the expected advance definition';
  END IF;

  function_definition := replace(function_definition, marker, test_flag_change || marker);
  EXECUTE function_definition;
END
$$;
