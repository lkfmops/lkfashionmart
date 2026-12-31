import "server-only";

import {
  defaultCatalogSort,
  fetchPublishedProducts,
} from "./published-products";

import { cache } from "react";
import { headers } from "next/headers";
import {
  PUBLIC_DATA_REVALIDATE_SECONDS,
  CATALOG_CACHE_TAG,
} from "@/lib/public-data-cache";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";
import { getClientIpHeaders } from "@/lib/client-ip-headers";
import {
  API_V1_BASE_PATH,
  DEFAULT_PUBLIC_CATALOG_PAGE_SIZE,
  CatalogProductListQuerySchema,
  CatalogProductIdSchema,
  CatalogProductSlugSchema,
  CatalogProductPageSchema,
  CatalogPublishedProductListQuerySchema,
  CatalogProductFilterOptionsSchema,
  CatalogCategoryListSchema,
  CatalogCategoryManagementListQuerySchema,
  CatalogCategoryPageSchema,
  CatalogCategoryOptionsSchema,
  CatalogSizeGuideListQuerySchema,
  CatalogSizeGuidePageSchema,
  CatalogManagedSizeGuideSchema,
  type CatalogProductListQuery,
  type CatalogProductPage,
  type CatalogPublishedProductListQuery,
  type CatalogPublishedProductPage,
  type CatalogProductFilterOptions,
  type CatalogCategoryOption,
  type CatalogCategoryManagementListQuery,
  type CatalogCategoryPage,
  type CatalogManagedSizeGuide,
  type CatalogSizeGuideListQuery,
  type CatalogSizeGuidePage,
} from "@lkfashionmart/contracts";
import {
  CatalogManagedProductDetailSchema,
  CatalogProductDetailSchema,
  type CatalogManagedProductDetail,
  type CatalogProductDetail,
} from "@lkfashionmart/contracts/product-details";

export type CatalogPageSearchParams = {
  limit?: string | string[];
  offset?: string | string[];
  audience?: string | string[];
  category?: string | string[];
  type?: string | string[];
  color?: string | string[];
  size?: string | string[];
  minPriceBdt?: string | string[];
  maxPriceBdt?: string | string[];
  inStockOnly?: string | string[];
  sort?: string | string[];
  search?: string | string[];
  status?: string | string[];
  categoryId?: string | string[];
  fit?: string | string[];
  measurementBasis?: string | string[];
  kind?: string | string[];
};

const defaultCatalogQuery = CatalogProductListQuerySchema.parse({});
const defaultSizeGuideQuery = CatalogSizeGuideListQuerySchema.parse({});
const defaultCategoryTableQuery =
  CatalogCategoryManagementListQuerySchema.parse({});
export function parseCatalogPageQuery(
  searchParams: CatalogPageSearchParams,
): CatalogProductListQuery {
  const result = CatalogProductListQuerySchema.safeParse({
    limit:
      typeof searchParams.limit === "string" ? searchParams.limit : undefined,
    offset:
      typeof searchParams.offset === "string" ? searchParams.offset : undefined,
    search:
      typeof searchParams.search === "string" ? searchParams.search : undefined,
    status:
      typeof searchParams.status === "string" ? searchParams.status : undefined,
    sort: typeof searchParams.sort === "string" ? searchParams.sort : undefined,
    categoryId:
      typeof searchParams.categoryId === "string"
        ? searchParams.categoryId
        : undefined,
  });
  return result.success ? result.data : defaultCatalogQuery;
}

export function parsePublishedCatalogPageQuery(
  searchParams: CatalogPageSearchParams,
): CatalogPublishedProductListQuery | null {
  const searchValues = [
    searchParams.limit,
    searchParams.offset,
    searchParams.audience,
    searchParams.category,
    searchParams.type,
    searchParams.sort,
    searchParams.search,
    searchParams.minPriceBdt,
    searchParams.maxPriceBdt,
    searchParams.inStockOnly,
  ];
  if (searchValues.some(Array.isArray)) return null;

  const result = CatalogPublishedProductListQuerySchema.safeParse({
    limit:
      typeof searchParams.limit === "string" ? searchParams.limit : undefined,
    offset:
      typeof searchParams.offset === "string" ? searchParams.offset : undefined,
    sort: typeof searchParams.sort === "string" ? searchParams.sort : undefined,
    search:
      typeof searchParams.search === "string" ? searchParams.search : undefined,
    audience:
      typeof searchParams.audience === "string"
        ? searchParams.audience
        : undefined,
    category:
      typeof searchParams.category === "string"
        ? searchParams.category
        : undefined,
    type: typeof searchParams.type === "string" ? searchParams.type : undefined,
    color: searchParams.color,
    size: searchParams.size,
    minPriceBdt:
      typeof searchParams.minPriceBdt === "string"
        ? searchParams.minPriceBdt
        : undefined,
    maxPriceBdt:
      typeof searchParams.maxPriceBdt === "string"
        ? searchParams.maxPriceBdt
        : undefined,
    inStockOnly:
      typeof searchParams.inStockOnly === "string"
        ? searchParams.inStockOnly
        : undefined,
  });
  return result.success ? result.data : null;
}

