/**
 * Public, anonymous storefront data (settings + published catalog) is
 * identical for every visitor, so it is shared through the Next.js Data
 * Cache instead of being refetched from the API on every request.
 * Admin/managed and per-customer fetches must stay `cache: "no-store"`.
 *
 * 60s bounds staleness for changes made outside the admin UI; admin
 * catalog saves invalidate the shared tag immediately (see
 * catalog/admin/catalog-cache-actions.ts), so an unpublish drops the
 * public PDP/listing entries at once instead of after the window.
 */
const configuredRevalidateSeconds =
  process.env.PUBLIC_DATA_REVALIDATE_SECONDS?.trim()
    ? Number(process.env.PUBLIC_DATA_REVALIDATE_SECONDS)
    : Number.NaN;
export const PUBLIC_DATA_REVALIDATE_SECONDS =
  Number.isFinite(configuredRevalidateSeconds) &&
  configuredRevalidateSeconds >= 0
    ? configuredRevalidateSeconds
    : 60;

export const STOREFRONT_SETTINGS_CACHE_TAG = "storefront-settings";
export const CATALOG_CACHE_TAG = "catalog";
export const DELIVERY_CACHE_TAG = "delivery-tariff";
export function catalogProductCacheTag(slug: string): string {
  return `catalog-product-${slug}`;
}

export function productReviewsCacheTag(slug: string): string {
  return `product-reviews-${slug}`;
}
