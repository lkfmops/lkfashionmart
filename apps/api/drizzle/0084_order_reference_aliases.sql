CREATE TABLE "orders"."order_reference_alias" (
	"reference" text PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"recorded_by" text DEFAULT current_user NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_reference_alias_reference_check" CHECK ("orders"."order_reference_alias"."reference" ~ '^(AA-[0-9A-F]{12}|ORD-[0-9]{3}-[0-9]{5})$'),
	CONSTRAINT "order_reference_alias_reason_check" CHECK (length(btrim("orders"."order_reference_alias"."reason")) between 3 and 500)
);
--> statement-breakpoint
ALTER TABLE "orders"."order_reference_alias" ADD CONSTRAINT "order_reference_alias_order_id_order_header_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"."order_header"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_reference_alias_order_idx" ON "orders"."order_reference_alias" USING btree ("order_id");--> statement-breakpoint
-- A retired reference is never issued again: neither to a new Order nor by a
-- reference change, except back to the Order it belongs to.
CREATE OR REPLACE FUNCTION "orders"."require_allocated_order_reference"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."reference" ~ '^ORD-[0-9]{3}-[0-9]{5}$' AND NOT EXISTS (
    SELECT 1
    FROM "orders"."order_reference_counter" AS counter
    WHERE counter."year" % 1000 = substr(NEW."reference", 5, 3)::integer
      AND counter."last_number" >= substr(NEW."reference", 9, 5)::integer
  ) THEN
    RAISE EXCEPTION 'Order reference % has not been allocated by the yearly counter', NEW."reference"
      USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "orders"."order_reference_alias" AS kept
    WHERE kept."reference" = NEW."reference"
  ) THEN
    RAISE EXCEPTION 'Order reference % is kept as an earlier reference and cannot be issued again', NEW."reference"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION "orders"."protect_order_reference_alias"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  current_reference text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'An earlier Order reference cannot be changed'
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1 FROM "orders"."order_header" AS order_row
      WHERE order_row."reference" = NEW."reference"
        AND order_row."id" <> NEW."order_id"
    ) THEN
      RAISE EXCEPTION 'Order reference % belongs to another Order', NEW."reference"
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  -- An earlier reference is removed only when its Order takes it back, which
  -- first keeps the Order's current reference as an alias in its place.
  SELECT order_row."reference" INTO current_reference
  FROM "orders"."order_header" AS order_row
  WHERE order_row."id" = OLD."order_id";
  IF NOT EXISTS (
    SELECT 1 FROM "orders"."order_reference_alias" AS kept
    WHERE kept."reference" = current_reference
      AND kept."order_id" = OLD."order_id"
  ) THEN
    RAISE EXCEPTION 'An earlier Order reference can only be removed when its Order takes it back'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "order_reference_alias_protect" BEFORE INSERT OR UPDATE OR DELETE ON "orders"."order_reference_alias" FOR EACH ROW EXECUTE FUNCTION "orders"."protect_order_reference_alias"();
--> statement-breakpoint
-- The Order update guard keeps every saved field fixed. It now allows exactly
-- one more change: the reference alone, once the current reference is kept
-- as an alias of the same Order.
DO $$
DECLARE
  function_definition text;
  body_start text := E'\nBEGIN\n';
  reference_change text := $reference$
  IF NEW."reference" IS DISTINCT FROM OLD."reference" THEN
    IF (to_jsonb(NEW) - 'reference') IS DISTINCT FROM (to_jsonb(OLD) - 'reference') THEN
      RAISE EXCEPTION 'An Order reference change cannot change other Order details';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM "orders"."order_reference_alias" AS kept
      WHERE kept."reference" = OLD."reference"
        AND kept."order_id" = OLD."id"
    ) THEN
      RAISE EXCEPTION 'An Order reference can only change after its current reference is kept as an alias';
    END IF;
    RETURN NEW;
  END IF;
$reference$;
BEGIN
  SELECT pg_get_functiondef('orders.protect_order_header_update()'::regprocedure)
    INTO function_definition;
  IF position(body_start IN function_definition) = 0
     OR position('NEW."reference", NEW."customer_id"' IN function_definition) = 0 THEN
    RAISE EXCEPTION 'Order update guard does not match the expected definition';
  END IF;
  EXECUTE overlay(
    function_definition
    PLACING body_start || reference_change
    FROM position(body_start IN function_definition)
    FOR length(body_start)
  );