/**
 * Each page of the default list is its own canonical URL. A Singles/Combos
 * type filter is a facet of the same category, so it canonicalizes to the
 * unfiltered category URL instead of competing with it in the index.
 * Searched, otherwise filtered, sorted, resized and invalid lists repeat
 * those pages, so they return null and are kept out of the index, as
 * Google's pagination guidance recommends.
 */
export function catalogCanonical(
  pathname: string,
  searchParams: CatalogPageSearchParams,
) {
  const query = parsePublishedCatalogPageQuery(searchParams);
  const { limit, offset, sort, ...criteria } = query ?? {};
  if (
    !query ||
    limit !== DEFAULT_PUBLIC_CATALOG_PAGE_SIZE ||
    (offset ?? 0) % DEFAULT_PUBLIC_CATALOG_PAGE_SIZE !== 0 ||
    (sort !== undefined && sort !== defaultCatalogSort(pathname)) ||
    Object.entries(criteria).some(
      ([key, value]) => key !== "type" && value !== undefined,
    )
  ) {
    return null;
  }
  return offset ? `${pathname}?offset=${offset}` : pathname;
}

/** Human page number for canonical paginated listings; null on page 1. */
export function catalogPageNumber(
  pathname: string,
  searchParams: CatalogPageSearchParams,
): number | null {
  if (!catalogCanonical(pathname, searchParams)) return null;
  const offset = parsePublishedCatalogPageQuery(searchParams)?.offset ?? 0;
  return offset > 0 ? offset / DEFAULT_PUBLIC_CATALOG_PAGE_SIZE + 1 : null;
}

export function parseCatalogSizeGuidePageQuery(
  searchParams: CatalogPageSearchParams,
): CatalogSizeGuideListQuery {
  const result = CatalogSizeGuideListQuerySchema.safeParse({
    limit:
      typeof searchParams.limit === "string" ? searchParams.limit : undefined,
    offset:
      typeof searchParams.offset === "string" ? searchParams.offset : undefined,
    search:
      typeof searchParams.search === "string" ? searchParams.search : undefined,
    categoryId:
      typeof searchParams.categoryId === "string"
        ? searchParams.categoryId
        : undefined,
    fit: typeof searchParams.fit === "string" ? searchParams.fit : undefined,
    measurementBasis:
      typeof searchParams.measurementBasis === "string"
        ? searchParams.measurementBasis
        : undefined,
  });
  return result.success ? result.data : defaultSizeGuideQuery;
}

export function parseCatalogCategoryTableQuery(
  searchParams: CatalogPageSearchParams,
): CatalogCategoryManagementListQuery {
  if (
    [
      searchParams.limit,
      searchParams.offset,
      searchParams.search,
      searchParams.status,
      searchParams.kind,
    ].some(Array.isArray)
  ) {
    return defaultCategoryTableQuery;
  }

  const result = CatalogCategoryManagementListQuerySchema.safeParse({
    limit: searchParams.limit,
    offset: searchParams.offset,
    search: searchParams.search,
    status: searchParams.status,
    kind: searchParams.kind,
  });
  return result.success ? result.data : defaultCategoryTableQuery;
}

function apiBaseUrl(): string {
  return getApiInternalUrl();
}

export async function getPublishedProducts(
  query: CatalogPublishedProductListQuery,
): Promise<CatalogPublishedProductPage | null> {
  return fetchPublishedProducts(query, {
    origin: apiBaseUrl(),
    revalidateSeconds: PUBLIC_DATA_REVALIDATE_SECONDS,
  });
}

export const getPublishedProductFilterOptions = cache(
  async (): Promise<CatalogProductFilterOptions | null> => {
    try {
      const response = await fetch(
        `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/products/filters`,
        {
          next: {
            revalidate: PUBLIC_DATA_REVALIDATE_SECONDS,
            tags: [CATALOG_CACHE_TAG],
          },
        },
      );
      if (!response.ok) return null;

      const result = CatalogProductFilterOptionsSchema.safeParse(
        await response.json(),
      );
      return result.success ? result.data : null;
    } catch {
      return null;
    }
  },
);

