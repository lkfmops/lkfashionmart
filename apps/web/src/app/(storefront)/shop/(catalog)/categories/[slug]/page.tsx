import type { Metadata } from "next";
import Link from "next/link";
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
  categoryFaqs,
  categorySeo,
  faqJsonLd,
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
  // Visible copy and FAQ schema only for a real, stocked category: an
  // empty category is noindex, and an unavailable catalog must not gain
  // marketing copy or structured data it cannot back up.
  const showCategoryCopy =
    category.kind === "found" && category.publishedProductCount > 0;
  const faqs = categoryFaqs(name);

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(getStorefrontOrigin(), [
          { name: "Home", path: "/" },
          { name: "Shop", path: "/shop" },
          { name, path: `/shop/categories/${parsedSlug.data}` },
        ])}
      />
      {showCategoryCopy && <JsonLd data={faqJsonLd(faqs)} />}
      <PublishedProductListing
        categorySlug={parsedSlug.data}
        pathname={`/shop/categories/${parsedSlug.data}`}
        resolvedCategory={category}
        searchParams={searchParams}
        title={name}
      />
      {showCategoryCopy && (
        <section
          aria-labelledby="category-guide-heading"
          className="mt-12 max-w-3xl border-t border-border pt-8"
        >
          <h2
            className="text-lg font-semibold tracking-tight"
            id="category-guide-heading"
          >
            {name} at LK Fashion Mart
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Shop {name} online in Bangladesh at LK Fashion Mart. Open a product
            to check its sizes, colours and price, order on this website with
            cash on delivery, or visit our showroom in Bhuighar, Narayanganj.
          </p>
          <div className="mt-6 space-y-5">
            {faqs.map(({ question, answer }) => (
              <div key={question}>
                <h3 className="text-sm font-medium">{question}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {answer}
                </p>
              </div>
            ))}
          </div>
          <nav
            aria-label="More from LK Fashion Mart"
            className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium"
          >
            <Link className="text-primary hover:text-primary/80" href="/shop">
              All products
            </Link>
            <Link
              className="text-primary hover:text-primary/80"
              href="/shop/new"
            >
              New arrivals
            </Link>
            <Link
              className="text-primary hover:text-primary/80"
              href="/refund-policy"
            >
              Refund policy
            </Link>
            <Link className="text-primary hover:text-primary/80" href="/about">
              About us
            </Link>
            <Link
              className="text-primary hover:text-primary/80"
              href="/contact"
            >
              Contact us
            </Link>
          </nav>
        </section>
      )}
    </>
  );
}
