import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { CatalogCategorySlugSchema } from "@lkfashionmart/contracts";
import {
  catalogCanonical,
  catalogPageNumber,
  getPublishedProducts,
  parsePublishedCatalogPageQuery,
  type CatalogPageSearchParams,
} from "@/features/catalog/catalog-queries";
import { PublishedProductListing } from "@/app/(storefront)/_components/published-product-listing";
import { shopSeo } from "@/features/storefront/brand-info";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<CatalogPageSearchParams>;
}): Promise<Metadata> {
  const [{ settings, image }, query] = await Promise.all([
    getStorefrontMetadataDefaults(),
    searchParams,
  ]);
  const canonical = catalogCanonical("/shop", query);
  const parsedQuery = parsePublishedCatalogPageQuery(query);
  const listing =
    canonical && parsedQuery
      ? await getPublishedProducts({
          ...parsedQuery,
          sort: parsedQuery.sort ?? "updated-descending",
        }).catch(() => null)
      : null;
  const indexed = canonical !== null && (listing?.products.length ?? 0) > 0;
  const seo = shopSeo(settings.siteName);
  const page = catalogPageNumber("/shop", query);
  const searchTerm =
    typeof query.search === "string" ? query.search.trim() : "";
  const title = searchTerm
    ? `Search results for "${searchTerm}" | ${settings.siteName}`
    : page
      ? `${seo.title} | Page ${page}`
      : seo.title;
  const description = searchTerm
    ? `Search results for "${searchTerm}" at ${settings.siteName}, with cash on delivery in Bangladesh.`
    : page
      ? `${seo.description} Page ${page}.`
      : seo.description;
  const keywords = seo.keywords;

  return {
    title: { absolute: title },
    description,
    keywords,
    ...(indexed && canonical
      ? { alternates: { canonical } }
      : { robots: { index: false, follow: true } }),
    openGraph: {
      type: "website",
      siteName: settings.siteName,
      title,
      description,
      url: canonical ?? "/shop",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function Products({
  searchParams,
}: {
  searchParams: Promise<CatalogPageSearchParams>;
}) {
  const query = await searchParams;
  const parsedQuery = parsePublishedCatalogPageQuery(query);
  const category = CatalogCategorySlugSchema.safeParse(parsedQuery?.category);

  if (category.success) {
    const filters = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (key === "category" || value === undefined) continue;
      for (const entry of Array.isArray(value) ? value : [value]) {
        filters.append(key, entry);
      }
    }
    const search = filters.toString();
    const href = `/shop/categories/${category.data}`;
    permanentRedirect(search ? `${href}?${search}` : href);
  }

  return (
    <PublishedProductListing
      pathname="/shop"
      searchParams={searchParams}
      title="Products"
    />
  );
}
