import Link from "next/link";
import { notFound } from "next/navigation";
import {
  DEFAULT_PUBLIC_CATALOG_PAGE_SIZE,
  directSectionProductCount,
  subcategoryOptions,
  SUBCATEGORY_SECTION_PREVIEW_LIMIT,
  type CatalogPublishedCategoryOption,
  type CatalogPublishedProductListQuery,
  type CatalogPublishedProductPage,
} from "@lkfashionmart/contracts";
import { buttonVariants } from "@/components/ui/button";
import {
  AudienceFilterChips,
  CatalogFilters,
  CatalogResultsToolbar,
  ProductTypeFilterChips,
} from "@/features/catalog/catalog-filters";
import { productPageHref } from "@/features/catalog/published-products";
import {
  CatalogProductGrid,
  type CatalogGridSection,
} from "./catalog-product-grid";
import {
  getPublishedProducts,
  getStorefrontCategoryBySlug,
  parsePublishedCatalogPageQuery,
  type CatalogPageSearchParams,
} from "@/features/catalog/catalog-queries";

type PublishedProductListingProps = {
  searchParams: Promise<CatalogPageSearchParams>;
  pathname: string;
  title: string;
  sort?: CatalogPublishedProductListQuery["sort"];
  categorySlug?: string;
  resolvedCategory?: Awaited<ReturnType<typeof getStorefrontCategoryBySlug>>;
};

