import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import {
  API_V1_BASE_PATH,
  ManagedReviewListQuerySchema,
  ManagedReviewPageSchema,
  ProductReviewsSchema,
  ReviewOrderContextSchema,
  ReviewTokenContextSchema,
  type ManagedReviewListQuery,
  type ManagedReviewPage,
  type ProductReviews,
  type ReviewOrderContext,
  type ReviewTokenContext,
} from "@lkfashionmart/contracts";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";
import { getClientIpHeaders } from "@/lib/client-ip-headers";
import {
  PUBLIC_DATA_REVALIDATE_SECONDS,
  productReviewsCacheTag,
} from "@/lib/public-data-cache";

export type ReviewsPageSearchParams = {
  limit?: string | string[];
  offset?: string | string[];
  status?: string | string[];
  rating?: string | string[];
  productId?: string | string[];
};

const defaultQuery = ManagedReviewListQuerySchema.parse({});

export function parseReviewsPageQuery(
  searchParams: ReviewsPageSearchParams,
): ManagedReviewListQuery {
  if (
    Array.isArray(searchParams.limit) ||
    Array.isArray(searchParams.offset) ||
    Array.isArray(searchParams.status) ||
    Array.isArray(searchParams.rating) ||
    Array.isArray(searchParams.productId)
  ) {
    return defaultQuery;
  }
  const result = ManagedReviewListQuerySchema.safeParse(searchParams);
  return result.success ? result.data : defaultQuery;
}

/**
 * Reviews must never break the buy page, but a failure must not silently
 * look like a genuine zero: log it server-side for alerting/monitoring.
 */
export const getProductReviews = cache(
  async (slug: string): Promise<ProductReviews | null> => {
    try {
      const response = await fetch(
        `${getApiInternalUrl()}${API_V1_BASE_PATH}/reviews/products/${encodeURIComponent(slug)}`,
        {
          next: {
            revalidate: PUBLIC_DATA_REVALIDATE_SECONDS,
            tags: [productReviewsCacheTag(slug)],
          },
        },
      );
      if (!response.ok) {
        console.error("product_reviews_fetch_failed", {
          slug,
          status: response.status,
        });
        return null;
      }
      const result = ProductReviewsSchema.safeParse(await response.json());
      if (!result.success) {
        console.error("product_reviews_parse_failed", { slug });
        return null;
      }
      return result.data;
    } catch (error) {
      console.error("product_reviews_fetch_failed", {
        slug,
        error: error instanceof Error ? error.message : "unknown",
      });
      return null;
    }
  },
);

export async function getReviewTokenContext(
  token: string,
): Promise<ReviewTokenContext | null> {
  const requestHeaders = await getClientIpHeaders();
  try {
    const response = await fetch(
      `${getApiInternalUrl()}${API_V1_BASE_PATH}/reviews/token/${encodeURIComponent(token)}`,
      { cache: "no-store", headers: requestHeaders },
    );
    if (!response.ok) return null;
    const result = ReviewTokenContextSchema.safeParse(await response.json());
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

type ManagedReviewsResult =
  | { page: ManagedReviewPage }
  | { kind: "unauthenticated" | "forbidden" | "unavailable" };

export async function getManagedReviews(
  query: ManagedReviewListQuery,
): Promise<ManagedReviewsResult> {
  try {
    const cookie = (await headers()).get("cookie");
    const search = new URLSearchParams({
      limit: String(query.limit),
      offset: String(query.offset),
      status: query.status,
      ...(query.rating !== undefined ? { rating: String(query.rating) } : {}),
      ...(query.productId !== undefined
        ? { productId: String(query.productId) }
        : {}),
    });
    const requestHeaders = new Headers();
    if (cookie) requestHeaders.set("cookie", cookie);
    const response = await fetch(
      `${getApiInternalUrl()}${API_V1_BASE_PATH}/reviews/manage?${search}`,
      { headers: requestHeaders, cache: "no-store" },
    );
    if (response.status === 401) return { kind: "unauthenticated" };
    if (response.status === 403) return { kind: "forbidden" };
    if (!response.ok) return { kind: "unavailable" };
    const page = ManagedReviewPageSchema.safeParse(await response.json());
    return page.success ? { page: page.data } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function getReviewOrderContext(
  token: string,
): Promise<ReviewOrderContext | null> {
  const requestHeaders = await getClientIpHeaders();
  try {
    const response = await fetch(
      `${getApiInternalUrl()}${API_V1_BASE_PATH}/reviews/order-token/${encodeURIComponent(token)}`,
      { cache: "no-store", headers: requestHeaders },
    );
    if (!response.ok) return null;
    const result = ReviewOrderContextSchema.safeParse(await response.json());
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
