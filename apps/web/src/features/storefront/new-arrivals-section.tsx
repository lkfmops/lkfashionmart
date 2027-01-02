import Link from "next/link";
import type {
  CatalogAudience,
  CatalogPublishedProductListItem,
} from "@lkfashionmart/contracts";
import { Heading } from "@/components/ui/heading";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ProductCard,
  ProductCardSkeleton,
} from "@/features/catalog/product-card";

/** The homepage rows of products, in the order they appear. */
// Kids & ladies centric positioning (owner decision 2026-12-31):
// kids first, ladies second; men's/unisex shelves stay, secondary.
// Shelves with no in-stock products hide themselves, so an empty
// ladies catalog never renders an empty claim.
export const homepageAudiences: [CatalogAudience, string][] = [
  ["kids", "Kids"],
  ["women", "Women"],
  ["men", "Men"],
  ["unisex", "Unisex"],
];

// Six columns on desktop, stepping down on narrower screens so cards
// stay readable; twelve products fill two desktop rows.
const gridClassName =
  "grid grid-cols-2 gap-x-1 gap-y-3 sm:gap-x-1.5 sm:gap-y-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-2 xl:grid-cols-6";

/**
 * How many of `available` products a row shows: up to `max` in whole
 * desktop rows of six, or all of them when there are fewer than six.
 */
export function shelfCount(available: number, max: number): number {
  return available < 6 ? available : Math.min(max, available - (available % 6));
}

/**
 * Buyable products first, keeping the newest-first order inside each
 * group, so a sold-out newest batch never fills a homepage shelf while
 * in-stock products sit below it.
 */
export function inStockFirst(
  products: CatalogPublishedProductListItem[],
): CatalogPublishedProductListItem[] {
  return [
    ...products.filter(({ inStock }) => inStock),
    ...products.filter(({ inStock }) => !inStock),
  ];
}

/** Holds the section's place while the homepage streams its products. */
export function NewArrivalsSkeleton({ count }: { count: number }) {
  return (
    <div aria-hidden="true">
      <Skeleton className="mb-5 h-9 w-48 sm:mb-6" />
      <ul className={gridClassName}>
        {Array.from({ length: count }, (_, index) => (
          <li className="min-w-0" key={index}>
            <ProductCardSkeleton />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Names put the colour after a spaced dash: "Full-Zip Jacket - Ash". */
function designName(product: CatalogPublishedProductListItem): string {
  const [design = product.name] = product.name.split(/\s[–-]\s/);
  return design.trim().toLowerCase();
}

/**
 * Picks a varied preview from the newest products, so one batch of colour
 * variants cannot fill it: first one design per category, then a second
 * design, then a second colour, then whatever is newest. Subcategories count
 * under their parent, so all jackets share one category.
 */
export function pickVaried(
  products: CatalogPublishedProductListItem[],
  count: number,
): CatalogPublishedProductListItem[] {
  const picked: CatalogPublishedProductListItem[] = [];
  const perCategory = new Map<string, number>();
  const designs = new Set<string>();
  const passes: [categoryLimit: number, newDesignOnly: boolean][] = [
    [1, true],
    [2, true],
    [2, false],
    [count, false],
  ];
  for (const [categoryLimit, newDesignOnly] of passes) {
    for (const product of products) {
      if (picked.length === count) return picked;
      const category =
        product.category?.parentId ?? product.category?.id ?? product.id;
      const design = designName(product);
      if (
        picked.includes(product) ||
        (perCategory.get(category) ?? 0) >= categoryLimit ||
        (newDesignOnly && designs.has(design))
      ) {
        continue;
      }
      picked.push(product);
      perCategory.set(category, (perCategory.get(category) ?? 0) + 1);
      designs.add(design);
    }
  }
  return picked;
}

/**
 * A homepage row of product cards. "See all" leads to the full list, so the
 * homepage stays short enough to reach its footer.
 */
export function ProductShelf({
  id,
  title,
  href,
  products,
  emptyMessage,
}: {
  id: string;
  title: string;
  href: string;
  products: CatalogPublishedProductListItem[];
  emptyMessage?: string;
}) {
  return (
    <section aria-labelledby={id}>
      {/* Title and "See all" sit on the grid's own edges. */}
      <div className="relative mb-5 flex min-h-9 items-center justify-start sm:mb-6">
        <Heading as="h2" id={id} variant="section">
          {title}
        </Heading>
        <Link
          className="absolute right-0 rounded-sm py-2 text-sm font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href={href}
        >
          See all<span className="sr-only"> {title}</span>
        </Link>
      </div>
      {products.length > 0 ? (
        <ul aria-label={title} className={gridClassName}>
          {products.map((product) => (
            <li className="min-w-0" key={product.id}>
              <ProductCard product={product} headingLevel="h3" />
            </li>
          ))}
        </ul>
      ) : (
        <p
          className="py-8 text-center text-sm text-muted-foreground"
          role="status"
        >
          {emptyMessage}
        </p>
      )}
    </section>
  );
}