export async function PublishedProductListing({
  searchParams,
  pathname,
  title,
  sort,
  categorySlug,
  resolvedCategory,
}: PublishedProductListingProps) {
  const parsedQuery = parsePublishedCatalogPageQuery(await searchParams);
  if (!parsedQuery) {
    const category = categorySlug
      ? (resolvedCategory ?? (await getStorefrontCategoryBySlug(categorySlug)))
      : null;
    if (category?.kind === "not-found") notFound();
    const listingTitle =
      category?.kind === "found" ? category.category.name : title;

    return <InvalidCatalogQuery pathname={pathname} title={listingTitle} />;
  }

  // Every canonical listing page uses the same page size. Loading up to
  // 100 products on category page 1 while ?offset=24 remained a separate
  // self-canonical subset duplicated the same products across indexed
  // URLs; load-more/Previous now walk one consistent pagination series.
  const query = {
    ...parsedQuery,
    ...(categorySlug ? { category: categorySlug } : {}),
    sort: parsedQuery.sort ?? sort ?? "updated-descending",
  };
  const page = await getPublishedProducts(query);
  const category = categorySlug
    ? (resolvedCategory ??
      (await getStorefrontCategoryBySlug(
        categorySlug,
        page?.filters?.categories,
      )))
    : null;
  if (category?.kind === "not-found") notFound();
  const listingTitle =
    category?.kind === "found" ? category.category.name : title;
  const hasActiveFilters = Boolean(
    query.audience ||
    query.type ||
    (!categorySlug && query.category) ||
    query.color ||
    query.size ||
    query.minPriceBdt !== undefined ||
    query.maxPriceBdt !== undefined ||
    query.inStockOnly,
  );
  const hasActiveCriteria = Boolean(query.search || hasActiveFilters);
  const categoryHasNoProducts =
    category?.kind === "found" && category.publishedProductCount === 0;
  const showCategoryEmptyState = Boolean(
    categorySlug && categoryHasNoProducts && !hasActiveCriteria,
  );
  const resultsToolbar = (
    <CatalogResultsToolbar
      options={page?.filters ?? null}
      pathname={pathname}
      categoryInPath={Boolean(categorySlug)}
      query={query}
      allowSort={!sort && page !== null && page.products.length > 0}
      resultCount={page?.totalCount}
    />
  );
  // A category with stocked subcategories shows one labelled section per
  // subcategory instead of a mixed grid. Offset pages keep the existing
  // paginated grid (they are the canonical series' later pages, reached
  // by URL); the grouped landing page links into each subcategory.
  const subcategories =
    categorySlug &&
    category?.kind === "found" &&
    page !== null &&
    page.totalCount > 0 &&
    query.offset === 0
      ? subcategoryOptions(page.filters?.categories ?? [], category.category.id)
      : [];
  const sections =
    subcategories.length > 0 && category?.kind === "found" && page !== null
      ? await buildSubcategorySections({
          subcategories,
          parentSlug: categorySlug as string,
          parentId: category.category.id,
          parentName: category.category.name,
          parentTotalCount: page.totalCount,
          query,
          hasActiveCriteria,
        })
      : undefined;
  return (
    <>
      <header className="mb-3 flex items-start justify-between gap-6">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {listingTitle}
        </h1>
        {categorySlug && !showCategoryEmptyState && (
          <Link
            className="mt-2 shrink-0 text-sm font-medium text-primary hover:text-primary/80"
            href="/shop"
          >
            ← All products
          </Link>
        )}
      </header>

      {categorySlug && category?.kind === "found" && !sections && (
        <SubcategoryChips
          categories={page?.filters?.categories ?? []}
          parentId={category.category.id}
        />
      )}
      {categorySlug && (
        <ProductTypeFilterChips
          productTypes={page?.filters?.productTypes ?? []}
          categoryInPath
          pathname={pathname}
          query={query}
        />
      )}
      <AudienceFilterChips
        audiences={page?.filters?.audiences ?? []}
        categoryInPath={Boolean(categorySlug)}
        pathname={pathname}
        query={query}
      />
      <CatalogFilters
        options={page?.filters ?? null}
        pathname={pathname}
        categoryInPath={Boolean(categorySlug)}
        query={query}
      >
        {page === null ? (
          <>
            {resultsToolbar}
            <p
              className="mt-5 rounded-xl border border-warning/30 bg-warning/10 p-5 text-warning"
              role="alert"
            >
              The catalog is temporarily unavailable. Please try again shortly.
            </p>
          </>
        ) : page.products.length === 0 || page.totalCount === 0 ? (
          // A zero total must never render a grid: a stale or inconsistent
          // page payload once showed unrelated products under
          // "0 products match your filters".
          <>
            {resultsToolbar}
            {showCategoryEmptyState ? (
              <div className="mt-6 flex flex-col items-center gap-4 text-center">
                <div className="space-y-2" role="status">
                  <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                    No products in this category yet
                  </h2>
                  <p className="mx-auto max-w-sm text-sm leading-6 text-muted-foreground">
                    See what’s available across the full catalog.
                  </p>
                </div>
                <Link className={buttonVariants({ size: "lg" })} href="/shop">
                  Browse all products
                </Link>
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center gap-4 px-4 py-8 text-center sm:py-10">
                <div className="space-y-2" role="status">
                  <h2 className="text-lg font-semibold text-foreground">
                    {hasActiveCriteria
                      ? "No matching products"
                      : "No products are available yet"}
                  </h2>
                  {hasActiveCriteria && (
                    <p className="mx-auto max-w-md text-sm leading-6 text-muted-foreground">
                      {query.search && hasActiveFilters
                        ? "Try a different search or clear the search and filters."
                        : query.search
                          ? "Try a different search or clear it."
                          : "Try adjusting or clearing the selected filters."}
                    </p>
                  )}
                </div>
                {hasActiveCriteria && (
                  <Link
                    className={buttonVariants({ variant: "outline" })}
                    href={pathname}
                  >
                    {query.search
                      ? `Clear search${hasActiveFilters ? " and filters" : ""}`
                      : "Clear filters"}
                  </Link>
                )}
              </div>
            )}
          </>
        ) : (
          <CatalogProductGrid
            toolbar={resultsToolbar}
            pathname={pathname}
            page={page}
            query={query}
            sections={sections}
            groupCombos={
              category?.kind === "found" &&
              category.category.membershipRule === "combo_products"
            }
          />
        )}
        {page && page.offset > 0 && (
          <Link
            className={buttonVariants({ variant: "link" })}
            href={productPageHref(
              pathname,
              query,
              Math.max(0, page.offset - page.limit),
            )}
            rel="prev"
          >
            Previous
          </Link>
        )}
      </CatalogFilters>
    </>
  );
}

