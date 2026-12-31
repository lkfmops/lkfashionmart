import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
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
  catalogPageNumber,
  parsePublishedCatalogPageQuery,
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
  // Whole-category in-stock aggregate: page through every published
  // product in the category instead of sampling the newest 48, so the
  // count and price range in copy/FAQ/schema never describe a sample.
  // Sizes come from the scoped filter facets for the same category.
  const available: { name: string; priceBdt: number | null }[] = [];
  let sizes: string[] = [];
  let offset = 0;
  while (true) {
    const page = await getPublishedProducts(
      CatalogPublishedProductListQuerySchema.parse({
        category: slug,
        limit: 48,
        offset,
        sort: "newest",
      }),
    ).catch(() => null);
    if (!page) return available.length > 0 ? summaryOf(available, sizes) : null;
    if (offset === 0) sizes = page.filters?.sizes ?? [];
    for (const product of page.products) {
      if (product.inStock) {
        available.push({
          name: product.name,
          priceBdt: product.price?.amountBdt ?? null,
        });
      }
    }
    if (
      !page.hasMore ||
      page.nextOffset === null ||
      page.nextOffset <= offset
    ) {
      break;
    }
    offset = page.nextOffset;
  }
  return available.length > 0 ? summaryOf(available, sizes) : null;
}

function summaryOf(
  available: { name: string; priceBdt: number | null }[],
  sizes: string[],
): CategorySummary {
  const prices = available
    .map(({ priceBdt }) => priceBdt)
    .filter((amount): amount is number => typeof amount === "number");
  return {
    productCount: available.length,
    minPriceBdt: prices.length ? Math.min(...prices) : null,
    maxPriceBdt: prices.length ? Math.max(...prices) : null,
    sizes,
    // FAQ/copy only ever names the first few; keep one extra so the
    // "Featured now" label still triggers when more are available.
    productNames: available.slice(0, 7).map(({ name }) => name),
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
  if (result.kind === "redirect") {
    permanentRedirect(`/shop/categories/${result.slug}`);
  }

  const category = result.kind === "found" ? result.category : null;
  const seo = categorySeo(
    category?.name ?? slug.replaceAll("-", " "),
    defaults.settings.siteName,
    category ? await categorySummary(parsedSlug.data) : null,
  );
  const pathname = `/shop/categories/${parsedSlug.data}`;
  const canonical = catalogCanonical(pathname, query);
  const page = catalogPageNumber(pathname, query);
  const title = page ? `${seo.title} | Page ${page}` : seo.title;
  const baseDescription = category ? seo.description : defaults.description;
  const description = page
    ? `${baseDescription} Page ${page}.`
    : baseDescription;
  const keywords = seo.keywords;
  const image = category?.image
    ? {
        url: category.image.src,
        width: category.image.width,
        height: category.image.height,
        alt: `${category.name} category`,
      }
    : defaults.image;
  const parsedQuery = parsePublishedCatalogPageQuery(query);
  const listing =
    parsedQuery && result.kind === "found"
      ? await getPublishedProducts({
          ...parsedQuery,
          category: parsedSlug.data,
          sort: parsedQuery.sort ?? "updated-descending",
        }).catch(() => null)
      : null;
  const indexed =
    canonical !== null &&
    result.kind === "found" &&
    result.inStockProductCount > 0 &&
    (listing?.products.length ?? 0) > 0;
  // A filtered view with zero matches must not claim the whole
  // category's price range in its title/description.
  const hasFilters = Object.entries(query).some(
    ([key, value]) =>
      !["offset", "limit", "sort"].includes(key) &&
      value !== undefined &&
      value !== "" &&
      !(Array.isArray(value) && value.length === 0),
  );

  const zeroResult = hasFilters && (listing?.products.length ?? 0) === 0;
  const finalTitle = zeroResult
    ? `${category?.name ?? slug.replaceAll("-", " ")} | ${defaults.settings.siteName}`
    : title;
  const finalDescription = zeroResult
    ? `No matching products in ${category?.name ?? "this category"} right now at ${defaults.settings.siteName}. Browse the full category for available items with cash on delivery in Bangladesh.`
    : description;
  return {
    title: { absolute: finalTitle },
    description: finalDescription,
    keywords,
    ...(indexed
      ? { alternates: { canonical } }
      : { robots: { index: false, follow: true } }),
    openGraph: {
      type: "website",
      siteName: defaults.settings.siteName,
      title: finalTitle,
      description: finalDescription,
      url: canonical ?? pathname,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: finalTitle,
      description: finalDescription,
      images: [image],
    },
  };
}

export default async function StorefrontCategoryPage({
  params,
  searchParams,
}: CategoryPageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const parsedSlug = CatalogCategorySlugSchema.safeParse(slug);
  if (!parsedSlug.success) notFound();
  const category = await getStorefrontCategoryBySlug(parsedSlug.data);
  if (category.kind === "not-found") notFound();
  if (category.kind === "redirect") {
    permanentRedirect(`/shop/categories/${category.slug}`);
  }

  const name =
    category.kind === "found"
      ? category.category.name
      : slug.replaceAll("-", " ");
  // Visible copy and FAQ schema only for a real, stocked category: an
  // empty category is noindex, and an unavailable catalog must not gain
  // marketing copy or structured data it cannot back up. A filtered
  // listing (audience/type/colour/size/price/search) is not the category
  // landing page, so its guide and FAQ must not describe the unfiltered
  // category; pagination and sorting alone keep the guide.
  const hasListingFilters = Object.entries(query).some(
    ([key, value]) =>
      !["offset", "limit", "sort"].includes(key) &&
      value !== undefined &&
      value !== "" &&
      !(Array.isArray(value) && value.length === 0),
  );
  const showCategoryCopy =
    category.kind === "found" &&
    category.inStockProductCount > 0 &&
    !hasListingFilters;
  // Breadcrumb follows the real category hierarchy from admin data:
  // Home > Shop > every ancestor (root first) > this category. A root
  // category (e.g. production T-shirt) has no ancestor segment.
  const ancestorCategories: { name: string; slug: string }[] = [];
  if (category.kind === "found" && category.category.parentId) {
    const allCategories =
      (await getPublishedProductFilterOptions())?.categories ?? [];
    const byId = new Map(allCategories.map((entry) => [entry.id, entry]));
    const seen = new Set<string>([category.category.id]);
    let parentId: string | null = category.category.parentId;
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = byId.get(parentId);
      if (!parent) break;
      ancestorCategories.unshift({ name: parent.name, slug: parent.slug });
      parentId = parent.parentId;
    }
  }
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
          ...ancestorCategories.map((ancestor) => ({
            name: ancestor.name,
            path: `/shop/categories/${ancestor.slug}`,
          })),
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
              <div
                key={question}
                lang={/[\u0980-\u09FF]/.test(question) ? "bn" : undefined}
              >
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
