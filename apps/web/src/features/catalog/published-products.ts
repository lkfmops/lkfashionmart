import {
  API_V1_BASE_PATH,
  CatalogPublishedProductPageSchema,
  DEFAULT_PUBLIC_CATALOG_PAGE_SIZE,
  type CatalogPublishedProductListQuery,
} from "@lkfashionmart/contracts";
import { CATALOG_CACHE_TAG } from "@/lib/public-data-cache";

export function productParams(query: CatalogPublishedProductListQuery) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      params.append(key, String(item));
    }
  }
  return params;
}

/** The order a listing has when its URL names none. */
export function defaultCatalogSort(pathname: string) {
  return pathname === "/shop/new" ? "newest" : "updated-descending";
}

export function productPageHref(
  pathname: string,
  query: CatalogPublishedProductListQuery,
  offset: number,
) {
  const params = productParams({ ...query, offset });
  // Categories are already part of the path. Keep defaults out of indexed URLs.
  if (pathname.startsWith("/shop/categories/")) params.delete("category");
  // Keep the default page size out of indexed URLs, but preserve an
  // explicit non-default limit so Previous/Next keep the page size the
  // visitor is browsing with (same rule as filter hrefs). Non-default
  // limits are already non-canonical, so this cannot widen indexed URLs.
  if (query.limit === DEFAULT_PUBLIC_CATALOG_PAGE_SIZE) {
    params.delete("limit");
  }
  if (query.sort === defaultCatalogSort(pathname)) params.delete("sort");
  if (!offset) params.delete("offset");
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}

export async function fetchPublishedProducts(
  query: CatalogPublishedProductListQuery,
  {
    origin = "",
    signal,
    revalidateSeconds,
  }: {
    origin?: string;
    signal?: AbortSignal;
    /**
     * Server-only: share the response through the Next.js Data Cache for
     * this many seconds. Browser callers (infinite scroll) omit it and keep
     * `no-store`, so paging never serves a stale page from the HTTP cache.
     */
    revalidateSeconds?: number;
  } = {},
) {
  try {
    const response = await fetch(
      `${origin}${API_V1_BASE_PATH}/catalog/products?${productParams(query)}`,
      revalidateSeconds === undefined
        ? { cache: "no-store", signal }
        : {
            next: {
              revalidate: revalidateSeconds,
              tags: [CATALOG_CACHE_TAG],
            },
            signal,
          },
    );
    if (!response.ok) return null;

    const result = CatalogPublishedProductPageSchema.safeParse(
      await response.json(),
    );
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
