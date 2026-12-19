-- Order references are issued once and kept for good: customers, Pathao
-- (merchant_order_id), invoices and analytics hold them. The yearly counter is
-- the only allocator, so it must never fall below a number it already issued,
-- and no Order may carry an ORD reference the counter has not reached.
-- A counter may still be raised to reserve a range (as the 2026 store merge
-- did); a reserved number stays unused until an import inserts it.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "orders"."order_header" AS order_row
    WHERE order_row."reference" ~ '^ORD-[0-9]{3}-[0-9]{5}$'
      AND NOT EXISTS (
        SELECT 1
        FROM "orders"."order_reference_counter" AS counter
        WHERE counter."year" % 1000 = substr(order_row."reference", 5, 3)::integer
          AND counter."last_number" >= substr(order_row."reference", 9, 5)::integer
      )
  ) THEN
    RAISE EXCEPTION 'An issued Order reference is above its yearly counter. Raise orders.order_reference_counter to cover it before upgrading.';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION "orders"."require_allocated_order_reference"() RETURNS trigger LANGUAGE plpgsql AS $$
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
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "order_header_reference_allocated" BEFORE INSERT OR UPDATE OF "reference" ON "orders"."order_header" FOR EACH ROW EXECUTE FUNCTION "orders"."require_allocated_order_reference"();
--> statement-breakpoint
CREATE FUNCTION "orders"."protect_order_reference_counter"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  lowest_allowed integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."year" <> OLD."year" THEN
      RAISE EXCEPTION 'An Order reference counter cannot change its year'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."last_number" >= OLD."last_number" THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT max(substr(order_row."reference", 9, 5)::integer)
    INTO lowest_allowed
  FROM "orders"."order_header" AS order_row
  WHERE order_row."reference" ~ ('^ORD-' || lpad((OLD."year" % 1000)::text, 3, '0') || '-[0-9]{5}$');

  IF TG_OP = 'DELETE' THEN
    IF lowest_allowed IS NOT NULL THEN
      RAISE EXCEPTION 'The % Order reference counter has issued references and cannot be deleted', OLD."year"
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW."last_number" < coalesce(lowest_allowed, 0) THEN
    RAISE EXCEPTION 'The % Order reference counter cannot go below %, the highest reference already issued', OLD."year", lowest_allowed
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "order_reference_counter_protect" BEFORE UPDATE OR DELETE ON "orders"."order_reference_counter" FOR EACH ROW EXECUTE FUNCTION "orders"."protect_order_reference_counter"();
