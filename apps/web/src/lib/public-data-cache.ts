/**
 * Public, anonymous storefront data (settings + published catalog) is
 * identical for every visitor, so it is shared through the Next.js Data
 * Cache instead of being refetched from the API on every request.
 * Admin/managed and per-customer fetches must stay `cache: "no-store"`.
 *
 * 60s bounds staleness after an admin edit even before tag invalidation is
 * wired into the admin save actions (follow-up: `updateTag(...)` after a
 * successful save, mirroring storefront-banner-actions.ts).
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
