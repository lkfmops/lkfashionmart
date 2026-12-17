-- Read-only counts. Run against Aaraj production and the staging copy; the
-- numbers must match (except storefront.* which comes from LKFM).
SELECT 'catalog.product' t, count(*) FROM catalog.product
UNION ALL SELECT 'catalog.product published', count(*) FROM catalog.product WHERE is_published
UNION ALL SELECT 'catalog.product_variant', count(*) FROM catalog.product_variant
UNION ALL SELECT 'catalog.product_media', count(*) FROM catalog.product_media
UNION ALL SELECT 'catalog.category', count(*) FROM catalog.category
UNION ALL SELECT 'catalog.combo', count(*) FROM catalog.combo
UNION ALL SELECT 'inventory.stock_balance', count(*) FROM inventory.stock_balance
UNION ALL SELECT 'inventory.stock_movement', count(*) FROM inventory.stock_movement
UNION ALL SELECT 'orders.order_header', count(*) FROM orders.order_header
UNION ALL SELECT 'orders.order_line', count(*) FROM orders.order_line
UNION ALL SELECT 'orders.order_payment', count(*) FROM orders.order_payment
UNION ALL SELECT 'identity.user', count(*) FROM identity."user"
UNION ALL SELECT 'access.role_assignment', count(*) FROM access.role_assignment
UNION ALL SELECT 'delivery.pathao_booking', count(*) FROM delivery.pathao_booking
UNION ALL SELECT 'storefront.banner', count(*) FROM storefront.banner
ORDER BY 1;