END
$$;
--> statement-breakpoint
CREATE FUNCTION "orders"."change_order_reference"(
  p_order_id uuid,
  p_new_reference text,
  p_reason text
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  previous_reference text;
  alias_owner uuid;
BEGIN
  SELECT order_row."reference" INTO previous_reference
  FROM "orders"."order_header" AS order_row
  WHERE order_row."id" = p_order_id
  FOR UPDATE;
  IF previous_reference IS NULL THEN
    RAISE EXCEPTION 'Order % does not exist', p_order_id;
  END IF;
  IF previous_reference = p_new_reference THEN
    RAISE EXCEPTION 'Order % already has reference %', p_order_id, p_new_reference;
  END IF;
  IF previous_reference !~ '^ORD-[0-9]{3}-[0-9]{5}$'
     OR p_new_reference !~ '^ORD-[0-9]{3}-[0-9]{5}$'
     OR left(previous_reference, 8) <> left(p_new_reference, 8) THEN
    RAISE EXCEPTION 'Order reference % can only change to another number of the same year', previous_reference;
  END IF;
  IF EXISTS (
       SELECT 1 FROM "orders"."pathao_booking_claim" AS claim
       WHERE claim."order_id" = p_order_id AND claim."status" <> 'booked'
     ) OR EXISTS (
       SELECT 1 FROM "delivery"."pathao_booking" AS booking
       WHERE booking."order_id" = p_order_id
         AND booking."status" IN ('submitting', 'outcome_unknown')
     ) THEN
    RAISE EXCEPTION 'Order % has an unresolved Pathao booking; resolve it before changing the reference', previous_reference;
  END IF;
  SELECT kept."order_id" INTO alias_owner
  FROM "orders"."order_reference_alias" AS kept
  WHERE kept."reference" = p_new_reference;
  IF alias_owner IS NOT NULL AND alias_owner <> p_order_id THEN
    RAISE EXCEPTION 'Order reference % is kept for another Order', p_new_reference;
  END IF;

  INSERT INTO "orders"."order_reference_alias" ("reference", "order_id", "reason")
  VALUES (previous_reference, p_order_id, p_reason);
  IF alias_owner IS NOT NULL THEN
    DELETE FROM "orders"."order_reference_alias" AS kept
    WHERE kept."reference" = p_new_reference;
  END IF;
  UPDATE "orders"."order_header" AS order_row
  SET "reference" = p_new_reference
  WHERE order_row."id" = p_order_id;
  RETURN previous_reference;
END;
$$;
--> statement-breakpoint
-- Moves every Order numbered after an unused range down by the range's
-- length, keeping each old reference as an alias, then sets the counter to
-- the highest reference now issued. The year's counter row is locked first,
-- so no Order is numbered while this runs.
CREATE FUNCTION "orders"."close_order_reference_gap"(
  p_year integer,
  p_gap_from integer,
  p_gap_to integer,
  p_reason text
) RETURNS TABLE(order_id uuid, old_reference text, new_reference text) LANGUAGE plpgsql AS $$
DECLARE
  reference_prefix text := 'ORD-' || lpad((p_year % 1000)::text, 3, '0') || '-';
  reference_pattern text := '^ORD-' || lpad((p_year % 1000)::text, 3, '0') || '-[0-9]{5}$';
  gap_length integer := p_gap_to - p_gap_from + 1;
  moving record;
  highest_issued integer;
BEGIN
  IF p_year NOT BETWEEN 1 AND 9999 OR p_gap_from < 1 OR p_gap_to < p_gap_from OR p_gap_to > 99999 THEN
    RAISE EXCEPTION 'Invalid Order reference range % to % for %', p_gap_from, p_gap_to, p_year;
  END IF;
  PERFORM 1 FROM "orders"."order_reference_counter" AS counter
  WHERE counter."year" = p_year
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There is no Order reference counter for %', p_year;
  END IF;
  IF EXISTS (
       SELECT 1 FROM "orders"."order_header" AS order_row
       WHERE order_row."reference" ~ reference_pattern
         AND substr(order_row."reference", 9, 5)::integer BETWEEN p_gap_from AND p_gap_to
     ) OR EXISTS (
       SELECT 1 FROM "orders"."order_reference_alias" AS kept
       WHERE kept."reference" ~ reference_pattern
         AND substr(kept."reference", 9, 5)::integer BETWEEN p_gap_from AND p_gap_to
     ) THEN
    RAISE EXCEPTION 'References % to % are not all unused', p_gap_from, p_gap_to;
  END IF;

  FOR moving IN
    SELECT order_row."id", order_row."reference"
    FROM "orders"."order_header" AS order_row
    WHERE order_row."reference" ~ reference_pattern
      AND substr(order_row."reference", 9, 5)::integer > p_gap_to
    ORDER BY substr(order_row."reference", 9, 5)::integer
    FOR UPDATE
  LOOP
    order_id := moving."id";
    old_reference := moving."reference";
    new_reference := reference_prefix
      || lpad((substr(moving."reference", 9, 5)::integer - gap_length)::text, 5, '0');
    PERFORM "orders"."change_order_reference"(moving."id", new_reference, p_reason);
    RETURN NEXT;
  END LOOP;

  SELECT max(substr(order_row."reference", 9, 5)::integer) INTO highest_issued
  FROM "orders"."order_header" AS order_row
  WHERE order_row."reference" ~ reference_pattern;
  UPDATE "orders"."order_reference_counter" AS counter
  SET "last_number" = greatest(coalesce(highest_issued, 1), 1)
  WHERE counter."year" = p_year;
END;
$$;
--> statement-breakpoint
-- Undoes close_order_reference_gap for one reason: every Order with an
-- earlier reference recorded for that reason takes it back. Orders numbered
-- since then keep their references; the counter is raised to cover all.
CREATE FUNCTION "orders"."restore_order_references"(
  p_reason text,
  p_rollback_reason text
) RETURNS TABLE(order_id uuid, old_reference text, new_reference text) LANGUAGE plpgsql AS $$
DECLARE
  restoring record;
BEGIN
  FOR restoring IN
    SELECT kept."reference", kept."order_id", order_row."reference" AS current_reference
    FROM "orders"."order_reference_alias" AS kept
    JOIN "orders"."order_header" AS order_row ON order_row."id" = kept."order_id"
    WHERE kept."reason" = p_reason
    ORDER BY kept."reference"
    FOR UPDATE OF order_row
  LOOP
    UPDATE "orders"."order_reference_counter" AS counter
    SET "last_number" = greatest(counter."last_number", substr(restoring."reference", 9, 5)::integer)
    WHERE counter."year" % 1000 = substr(restoring."reference", 5, 3)::integer;
    order_id := restoring."order_id";
    old_reference := restoring.current_reference;
    new_reference := restoring."reference";
    PERFORM "orders"."change_order_reference"(restoring."order_id", restoring."reference", p_rollback_reason);
    RETURN NEXT;
  END LOOP;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "orders"."change_order_reference"(uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "orders"."close_order_reference_gap"(integer, integer, integer, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "orders"."restore_order_references"(text, text) FROM PUBLIC;
