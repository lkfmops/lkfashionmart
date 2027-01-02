import type { CatalogPublishedCategoryOption } from "./products.js";

/**
 * Subcategory presentation rules shared by the storefront category page
 * (grouped sections) and the header navigation (dropdown / mobile list).
 * Pure and data-driven: callers pass the published category options from
 * the catalog API, whose order is the admin category order, and these
 * helpers only select from them — no category name or slug is hardcoded.
 */

/** Products shown per subcategory section before "View all". */
export const SUBCATEGORY_SECTION_PREVIEW_LIMIT = 12;

/**
 * Direct child categories that hold published products, in API order.
 * Empty subcategories are hidden everywhere (sections, chips, dropdown)
 * so no link or heading leads to an empty listing.
 */
export function subcategoryOptions(
  categories: readonly CatalogPublishedCategoryOption[],
  parentId: string,
): CatalogPublishedCategoryOption[] {
  return categories.filter(
    (category) =>
      category.parentId === parentId && category.publishedProductCount > 0,
  );
}

/**
 * Category slug named by a storefront category href
 * ("/shop/categories/kids"), or null for any other href. Query strings,
 * hashes and a trailing slash do not change which category a nav item
 * points at; nested paths are not category pages.
 */
export function categorySlugFromHref(href: string): string | null {
  const pathname = href.split(/[?#]/, 1)[0] ?? "";
  const match = /^\/shop\/categories\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(
    pathname,
  );
  return match?.[1] ?? null;
}

/**
 * Subcategories to offer under a header navigation item: the stocked
 * children of the category its href points at, or none when the item is
 * not a category link or the category is a leaf.
 */
export function navSubcategoryOptions(
  categories: readonly CatalogPublishedCategoryOption[],
  href: string,
): CatalogPublishedCategoryOption[] {
  const slug = categorySlugFromHref(href);
  if (!slug) return [];
  const parent = categories.find((category) => category.slug === slug);
  return parent ? subcategoryOptions(categories, parent.id) : [];
}

/**
 * How many of a parent category's matching products sit outside its
 * manual subcategories (assigned to the parent itself, or scoped in by a
 * virtual collection). Virtual "combo_products" children overlap the
 * manual children, so only manual child totals are subtracted. The
 * result is an upper bound used to decide whether a direct-products
 * section needs looking for; it never goes negative.
 */
export function directSectionProductCount(
  parentTotalCount: number,
  childSections: readonly {
    category: Pick<CatalogPublishedCategoryOption, "membershipRule">;
    totalCount: number;
  }[],
): number {
  const inManualChildren = childSections
    .filter(
      ({ category }) => (category.membershipRule ?? "manual") === "manual",
    )
    .reduce((sum, { totalCount }) => sum + totalCount, 0);
  return Math.max(0, parentTotalCount - inManualChildren);
}
