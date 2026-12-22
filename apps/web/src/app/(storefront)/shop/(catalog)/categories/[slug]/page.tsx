import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogCategorySlugSchema } from "@lkfashionmart/contracts";
import { PublishedProductListing } from "@/app/(storefront)/_components/published-product-listing";
import {
  getStorefrontCategoryBySlug,
  catalogCanonical,
  type CatalogPageSearchParams,
} from "@/features/catalog/catalog-queries";
import {
  breadcrumbJsonLd,
  categorySeo,
} from "@/features/storefront/brand-info";
import {
  getStorefrontMetadataDefaults,
  getStorefrontShareImage,
} from "@/features/storefront/storefront-metadata";
import { JsonLd } from "@/features/storefront/structured-data";
import { getStorefrontOrigin } from "@/lib/storefront-origin";

type CategoryPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<CatalogPageSearchParams>;
};

export async function generateMetadata({
  params,
  searchParams,
}: CategoryPageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const parsedSlug = CatalogCategorySlugSchema.safeParse(slug);
  if (!parsedSlug.success) notFound();

  const [result, defaults] = await Promise.all([
    getStorefrontCategoryBySlug(parsedSlug.data),
    getStorefrontMetadataDefaults(),
  ]);
  if (result.kind === "not-found") notFound();

  const category = result.kind === "found" ? result.category : null;
  const seo = categorySeo(
    category?.name ?? slug.replaceAll("-", " "),
    defaults.settings.siteName,
  );
  const title = seo.title;
  const description = category ? seo.description : defaults.description;
  const keywords = seo.keywords;
  const pathname = `/shop/categories/${parsedSlug.data}`;
  const canonical = catalogCanonical(pathname, query);
  const image = category?.image
    ? {
        url: category.image.src,
        width: category.image.width,
        height: category.image.height,
        alt: `${category.name} category`,
      }
    : getStorefrontShareImage(defaults.settings);
  const indexed =
    canonical !== null &&
    result.kind === "found" &&
    result.publishedProductCount > 0;

  return {
    title: { absolute: title },
    description,
    keywords,
    ...(indexed
      ? { alternates: { canonical } }
      : { robots: { index: false, follow: true } }),
    openGraph: {
      type: "website",
      siteName: defaults.settings.siteName,
      title,
      description,
      url: canonical ?? pathname,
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

export default async function StorefrontCategoryPage({
  params,
  searchParams,
}: CategoryPageProps) {
  const { slug } = await params;
  const parsedSlug = CatalogCategorySlugSchema.safeParse(slug);
  if (!parsedSlug.success) notFound();
  const category = await getStorefrontCategoryBySlug(parsedSlug.data);
  if (category.kind === "not-found") notFound();

  const name =
    category.kind === "found"
      ? category.category.name
      : slug.replaceAll("-", " ");

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(getStorefrontOrigin(), [
          { name: "Home", path: "/" },
          { name: "Shop", path: "/shop" },
          { name, path: `/shop/categories/${parsedSlug.data}` },
        ])}
      />
      <PublishedProductListing
        categorySlug={parsedSlug.data}
        pathname={`/shop/categories/${parsedSlug.data}`}
        resolvedCategory={category}
        searchParams={searchParams}
        title={name}
      />
    </>
  );
}
