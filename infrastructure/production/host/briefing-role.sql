BEGIN;

CREATE ROLE lkfashionmart_briefing LOGIN CONNECTION LIMIT 2;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO lkfashionmart_briefing', current_database());
END
$$;

GRANT USAGE ON SCHEMA orders, delivery TO lkfashionmart_briefing;
GRANT SELECT (id, created_at, status, fulfillment_status) ON orders.order_header TO lkfashionmart_briefing;
GRANT SELECT (order_id) ON orders.pathao_booking_claim TO lkfashionmart_briefing;
GRANT SELECT (order_id, status) ON delivery.pathao_booking TO lkfashionmart_briefing;

COMMIT;