function InvalidCatalogQuery({
  pathname,
  title,
}: {
  pathname: string;
  title: string;
}) {
  return (
    <>
      <header className="mb-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {title}
        </h1>
      </header>
      <p
        className="mt-8 rounded-xl border border-warning/30 bg-warning/10 p-5 text-warning"
        role="alert"
      >
        The search or filters in this URL are invalid. Clear them to load the
        catalog.
      </p>
      <Link
        className="mt-5 inline-block rounded-lg border border-input px-4 py-2.5 text-sm font-medium text-foreground hover:border-ring"
        href={pathname}
      >
        Clear search and filters
      </Link>
    </>
  );
}

function SubcategoryChips({
  categories,
  parentId,
}: {
  categories: CatalogPublishedCategoryOption[];
  parentId: string;
}) {
  const children = subcategoryOptions(categories, parentId);
  if (children.length === 0) return null;
  return (
    <nav aria-label="Subcategories" className="mb-4 flex flex-wrap gap-2">
      {children.map((child) => (
        <Link
          className="rounded-full border border-border px-3 py-1.5 text-sm font-medium hover:border-ring"
          href={`/shop/categories/${child.slug}`}
          key={child.id}
        >
          {child.name} ({child.publishedProductCount})
        </Link>
      ))}
    </nav>
  );
}

// Filtered sections show every match (grouped), fetched in API pages.
// The caps only bound pathological catalogs; section counts always come
// from the API total, and View all carries the filters either way.
const SECTION_FETCH_PAGE_SIZE = 48;
const MAX_SECTION_PRODUCTS = 480;
const MAX_DIRECT_SCAN_PRODUCTS = 960;

/**
 * One section per stocked subcategory, in category order. Without
 * search/filters each section previews the first
 * SUBCATEGORY_SECTION_PREVIEW_LIMIT products (sorted as selected) with
 * Load more / View all into the subcategory; with search/filters every
 * match is shown grouped and empty sections are hidden. Products that
 * sit in the parent itself get their own first section. Any failed
 * section fetch falls back to the plain mixed grid, so products are
 * never lost to a partial section load.
 */
