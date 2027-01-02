import { Suspense } from "react";
import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import {
  CatalogCategorySlugSchema,
  CatalogPublishedProductListQuerySchema,
  MAX_PUBLIC_CATALOG_PAGE_SIZE,
  STOREFRONT_BANNER_PLACEMENT_HOME_HERO,
} from "@lkfashionmart/contracts";
import {
  getPublishedProducts,
  getPublishedProductFilterOptions,
  type CatalogPageSearchParams,
} from "@/features/catalog/catalog-queries";
import { HomepageCategorySection } from "@/features/storefront/homepage-category-section";
import { resolveHomepageCategories } from "@/features/storefront/homepage-categories";
import {
  homepageAudiences,
  inStockFirst,
  NewArrivalsSkeleton,
  pickVaried,
  ProductShelf,
  shelfCount,
} from "@/features/storefront/new-arrivals-section";
import { getPublicStorefrontBanners } from "@/features/storefront/storefront-banners";
import { StorefrontBanner } from "@/features/storefront/storefront-banner";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";

const HOMEPAGE_SHELF_SIZE = 12;

export async function generateMetadata(): Promise<Metadata> {
  const { settings, title, description, keywords, image } =
    await getStorefrontMetadataDefaults();
  return {
    title: { absolute: title },
    description,
    keywords,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: settings.siteName,
      title,
      description,
      url: "/",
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

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<CatalogPageSearchParams>;
}) {
  const query = await searchParams;
  const categorySlug = CatalogCategorySlugSchema.safeParse(query.category);
  if (categorySlug.success) {
    const filters = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (key === "category" || value === undefined) continue;
      for (const entry of Array.isArray(value) ? value : [value]) {
        filters.append(key, entry);
      }
    }
    const search = filters.toString();
    const href = `/shop/categories/${categorySlug.data}`;
    permanentRedirect(search ? `${href}?${search}` : href);
  }

  const settings = await getPublicStorefrontSettings();

  return (
    <>
      {/* The hero is a managed image, so the page heading is given here. */}
      <h1 className="sr-only">{`${settings.siteName} — Kids & Ladies Clothing in Bangladesh`}</h1>
      <div className="relative isolate overflow-hidden">
        {/* Not streamed: a hero arriving after the first paint would push
            the page down, and its image is the LCP element. */}
        <StorefrontHero />
      </div>
      <main className="bg-background py-8 text-foreground sm:py-12">
        {/* Streams after the hero instead of holding the whole page. */}
        <Suspense
          fallback={
            <div className="px-3 sm:px-4">
              <NewArrivalsSkeleton count={HOMEPAGE_SHELF_SIZE} />
            </div>
          }
        >
          <HomepageCatalog />
        </Suspense>
      </main>
    </>
  );
}

async function HomepageCatalog() {
  // One newest-first page for every row: New Arrivals and each audience take
  // a varied pick from it, and the category counts stay catalog-wide.
  const arrivalsQuery = CatalogPublishedProductListQuerySchema.parse({
    limit: MAX_PUBLIC_CATALOG_PAGE_SIZE,
    offset: 0,
    sort: "newest",
  });
  const [settings, newest] = await Promise.all([
    getPublicStorefrontSettings(),
    getPublishedProducts(arrivalsQuery),
  ]);
  let publishedCategories = newest?.filters?.categories ?? null;
  if (
    settings.homepageCategoriesEnabled &&
    settings.homepageCategoryIds.length > 0 &&
    publishedCategories === null
  ) {
    publishedCategories =
      (await getPublishedProductFilterOptions())?.categories ?? [];
  }
  const homepageCategories = resolveHomepageCategories(
    settings.homepageCategoriesEnabled,
    settings.homepageCategoryIds,
    publishedCategories ?? [],
  );

  const newestProducts = newest?.products ?? [];
  const arrivals = pickVaried(
    inStockFirst(newestProducts),
    shelfCount(newestProducts.length, HOMEPAGE_SHELF_SIZE),
  );
  const shown = new Set(arrivals.map(({ id }) => id));
  const audienceShelves = await Promise.all(
    homepageAudiences.map(async ([audience, title]) => {
      let products =
        newest?.products.filter((product) => product.audience === audience) ??
        [];
      const total =
        newest?.filters?.audiences.find((facet) => facet.audience === audience)
          ?.publishedProductCount ?? products.length;
      const unshown = () => products.filter(({ id }) => !shown.has(id));
      // The newest page holds every audience's newest products until the
      // catalog outgrows it; only then is an audience fetched on its own.
      if (
        products.length < total &&
        unshown().filter(({ inStock }) => inStock).length < HOMEPAGE_SHELF_SIZE
      ) {
        const page = await getPublishedProducts({
          ...arrivalsQuery,
          audience,
          limit: HOMEPAGE_SHELF_SIZE * 2,
        });
        products = page?.products ?? products;
      }
      // A product shows once on the page, unless its audience has no other.
      const fresh = unshown();
      const candidates = inStockFirst(fresh.length > 0 ? fresh : products);
      return {
        audience,
        title,
        // Kids has a real category landing; link the shelf there instead
        // of a noindex audience facet. Other audiences have no category,
        // so their facet view stays the honest destination.
        href:
          audience === "kids" &&
          (publishedCategories ?? []).some(({ slug }) => slug === "kids")
            ? "/shop/categories/kids"
            : `/shop?audience=${audience}`,
        // An audience with nothing buyable gets no shelf at all.
        products: candidates.some(({ inStock }) => inStock)
          ? pickVaried(
              candidates,
              shelfCount(candidates.length, HOMEPAGE_SHELF_SIZE),
            )
          : [],
      };
    }),
  );

  return (
    <>
      {/* Only the product shelves break out of the container (owner
          2027-01-02); category and every other section keep it. */}
      <div className="px-5">
        <div className="container mx-auto">
          <HomepageCategorySection categories={homepageCategories} />
        </div>
      </div>
      <div className="space-y-10 px-3 sm:space-y-12 sm:px-4">
        <ProductShelf
          emptyMessage={
            newest
              ? "No new arrivals are available yet."
              : "New arrivals are temporarily unavailable. Please try again shortly."
          }
          href="/shop/new"
          id="new-arrivals-title"
          products={arrivals}
          title="New Arrivals"
        />
        {audienceShelves.map(
          ({ audience, title, href, products }) =>
            products.length > 0 && (
              <ProductShelf
                href={href}
                id={`${audience}-shelf-title`}
                key={audience}
                products={products}
                title={title}
              />
            ),
        )}
      </div>
    </>
  );
}

async function StorefrontHero() {
  const banners = await getPublicStorefrontBanners(
    STOREFRONT_BANNER_PLACEMENT_HOME_HERO,
  );
  return <StorefrontBanner banners={banners} />;
}
