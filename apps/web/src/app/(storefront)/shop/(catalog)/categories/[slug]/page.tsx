import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CatalogCategorySlugSchema,
  CatalogPublishedProductListQuerySchema,
} from "@lkfashionmart/contracts";
import { PublishedProductListing } from "@/app/(storefront)/_components/published-product-listing";
import {
  getPublishedProductFilterOptions,
  getPublishedProducts,
  getStorefrontCategoryBySlug,
  catalogCanonical,
  type CatalogPageSearchParams,
} from "@/features/catalog/catalog-queries";
import {
  breadcrumbJsonLd,
  categoryFaqs,
  categorySeo,
  faqJsonLd,
  formatBdt,
  sortSizes,
  type CategorySummary,
} from "@/features/storefront/brand-info";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";
import { JsonLd } from "@/features/storefront/structured-data";
import { getStorefrontOrigin } from "@/lib/storefront-origin";

type CategoryPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<CatalogPageSearchParams>;
};

async function categoryProducts(slug: string, limit: number) {
  return getPublishedProducts(
    CatalogPublishedProductListQuerySchema.parse({
      category: slug,
      limit,
      offset: 0,
      sort: "newest",
    }),
  ).catch(() => null);
}

async function categorySummary(slug: string): Promise<CategorySummary | null> {
  const page = await categoryProducts(slug, 48);
  if (!page || page.products.length === 0) return null;
  const available = page.products.filter((product) => product.inStock);
  const prices = available
    .map((product) => product.price?.amountBdt)
    .filter((amount): amount is number => typeof amount === "number");
  return {
    productCount: available.length,
    minPriceBdt: prices.length ? Math.min(...prices) : null,
    maxPriceBdt: prices.length ? Math.max(...prices) : null,
    sizes: page.filters?.sizes ?? [],
    productNames: available.map((product) => product.name),
  };
}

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
    category ? await categorySummary(parsedSlug.data) : null,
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
    : defaults.image;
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
  const parentCategory =
    category.kind === "found" && category.category.parentId
      ? (await getPublishedProductFilterOptions())?.categories.find(
          (candidate) => candidate.id === category.category.parentId,
        )
      : undefined;
  const [summary, settings] = await Promise.all([
    showCategoryCopy ? categorySummary(parsedSlug.data) : null,
    getPublicStorefrontSettings(),
  ]);
  // FAQ/trust copy reads brand facts (name, phone, address, hours) from settings.
  const faqs = categoryFaqs(name, summary, settings);
  const linkedPage = showCategoryCopy
    ? await categoryProducts(parsedSlug.data, 48)
    : null;
  const availableProducts = (linkedPage?.products ?? []).filter(
    (product) => product.inStock,
  );
  const linkedProducts = availableProducts.slice(0, 6);
  const linkedLabel =
    availableProducts.length > linkedProducts.length
      ? "Featured now: "
      : "Available now: ";

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(getStorefrontOrigin(), [
          { name: "Home", path: "/" },
          { name: "Shop", path: "/shop" },
          ...(parentCategory
            ? [
                {
                  name: parentCategory.name,
                  path: `/shop/categories/${parentCategory.slug}`,
                },
              ]
            : []),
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
            {name} at {settings.siteName}
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Shop {name} online in Bangladesh at {settings.siteName}
            {summary?.minPriceBdt
              ? ` from ${formatBdt(summary.minPriceBdt)}`
              : ""}
            {summary?.sizes.length
              ? `, sizes ${sortSizes(summary.sizes).join(", ")}`
              : ""}
            .{" "}
            {linkedProducts.map((product, index) => (
              <span key={product.id}>
                {index > 0 ? ", " : linkedLabel}
                <Link
                  className="text-primary hover:text-primary/80"
                  href={`/shop/products/${product.slug}`}
                >
                  {product.name}
                </Link>
              </span>
            ))}
            {linkedProducts.length > 0 ? ". " : ""}Order on this website with
            cash on delivery across Bangladesh; the delivery charge depends on
            your area and is shown at checkout, and we call to confirm before
            courier dispatch.
          </p>
          <p className="mt-3 text-sm leading-6 text-muted-foreground" lang="bn">
            বাংলাদেশে অনলাইনে {name} কিনুন {settings.siteName} থেকে
            {summary?.minPriceBdt
              ? `, দাম শুরু ${formatBdt(summary.minPriceBdt)}`
              : ""}
            । সারা বাংলাদেশে ক্যাশ অন ডেলিভারি।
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
            aria-label={`More from ${settings.siteName}`}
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