async function buildSubcategorySections({
  subcategories,
  parentSlug,
  parentId,
  parentName,
  parentTotalCount,
  query,
  hasActiveCriteria,
}: {
  subcategories: CatalogPublishedCategoryOption[];
  parentSlug: string;
  parentId: string;
  parentName: string;
  parentTotalCount: number;
  query: CatalogPublishedProductListQuery;
  hasActiveCriteria: boolean;
}): Promise<CatalogGridSection[] | undefined> {
  const baseQuery = { ...query };
  delete baseQuery.cursor;

  const results = await Promise.all(
    subcategories.map(async (subcategory) => {
      const sectionQuery: CatalogPublishedProductListQuery = {
        ...baseQuery,
        category: subcategory.slug,
        offset: 0,
        limit: hasActiveCriteria
          ? SECTION_FETCH_PAGE_SIZE
          : SUBCATEGORY_SECTION_PREVIEW_LIMIT,
      };
      const first = await getPublishedProducts(sectionQuery);
      if (!first) return null;
      const page = hasActiveCriteria
        ? await fetchAllMatching(first, sectionQuery)
        : first;
      return { subcategory, sectionQuery, page };
    }),
  );
  if (results.some((result) => result === null)) return undefined;

  const sections: CatalogGridSection[] = results
    .filter(
      (result): result is NonNullable<typeof result> =>
        result !== null && result.page.totalCount > 0,
    )
    .map(({ subcategory, sectionQuery, page }) => {
      const subcategoryPathname = `/shop/categories/${subcategory.slug}`;
      return {
        key: subcategory.slug,
        label: subcategory.name,
        totalCount: page.totalCount,
        viewAllHref: productPageHref(
          subcategoryPathname,
          { ...sectionQuery, limit: DEFAULT_PUBLIC_CATALOG_PAGE_SIZE },
          0,
        ),
        page,
        query: sectionQuery,
        pathname: subcategoryPathname,
      };
    });

  const directCount = directSectionProductCount(
    parentTotalCount,
    results
      .filter((result): result is NonNullable<typeof result> => result !== null)
      .map(({ subcategory, page }) => ({
        category: subcategory,
        totalCount: page.totalCount,
      })),
  );
  if (directCount > 0) {
    const direct = await fetchDirectProducts(baseQuery, parentSlug, parentId);
    if (direct.products.length > 0) {
      sections.unshift({
        key: parentSlug,
        label: `More in ${parentName}`,
        totalCount: direct.complete ? direct.products.length : directCount,
        viewAllHref: null,
        page: direct.page,
        query: { ...baseQuery, category: parentSlug, offset: 0 },
        pathname: `/shop/categories/${parentSlug}`,
      });
    }
  }

  return sections.length > 0 ? sections : undefined;
}

/** Page through a filtered section until every match is loaded (capped). */
async function fetchAllMatching(
  first: CatalogPublishedProductPage,
  query: CatalogPublishedProductListQuery,
): Promise<CatalogPublishedProductPage> {
  const products = [...first.products];
  const seen = new Set(products.map((product) => product.id));
  let offset = first.nextOffset;
  while (
    offset !== null &&
    products.length < Math.min(first.totalCount, MAX_SECTION_PRODUCTS)
  ) {
    const next = await getPublishedProducts({ ...query, offset });
    if (!next || next.products.length === 0) break;
    for (const product of next.products) {
      if (!seen.has(product.id)) {
        seen.add(product.id);
        products.push(product);
      }
    }
    if (next.nextOffset === null || next.nextOffset <= offset) break;
    offset = next.nextOffset;
  }
  return {
    ...first,
    products,
    limit: Math.max(products.length, 1),
    hasMore: products.length < first.totalCount,
    nextOffset: null,
    nextCursor: null,
  };
}

/** Products assigned to the parent category itself, scanned in API pages. */
async function fetchDirectProducts(
  baseQuery: CatalogPublishedProductListQuery,
  parentSlug: string,
  parentId: string,
): Promise<{
  products: CatalogPublishedProductPage["products"];
  page: CatalogPublishedProductPage;
  complete: boolean;
}> {
  const products: CatalogPublishedProductPage["products"] = [];
  let first: CatalogPublishedProductPage | null = null;
  let scanned = 0;
  let offset = 0;
  let complete = false;
  while (scanned < MAX_DIRECT_SCAN_PRODUCTS) {
    const page = await getPublishedProducts({
      ...baseQuery,
      category: parentSlug,
      offset,
      limit: SECTION_FETCH_PAGE_SIZE,
    });
    if (!page) break;
    first ??= page;
    scanned += page.products.length;
    for (const product of page.products) {
      if (product.category?.id === parentId) products.push(product);
    }
    if (
      !page.hasMore ||
      page.nextOffset === null ||
      page.nextOffset <= offset
    ) {
      complete = true;
      break;
    }
    offset = page.nextOffset;
  }
  return {
    products,
    complete,
    page: {
      ...(first as CatalogPublishedProductPage),
      products,
      limit: Math.max(products.length, 1),
      totalCount: products.length,
      hasMore: false,
      nextOffset: null,
      nextCursor: null,
    },
  };
}
