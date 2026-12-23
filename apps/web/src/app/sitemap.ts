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
  const seenSlugs = new Set<string>();
  let offset = 0;

  while (true) {
    const page = await getPublishedProducts({
      limit: MAX_PUBLIC_CATALOG_PAGE_SIZE,
      offset,
    });
    if (!page) {
      throw new Error(
        "Published products could not be loaded for the sitemap.",
      );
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
        entries.push({
          url: new URL(`/shop/categories/${category.slug}`, origin).toString(),
          // The category image is otherwise only an Open Graph / homepage
          // grid image, so list it here for Google Images discovery.
          ...(category.image
            ? {
                images: [new URL(category.image.src, origin).toString()],
              }
            : {}),
        });
      }
    }

    for (const product of page.products) {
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
      throw new Error(
        "Published product pagination did not advance for sitemap generation.",
      );
    }
    offset = page.nextOffset;
  }
}