export async function getStorefrontCategoryBySlug(
  slug: string,
  publishedCategories?: CatalogProductFilterOptions["categories"],
) {
  const filters = publishedCategories
    ? null
    : await getPublishedProductFilterOptions();
  if (!publishedCategories && !filters) {
    return { kind: "unavailable" as const };
  }

  const publishedCategory = (publishedCategories ?? filters?.categories)?.find(
    (category) => category.slug === slug,
  );
  if (publishedCategory) {
    return {
      kind: "found" as const,
      category: publishedCategory,
      publishedProductCount: publishedCategory.publishedProductCount,
      inStockProductCount: publishedCategory.inStockProductCount,
    };
  }

  const activeCategory = (await getPublicCatalogCategories()).find(
    (category) => category.slug === slug,
  );
  if (activeCategory) {
    return {
      kind: "found" as const,
      category: activeCategory,
      publishedProductCount: 0,
      inStockProductCount: 0,
    };
  }
  // Renamed category: old slug redirects to the current canonical slug.
  const redirectSlug = await resolveCategorySlugRedirect(slug);
  return redirectSlug
    ? { kind: "redirect" as const, slug: redirectSlug }
    : { kind: "not-found" as const };
}

async function resolveCategorySlugRedirect(
  slug: string,
): Promise<string | null> {
  const requestHeaders = await getClientIpHeaders();
  try {
    const response = await fetch(
      `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/categories/redirect/${encodeURIComponent(slug)}`,
      { cache: "no-store", headers: requestHeaders },
    );
    if (!response.ok) return null;
    const result: unknown = await response.json();
    return result &&
      typeof result === "object" &&
      "slug" in result &&
      typeof result.slug === "string" &&
      result.slug !== slug
      ? result.slug
      : null;
  } catch {
    return null;
  }
}

export const getPublishedProduct = cache(
  async (
    slug: string,
  ): Promise<
    { product: CatalogProductDetail } | { kind: "not-found" | "unavailable" }
  > => {
    if (!CatalogProductSlugSchema.safeParse(slug).success) {
      return { kind: "not-found" };
    }

    try {
      // Product detail is always fresh: a drafted/unpublished product
      // must 404 on its direct PDP immediately and after every deploy.
      // Tag invalidation alone is not restart-proof (the revalidated-tag
      // record is in-memory, while Data Cache entries persist on disk),
      // so the PDP fetch bypasses the Data Cache. Listings, settings
      // and related products stay cached; React cache() dedupes the
      // metadata + page calls within one request.
      const response = await fetch(
        `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/products/${encodeURIComponent(slug)}`,
        { cache: "no-store" },
      );
      if (response.status === 404) return { kind: "not-found" };
      if (!response.ok) return { kind: "unavailable" };

      const result = CatalogProductDetailSchema.safeParse(
        await response.json(),
      );
      return result.success
        ? { product: result.data }
        : { kind: "unavailable" };
    } catch {
      return { kind: "unavailable" };
    }
  },
);

export type ManagedSizeGuidesResult =
  | { page: CatalogSizeGuidePage }
  | { kind: "unauthenticated" | "forbidden" | "unavailable" };

export async function getManagedCategories() {
  return getCatalogCategoryList("manage");
}

export async function getManagedCategoryPage(
  query: CatalogCategoryManagementListQuery,
): Promise<
  | { page: CatalogCategoryPage }
  | { kind: "unauthenticated" | "forbidden" | "unavailable" }
