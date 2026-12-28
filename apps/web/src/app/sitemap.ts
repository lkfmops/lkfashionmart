import type { MetadataRoute } from "next";
import { MAX_PUBLIC_CATALOG_PAGE_SIZE } from "@lkfashionmart/contracts";
import { getPublishedProducts } from "@/features/catalog/catalog-queries";
import { legalPages } from "@/features/legal/legal-page";
import { getStorefrontOrigin } from "@/lib/storefront-origin";

const MAX_SITEMAP_URLS = 50_000;

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getStorefrontOrigin();
  const entries: MetadataRoute.Sitemap = [
    { url: new URL("/", origin).toString() },
    { url: new URL("/shop", origin).toString() },
    { url: new URL("/shop/new", origin).toString() },
    { url: new URL("/about", origin).toString() },
    { url: new URL("/contact", origin).toString() },
    { url: new URL("/delivery", origin).toString() },
    ...legalPages.map(({ href }) => ({
      url: new URL(href, origin).toString(),
    })),
  ];
  const seenCategorySlugs = new Set<string>();
  const categoryEntryBySlug = new Map<string, MetadataRoute.Sitemap[number]>();
  const seenSlugs = new Set<string>();
  let offset = 0;

  while (true) {
    const page = await getPublishedProducts({
      limit: MAX_PUBLIC_CATALOG_PAGE_SIZE,
      offset,
    }).catch(() => null);
    if (!page) {
      // Resilience: an API outage must not turn the sitemap into a 500.
      // Serve static entries plus whatever already loaded; the next
      // successful fetch restores the full catalog list.
      return entries;
    }

    if (offset === 0) {
      for (const category of page.filters?.categories ?? []) {
        if (seenCategorySlugs.has(category.slug)) continue;
        if (entries.length >= MAX_SITEMAP_URLS) {
          throw new Error(
            "The storefront sitemap exceeded 50,000 URLs and must be split into multiple sitemap files.",
          );
        }
        seenCategorySlugs.add(category.slug);
        const categoryEntry: MetadataRoute.Sitemap[number] = {
          url: new URL(`/shop/categories/${category.slug}`, origin).toString(),
          // The category image is otherwise only an Open Graph / homepage
          // grid image, so list it here for Google Images discovery.
          ...(category.image
            ? {
                images: [new URL(category.image.src, origin).toString()],
              }
            : {}),
        };
        categoryEntryBySlug.set(category.slug, categoryEntry);
        entries.push(categoryEntry);
      }
    }

    for (const product of page.products) {
      // Category lastmod from its newest primary-category product;
      // virtual/combo collections keep no invented date.
      const categoryEntry = product.category
        ? categoryEntryBySlug.get(product.category.slug)
        : undefined;
      if (categoryEntry) {
        const updated = new Date(product.updatedAt);
        if (
          !categoryEntry.lastModified ||
          updated > new Date(categoryEntry.lastModified)
        ) {
          categoryEntry.lastModified = updated;
        }
      }
      if (seenSlugs.has(product.slug)) continue;
      if (entries.length >= MAX_SITEMAP_URLS) {
        throw new Error(
          "The storefront sitemap exceeded 50,000 URLs and must be split into multiple sitemap files.",
        );
      }
      seenSlugs.add(product.slug);
      entries.push({
        url: new URL(`/shop/products/${product.slug}`, origin).toString(),
        lastModified: new Date(product.updatedAt),
        // List every product image (deduplicated), not just the lead
        // image, so Google Images can discover the full gallery.
        // Google accepts at most 1,000 images per sitemap URL.
        ...(product.images.length > 0
          ? {
              images: [
                ...new Set(
                  product.images.map(({ detail }) =>
                    new URL(detail.src, origin).toString(),
                  ),
                ),
              ].slice(0, 1000),
            }
          : {}),
      });
    }

    if (!page.hasMore) return entries;
    if (page.nextOffset === null || page.nextOffset <= offset) {
      // Pagination stall: keep what loaded instead of failing the file.
      return entries;
    }
    offset = page.nextOffset;
  }
}
