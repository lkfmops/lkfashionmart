import type { Metadata } from "next";
import { PublishedProductListing } from "@/app/(storefront)/_components/published-product-listing";
import {
  catalogCanonical,
  catalogPageNumber,
  getPublishedProducts,
  parsePublishedCatalogPageQuery,
  type CatalogPageSearchParams,
} from "@/features/catalog/catalog-queries";
import { newArrivalsSeo } from "@/features/storefront/brand-info";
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
  const canonical = catalogCanonical("/shop/new", query);
  const parsedQuery = parsePublishedCatalogPageQuery(query);
  const listing =
    canonical && parsedQuery
      ? await getPublishedProducts({
          ...parsedQuery,
          sort: parsedQuery.sort ?? "newest",
        }).catch(() => null)
      : null;
  const indexed = canonical !== null && (listing?.products.length ?? 0) > 0;
  const seo = newArrivalsSeo(settings.siteName);
  const page = catalogPageNumber("/shop/new", query);
  const title = page ? `${seo.title} | Page ${page}` : seo.title;
  const description = page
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
      url: canonical ?? "/shop/new",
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

export default function NewArrivals({
  searchParams,
}: {
  searchParams: Promise<CatalogPageSearchParams>;
}) {
  return (
    <PublishedProductListing
      pathname="/shop/new"
      searchParams={searchParams}
      sort="newest"
      title="New arrivals"
    />
  );
}
