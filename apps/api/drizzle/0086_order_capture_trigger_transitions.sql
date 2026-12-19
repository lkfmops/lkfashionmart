-- Migration 0085 added channel/UTM/hold_reason_code/confirmed_at and widened
-- cancellation_reason to C1-C5, but the protect_order_header_update trigger
-- still allowlists the exact fields each status transition may change and
-- only accepts 'staff_cancelled'. Confirming an Order now also writes
-- confirmed_at (and clears hold_reason_code), putting one on hold writes
-- hold_reason_code, and cancelling writes a C1-C5 reason code, so every such
-- transition raised in the trigger. Patch the guard to match.
DO $$
DECLARE
  function_definition text;
BEGIN
  SELECT pg_get_functiondef('orders.protect_order_header_update()'::regprocedure)
  INTO function_definition;

  IF position(
    $old$
    transition_fields := ARRAY['status', 'fulfillment_status', 'updated_at'];
    IF NEW."fulfillment_status" <> 'awaiting_dispatch'$old$
    IN function_definition
  ) = 0 THEN
    RAISE EXCEPTION 'Order update guard does not match the expected confirm transition';
  END IF;
  IF position(
    $old$transition_fields := ARRAY['status', 'updated_at'];$old$
    IN function_definition
  ) = 0 THEN
    RAISE EXCEPTION 'Order update guard does not match the expected hold transition';
  END IF;
  IF position(
    $old$transition_fields := ARRAY['status', 'fulfillment_status', 'cancellation_reason', 'cancelled_at', 'updated_at'];$old$
    IN function_definition
  ) = 0 THEN
    RAISE EXCEPTION 'Order update guard does not match the expected cancel transition';
  END IF;
  IF position(
    $old$transition_fields := ARRAY['status', 'fulfillment_status', 'reservation_id', 'cancellation_reason', 'cancelled_at', 'updated_at'];$old$
    IN function_definition
  ) = 0 THEN
    RAISE EXCEPTION 'Order update guard does not match the expected reopen transition';
  END IF;
  IF position(
    $old$NEW."cancellation_reason" IS DISTINCT FROM 'staff_cancelled'$old$
    IN function_definition
  ) = 0 THEN
    RAISE EXCEPTION 'Order update guard does not match the expected cancellation reason check';
  END IF;

  -- Confirm: also writes confirmed_at and clears hold_reason_code.
  function_definition := replace(
    function_definition,
    $old$
    transition_fields := ARRAY['status', 'fulfillment_status', 'updated_at'];
    IF NEW."fulfillment_status" <> 'awaiting_dispatch'$old$,
    $new$
    transition_fields := ARRAY['status', 'fulfillment_status', 'hold_reason_code', 'confirmed_at', 'updated_at'];
    IF NEW."fulfillment_status" <> 'awaiting_dispatch'$new$
  );

  -- Hold (from pending/no_answer and from confirmed) and no-answer:
  -- hold_reason_code is written/cleared with the status.
  function_definition := replace(
    function_definition,
    $old$transition_fields := ARRAY['status', 'updated_at'];$old$,
    $new$transition_fields := ARRAY['status', 'hold_reason_code', 'updated_at'];$new$
  );

  -- Cancel before dispatch: also clears hold_reason_code.
  function_definition := replace(
    function_definition,
    $old$transition_fields := ARRAY['status', 'fulfillment_status', 'cancellation_reason', 'cancelled_at', 'updated_at'];$old$,
    $new$transition_fields := ARRAY['status', 'fulfillment_status', 'cancellation_reason', 'hold_reason_code', 'cancelled_at', 'updated_at'];$new$
  );

  -- Reopen a cancelled Order: also clears hold_reason_code.
  function_definition := replace(
    function_definition,
    $old$transition_fields := ARRAY['status', 'fulfillment_status', 'reservation_id', 'cancellation_reason', 'cancelled_at', 'updated_at'];$old$,
    $new$transition_fields := ARRAY['status', 'fulfillment_status', 'reservation_id', 'cancellation_reason', 'hold_reason_code', 'cancelled_at', 'updated_at'];$new$
  );

  -- Cancellation reason is now a C1-C5 code (legacy 'staff_cancelled' kept).
  function_definition := replace(
    function_definition,
    $old$NEW."cancellation_reason" IS DISTINCT FROM 'staff_cancelled'$old$,
    $new$(NEW."cancellation_reason" IS NULL OR NEW."cancellation_reason" NOT IN ('staff_cancelled', 'C1', 'C2', 'C3', 'C4', 'C5'))$new$
  );

  EXECUTE function_definition;
END
$$;
