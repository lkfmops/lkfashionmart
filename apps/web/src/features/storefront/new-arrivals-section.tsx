import Link from "next/link";
import type {
  CatalogAudience,
  CatalogPublishedProductListQuery,
  CatalogPublishedProductPage,
} from "@lkfashionmart/contracts";
import { Heading } from "@/components/ui/heading";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ProductCard,
  ProductCardSkeleton,
} from "@/features/catalog/product-card";

const audiences: { value: CatalogAudience | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "unisex", label: "Unisex" },
  { value: "men", label: "Men" },
  { value: "women", label: "Women" },
];

const gridClassName =
  "grid grid-cols-2 gap-x-2 gap-y-5 sm:grid-cols-3 sm:gap-x-3 sm:gap-y-6 lg:grid-cols-4 lg:gap-x-4 xl:grid-cols-5";

/** Holds the section's place while the homepage streams its products. */
export function NewArrivalsSkeleton({ count }: { count: number }) {
  return (
    <div aria-hidden="true" className="py-10 sm:py-14">
      <Skeleton className="mx-auto mb-6 h-9 w-48 sm:mb-7" />
      <Skeleton className="mx-auto mb-7 h-8 w-72 max-w-full rounded-full sm:mb-8" />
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

export function NewArrivalsSection({
  query,
  page,
}: {
  query: CatalogPublishedProductListQuery;
  page: CatalogPublishedProductPage | null;
}) {
  return (
    <section aria-labelledby="new-arrivals-title" className="py-10 sm:py-14">
      <div className="relative mb-6 flex min-h-9 items-center justify-center sm:mb-7">
        <Heading as="h2" id="new-arrivals-title" variant="section">
          New Arrivals
        </Heading>
        <Link
          className="absolute right-0 rounded-sm text-sm font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href="/shop"
        >
          See all
        </Link>
      </div>

      <nav
        aria-label="Shop new arrivals by audience"
        className="mb-7 flex flex-wrap justify-center gap-2.5 sm:mb-8 sm:gap-4"
      >
        {audiences.map(({ value, label }) => {
          const selected = value === query.audience;
          return (
            <Link
              aria-current={selected ? "page" : undefined}
              className={`rounded-full border px-5 py-2 text-xs font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-background text-foreground hover:border-primary hover:text-primary"
              }`}
              href={value ? `/?audience=${value}` : "/"}
              key={label}
              prefetch={false}
              scroll={false}
            >
              {label}
            </Link>
          );
        })}
      </nav>

      {page && page.products.length > 0 ? (
        // A preview: "See all" leads to the full list, so the homepage stays
        // short enough to reach its footer.
        <ul aria-label="New arrivals" className={gridClassName}>
          {page.products.map((product) => (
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
          {!page
            ? "New arrivals are temporarily unavailable. Please try again shortly."
            : query.audience
              ? "No new arrivals are available for this audience yet."
              : "No new arrivals are available yet."}
        </p>
      )}
    </section>
  );
}