> {
  try {
    const cookie = (await headers()).get("cookie");
    const search = new URLSearchParams({
      limit: String(query.limit),
      offset: String(query.offset),
    });
    if (query.search) search.set("search", query.search);
    if (query.status) search.set("status", query.status);
    if (query.kind) search.set("kind", query.kind);

    const response = await fetch(
      `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/categories/manage/page?${search}`,
      {
        ...(cookie ? { headers: { cookie } } : {}),
        cache: "no-store",
      },
    );
    if (response.status === 401) return { kind: "unauthenticated" };
    if (response.status === 403) return { kind: "forbidden" };
    if (!response.ok) return { kind: "unavailable" };

    const result = CatalogCategoryPageSchema.safeParse(await response.json());
    return result.success ? { page: result.data } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function getManagedCategoryOptions() {
  return getCatalogCategoryList("options/manage");
}

async function getCatalogCategoryList(path: "manage" | "options/manage") {
  try {
    const cookie = (await headers()).get("cookie");
    const response = await fetch(
      `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/categories/${path}`,
      {
        ...(cookie ? { headers: { cookie } } : {}),
        cache: "no-store",
      },
    );
    if (response.status === 401) return { kind: "unauthenticated" as const };
    if (response.status === 403) return { kind: "forbidden" as const };
    if (!response.ok) return { kind: "unavailable" as const };

    const result = CatalogCategoryListSchema.safeParse(await response.json());
    return result.success
      ? { categories: result.data.categories }
      : { kind: "unavailable" as const };
  } catch {
    return { kind: "unavailable" as const };
  }
}

export const getPublicCatalogCategories = cache(
  async (): Promise<CatalogCategoryOption[]> => {
    try {
      const response = await fetch(
        `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/categories`,
        {
          next: {
            revalidate: PUBLIC_DATA_REVALIDATE_SECONDS,
            tags: [CATALOG_CACHE_TAG],
          },
        },
      );
      if (!response.ok) return [];

      const result = CatalogCategoryOptionsSchema.safeParse(
        await response.json(),
      );
      return result.success ? result.data.categories : [];
    } catch {
      return [];
    }
  },
);

export async function getManagedSizeGuides(
  query: CatalogSizeGuideListQuery,
): Promise<ManagedSizeGuidesResult> {
  try {
    const cookie = (await headers()).get("cookie");
    const search = new URLSearchParams({
      limit: String(query.limit),
      offset: String(query.offset),
    });
    if (query.search) search.set("search", query.search);
    if (query.categoryId) search.set("categoryId", query.categoryId);
    if (query.fit) search.set("fit", query.fit);
    if (query.measurementBasis) {
      search.set("measurementBasis", query.measurementBasis);
    }
    const response = await fetch(
      `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/size-guides/manage?${search}`,
      {
        ...(cookie ? { headers: { cookie } } : {}),
        cache: "no-store",
      },
    );
    if (response.status === 401) return { kind: "unauthenticated" };
    if (response.status === 403) return { kind: "forbidden" };
    if (!response.ok) return { kind: "unavailable" };

    const result = CatalogSizeGuidePageSchema.safeParse(await response.json());
    return result.success ? { page: result.data } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export type ManagedProductsResult =
  | { page: CatalogProductPage }
  | { kind: "unauthenticated" | "forbidden" | "unavailable" };

export async function getManagedProducts(
  query: CatalogProductListQuery,
): Promise<ManagedProductsResult> {
  try {
    const cookie = (await headers()).get("cookie");
    const search = new URLSearchParams({
      limit: String(query.limit),
      offset: String(query.offset),
    });
    if (query.search) search.set("search", query.search);
    if (query.categoryId) search.set("categoryId", query.categoryId);
    if (query.status) search.set("status", query.status);
    const response = await fetch(
      `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/products/manage?${search}`,
      {
        ...(cookie ? { headers: { cookie } } : {}),
        cache: "no-store",
      },
    );
    if (response.status === 401) return { kind: "unauthenticated" };
    if (response.status === 403) return { kind: "forbidden" };
    if (!response.ok) return { kind: "unavailable" };

    const result = CatalogProductPageSchema.safeParse(await response.json());
    return result.success ? { page: result.data } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export type ManagedProductResult =
  | { product: CatalogManagedProductDetail }
  | { kind: "unauthenticated" | "forbidden" | "not-found" | "unavailable" };

export async function getManagedProduct(
  productId: string,
): Promise<ManagedProductResult> {
  if (!CatalogProductIdSchema.safeParse(productId).success) {
    return { kind: "not-found" };
  }

  try {
    const cookie = (await headers()).get("cookie");
    const response = await fetch(
      `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/products/manage/${encodeURIComponent(productId)}`,
      {
        ...(cookie ? { headers: { cookie } } : {}),
        cache: "no-store",
      },
    );
    if (response.status === 401) return { kind: "unauthenticated" };
    if (response.status === 403) return { kind: "forbidden" };
    if (response.status === 404) return { kind: "not-found" };
    if (!response.ok) return { kind: "unavailable" };

    const result = CatalogManagedProductDetailSchema.safeParse(
      await response.json(),
    );
    return result.success ? { product: result.data } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export type ManagedSizeGuideResult =
  | { guide: CatalogManagedSizeGuide }
  | { kind: "unauthenticated" | "forbidden" | "not-found" | "unavailable" };

export async function getManagedSizeGuide(
  guideId: string,
): Promise<ManagedSizeGuideResult> {
  try {
    const cookie = (await headers()).get("cookie");
    const response = await fetch(
      `${apiBaseUrl()}${API_V1_BASE_PATH}/catalog/size-guides/manage/${encodeURIComponent(guideId)}`,
      {
        ...(cookie ? { headers: { cookie } } : {}),
        cache: "no-store",
      },
    );
    if (response.status === 401) return { kind: "unauthenticated" };
    if (response.status === 403) return { kind: "forbidden" };
    if (response.status === 404 || response.status === 400) {
      return { kind: "not-found" };
    }
    if (!response.ok) return { kind: "unavailable" };

    const result = CatalogManagedSizeGuideSchema.safeParse(
      await response.json(),
    );
    return result.success ? { guide: result.data } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}
