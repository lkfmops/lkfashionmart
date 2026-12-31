"use server";

import { updateTag } from "next/cache";
import { getInitialAccess } from "@/features/auth/auth-session";
import {
  CATALOG_CACHE_TAG,
  catalogProductCacheTag,
} from "@/lib/public-data-cache";

const CATALOG_CACHE_PERMISSIONS = [
  "catalog.manage",
  "catalog.categories.manage",
  "inventory.manage",
] as const;

/**
 * Drop every public catalog response after an admin catalog mutation.
 *
 * Product detail, listings, filters/categories, homepage shelves, search
 * and the sitemap all read through the shared `catalog` Data Cache tag, so
 * one invalidation makes publish/unpublish, price, category, media, size
 * guide and stock edits visible immediately instead of after the public
 * data revalidate window. The per-product tag is also dropped for the
 * old/new slug when the caller knows it (slug renames).
 */
export async function revalidateCatalogCache(
  productSlugs: readonly string[] = [],
) {
  const access = await getInitialAccess();
  if (
    !access?.permissions.some((permission) =>
      CATALOG_CACHE_PERMISSIONS.includes(
        permission as (typeof CATALOG_CACHE_PERMISSIONS)[number],
      ),
    )
  ) {
    return;
  }

  updateTag(CATALOG_CACHE_TAG);
  for (const slug of new Set(productSlugs)) {
    if (slug) updateTag(catalogProductCacheTag(slug));
  }
}
