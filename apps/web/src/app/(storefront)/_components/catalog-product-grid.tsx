"use client";

import { useState, type ReactNode } from "react";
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

export function CatalogProductGrid({
  toolbar,
  page,
  query,
  pathname,
  groupCombos = false,
}: {
  toolbar: ReactNode;
  page: CatalogPublishedProductPage;
  query: CatalogPublishedProductListQuery;
  pathname: string;
  groupCombos?: boolean;
}) {
  const [columns, setColumns] = useState<ColumnCount>(4);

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
      <InfiniteProductGrid
        key={productParams(query).toString()}
        page={page}
        query={query}
        pathname={pathname}
        groupCombos={groupCombos}
        className={`mt-5 grid gap-x-1 gap-y-3 sm:gap-x-1.5 sm:gap-y-4 lg:gap-x-2 ${columnClasses[columns]}`}
      />
    </>
  );
}
