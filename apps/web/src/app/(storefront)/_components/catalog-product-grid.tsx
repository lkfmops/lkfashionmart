"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Columns3, Columns4, LayoutGrid } from "lucide-react";
import type {
  CatalogPublishedProductListQuery,
  CatalogPublishedProductPage,
} from "@lkfashionmart/contracts";
import { InfiniteProductGrid } from "@/features/catalog/infinite-product-grid";
import { productParams } from "@/features/catalog/published-products";
import { Button } from "@/components/ui/button";

// Four columns on desktop by default on listing routes (shop, category
// and new-arrival pages); narrower screens step down so cards stay
// readable instead of shrinking to tiny columns on phones. Shoppers can
// still switch to three or six columns with the toggle.
const columnClasses = {
  3: "grid-cols-2 md:grid-cols-3",
  4: "grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
  6: "grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6",
} as const;

const columnOptions = [
  { count: 3, Icon: Columns3 },
  { count: 4, Icon: Columns4 },
  { count: 6, Icon: LayoutGrid },
] as const;

type ColumnCount = keyof typeof columnClasses;

/** One subcategory section on a parent category page. */
export type CatalogGridSection = {
  /** Stable key and heading id suffix (category slug). */
  key: string;
  label: string;
  /** Matching products in this subcategory (not just the ones shown). */
  totalCount: number;
  /** Subcategory page, carrying any active filters; null hides View all. */
  viewAllHref: string | null;
  page: CatalogPublishedProductPage;
  query: CatalogPublishedProductListQuery;
  /** Pathname the section's Load more / list analytics belong to. */
  pathname: string;
};

export function CatalogProductGrid({
  toolbar,
  page,
  query,
  pathname,
  groupCombos = false,
  sections,
}: {
  toolbar: ReactNode;
  page: CatalogPublishedProductPage;
  query: CatalogPublishedProductListQuery;
  pathname: string;
  groupCombos?: boolean;
  /**
   * When the category has stocked subcategories, products render in
   * labelled sections per subcategory instead of one mixed grid. The
   * toolbar, filters and column toggle stay shared above the sections.
   */
  sections?: CatalogGridSection[];
}) {
  const [columns, setColumns] = useState<ColumnCount>(4);
  const gridClassName = `mt-5 grid gap-x-1 gap-y-3 sm:gap-x-1.5 sm:gap-y-4 lg:gap-x-2 ${columnClasses[columns]}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-4">
        <div
          aria-label="Maximum product grid columns"
          className="hidden items-center gap-1 lg:flex"
          role="group"
        >
          {columnOptions.map(({ count, Icon }) => (
            <Button
              key={count}
              aria-label={`Show up to ${count} columns`}
              aria-pressed={columns === count}
              onClick={() => setColumns(count)}
              size="icon-lg"
              type="button"
              variant={columns === count ? "secondary" : "ghost"}
            >
              <Icon aria-hidden="true" />
            </Button>
          ))}
        </div>
        <div className="w-full min-w-0 lg:w-auto">{toolbar}</div>
      </div>
      {sections && sections.length > 0 ? (
        <div className="space-y-12">
          {sections.map((section, sectionIndex) => (
            <section
              aria-labelledby={`subcategory-${section.key}`}
              key={section.key}
            >
              <div className="mt-8 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2
                  className="text-xl font-semibold tracking-tight sm:text-2xl"
                  id={`subcategory-${section.key}`}
                >
                  {section.viewAllHref ? (
                    <Link
                      className="hover:text-primary hover:underline"
                      href={section.viewAllHref}
                    >
                      {section.label}
                    </Link>
                  ) : (
                    section.label
                  )}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    ({section.totalCount}{" "}
                    {section.totalCount === 1 ? "product" : "products"})
                  </span>
                </h2>
                {section.viewAllHref &&
                  section.totalCount > section.page.products.length && (
                    <Link
                      className="shrink-0 text-sm font-medium text-primary hover:text-primary/80"
                      href={section.viewAllHref}
                    >
                      View all {section.label} →
                    </Link>
                  )}
              </div>
              <InfiniteProductGrid
                key={`${section.key}:${productParams(section.query).toString()}`}
                page={section.page}
                query={section.query}
                pathname={section.pathname}
                manualLoadOnly
                cardHeadingLevel="h3"
                eagerCount={sectionIndex === 0 ? 4 : 0}
                className={gridClassName}
              />
            </section>
          ))}
        </div>
      ) : (
        <InfiniteProductGrid
          key={productParams(query).toString()}
          page={page}
          query={query}
          pathname={pathname}
          groupCombos={groupCombos}
          className={gridClassName}
        />
      )}
    </>
  );
}
