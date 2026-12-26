"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Form from "next/form";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { CatalogFormStatus } from "@/features/catalog/navigation-status";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DEFAULT_PUBLIC_CATALOG_PAGE_SIZE,
  type CatalogAudience,
  type CatalogAudienceFacet,
  type CatalogProductFilterOptions,
  type CatalogProductType,
  type CatalogProductTypeFacet,
  type CatalogPublishedProductListQuery,
} from "@lkfashionmart/contracts";
import { formatBdtPrice } from "@/lib/currency";
import { defaultCatalogSort } from "@/features/catalog/published-products";

interface CatalogFiltersProps {
  options: Pick<
    CatalogProductFilterOptions,
    "colors" | "sizes" | "priceRange"
  > | null;
  query: CatalogPublishedProductListQuery;
  pathname: string;
  categoryInPath?: boolean;
  allowSort?: boolean;
  children: ReactNode;
}

type FilterSelection = {
  audience: string | undefined;
  type: CatalogProductType | undefined;
  colors: readonly string[];
  sizes: readonly string[];
  minPriceBdt: number | undefined;
  maxPriceBdt: number | undefined;
};

function hasAvailableCatalogFilters(
  options: CatalogFiltersProps["options"],
): boolean {
  return Boolean(
    options &&
    (options.colors.length > 0 ||
      options.sizes.length > 0 ||
      options.priceRange),
  );
}

export function CatalogFilters({
  options,
  query,
  pathname,
  categoryInPath = false,
  children,
}: CatalogFiltersProps) {
  const currentQuery = useCurrentCatalogQuery(query);
  const showFilters = hasAvailableCatalogFilters(options);

  return (
    <div className="grid gap-6 lg:grid-cols-4 xl:gap-8">
      {showFilters && (
        <aside
          aria-label="Product filters"
          className="hidden min-w-0 lg:col-span-1 lg:block"
        >
          <h2 className="mb-3 mt-5 flex items-center gap-2 text-base font-semibold text-foreground">
            <SlidersHorizontal
              aria-hidden="true"
              className="size-4 text-muted-foreground"
            />
            Filters
          </h2>
          <FilterForm
            categoryInPath={categoryInPath}
            options={options}
            pathname={pathname}
            query={currentQuery}
          />
        </aside>
      )}
      <section
        aria-label="Product results"
        className={`min-w-0 ${showFilters ? "lg:col-span-3" : "lg:col-span-4"}`}
      >
        {children}
      </section>
    </div>
  );
}

const audienceChips: [CatalogAudience, string][] = [
  ["kids", "Kids"],
  ["men", "Men"],
  ["women", "Women"],
  ["unisex", "Unisex"],
];

/**
 * Audience shortcuts above the results, only for audiences that have
 * products and only when there is more than one to choose from. Counts cover
 * the whole page or category, so they are left out while a search or another
 * filter narrows the list.
 */
export function AudienceFilterChips({
  audiences,
  query,
  pathname,
  categoryInPath = false,
}: {
  audiences: CatalogAudienceFacet[];
  query: CatalogPublishedProductListQuery;
  pathname: string;
  categoryInPath?: boolean;
}) {
  const currentQuery = useCurrentCatalogQuery(query);
  if (audiences.length < 2 && !currentQuery.audience) return null;

  const narrowed = Boolean(
    currentQuery.search ||
    currentQuery.color?.length ||
    currentQuery.size?.length ||
    currentQuery.minPriceBdt !== undefined ||
    currentQuery.maxPriceBdt !== undefined,
  );
  const chips = [
    { audience: undefined, label: "All", count: undefined },
    ...audienceChips.flatMap(([audience, label]) => {
      const facet = audiences.find((option) => option.audience === audience);
      return facet
        ? [{ audience, label, count: facet.publishedProductCount }]
        : [];
    }),
  ];

  return (
    // Stays in reach on phones while the list scrolls under it.
    <nav
      aria-label="Shop by audience"
      className="sticky top-0 z-20 -mx-5 mb-3 flex gap-2 overflow-x-auto bg-background px-5 py-2 lg:static lg:mx-0 lg:flex-wrap lg:px-0"
    >
      {chips.map(({ audience, label, count }) => {
        const current = audience === currentQuery.audience;
        return (
          <Link
            aria-current={current ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              current
                ? "border-primary bg-primary text-primary-foreground"
                : "border-input bg-background text-foreground hover:border-primary hover:text-primary"
            }`}
            href={getCatalogHref(pathname, currentQuery, categoryInPath, {
              audience,
              type: currentQuery.type,
              colors: currentQuery.color ?? [],
              sizes: currentQuery.size ?? [],
              minPriceBdt: currentQuery.minPriceBdt,
              maxPriceBdt: currentQuery.maxPriceBdt,
            })}
            key={label}
          >
            {label}
            {count !== undefined && !narrowed && (
              <span className="font-normal tabular-nums">
                {" "}
                {count}
                <span className="sr-only"> products</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

const productTypeChips: [CatalogProductType | undefined, string][] = [
  [undefined, "All"],
  ["single", "Singles"],
  ["combo", "Combos"],
];

/**
 * Singles/Combos shortcuts on a category route. Counts are the distinct
 * products in this category's membership; they are left out while a search
 * or another filter narrows the list. The All chip is the canonical
 * category URL; Singles/Combos carry only the type facet.
 */
export function ProductTypeFilterChips({
  productTypes,
  query,
  pathname,
  categoryInPath = false,
}: {
  productTypes: CatalogProductTypeFacet[];
  query: CatalogPublishedProductListQuery;
  pathname: string;
  categoryInPath?: boolean;
}) {
  const currentQuery = useCurrentCatalogQuery(query);
  const hasSingle = productTypes.some(
    ({ productType }) => productType === "single",
  );
  const hasCombo = productTypes.some(
    ({ productType }) => productType === "combo",
  );
  if ((!hasSingle || !hasCombo) && !currentQuery.type) return null;

  const narrowed = Boolean(
    currentQuery.search ||
    currentQuery.audience ||
    currentQuery.color?.length ||
    currentQuery.size?.length ||
    currentQuery.minPriceBdt !== undefined ||
    currentQuery.maxPriceBdt !== undefined,
  );
  const total = productTypes.reduce(
    (sum, { publishedProductCount }) => sum + publishedProductCount,
    0,
  );

  return (
    <nav
      aria-label="Filter by product type"
      className="mb-3 flex gap-2 overflow-x-auto py-1 lg:flex-wrap"
    >
      {productTypeChips.map(([type, label]) => {
        const current = type === currentQuery.type;
        const count =
          type === undefined
            ? total
            : (productTypes.find(({ productType }) => productType === type)
                ?.publishedProductCount ?? 0);
        return (
          <Link
            aria-current={current ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              current
                ? "border-primary bg-primary text-primary-foreground"
                : "border-input bg-background text-foreground hover:border-primary hover:text-primary"
            }`}
            href={getCatalogHref(pathname, currentQuery, categoryInPath, {
              audience: currentQuery.audience,
              type,
              colors: currentQuery.color ?? [],
              sizes: currentQuery.size ?? [],
              minPriceBdt: currentQuery.minPriceBdt,
              maxPriceBdt: currentQuery.maxPriceBdt,
            })}
            key={label}
          >
            {label}
            {!narrowed && count > 0 && (
              <span className="font-normal tabular-nums">
                {" "}
                {count}
                <span className="sr-only"> products</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function CatalogResultsToolbar({
  options,
  query,
  pathname,
  categoryInPath = false,
  allowSort = true,
}: Omit<CatalogFiltersProps, "children">) {
  const currentQuery = useCurrentCatalogQuery(query);
  const activeFilters = getActiveFilters(currentQuery);
  const showFilters =
    hasAvailableCatalogFilters(options) || activeFilters.length > 0;

  return (
    <div className="grid w-full grid-cols-2 items-center gap-3 lg:flex lg:flex-wrap lg:items-end lg:gap-x-3 lg:gap-y-3">
      {showFilters && (
        <div className={`min-w-0 ${allowSort ? "" : "col-span-2"} lg:hidden`}>
          <MobileCatalogFilters
            activeFilterCount={activeFilters.length}
            categoryInPath={categoryInPath}
            options={options}
            pathname={pathname}
            query={currentQuery}
          />
        </div>
      )}
      {allowSort && (
        <div
          className={`min-w-0 ${showFilters ? "col-start-2" : "col-span-2"} lg:ml-auto`}
        >
          <SortControl
            categoryInPath={categoryInPath}
            pathname={pathname}
            query={currentQuery}
          />
        </div>
      )}
      {activeFilters.length > 0 && (
        <div className="col-span-2 min-w-0 lg:basis-full">
          <AppliedFilters
            activeFilters={activeFilters}
            categoryInPath={categoryInPath}
            pathname={pathname}
            query={currentQuery}
          />
        </div>
      )}
    </div>
  );
}

function useCurrentCatalogQuery(
  query: CatalogPublishedProductListQuery,
): CatalogPublishedProductListQuery {
  const searchParams = useSearchParams();
  return {
    ...query,
    search: searchParams.get("search") ?? undefined,
  };
}

function syncSearchParam(form: HTMLFormElement) {
  const currentSearch = new URLSearchParams(window.location.search).get(
    "search",
  );
  const input = form.querySelector<HTMLInputElement>('input[name="search"]');

  if (!currentSearch) {
    input?.remove();
    return;
  }

  const searchInput = input ?? document.createElement("input");
  searchInput.type = "hidden";
  searchInput.name = "search";
  searchInput.value = currentSearch;
  if (!input) form.append(searchInput);
}

function MobileCatalogFilters({
  activeFilterCount,
  categoryInPath,
  options,
  pathname,
  query,
}: Omit<CatalogFiltersProps, "children"> & { activeFilterCount: number }) {
  // The sheet stays open only for the URL it was opened on, so applying
  // filters (a navigation) closes it without an effect.
  const searchKey = useSearchParams().toString();
  const [openForKey, setOpenForKey] = useState<string | null>(null);
  const open = openForKey === searchKey;
  const setOpen = (nextOpen: boolean) =>
    setOpenForKey(nextOpen ? searchKey : null);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            className="h-10 w-full"
            size="lg"
            type="button"
            variant="outline"
          >
            <SlidersHorizontal aria-hidden="true" />
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
                {activeFilterCount}
                <span className="sr-only"> active filters</span>
              </span>
            )}
          </Button>
        }
      />
      <SheetContent className="gap-0 p-0 sm:max-w-md" side="right">
        <SheetHeader className="border-b border-border pr-12">
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>
            Choose options to refine products.
          </SheetDescription>
        </SheetHeader>
        <FilterForm
          categoryInPath={categoryInPath}
          mobile
          onNavigate={() => setOpen(false)}
          options={options}
          pathname={pathname}
          query={query}
        />
      </SheetContent>
    </Sheet>
  );
}

function FilterForm({
  categoryInPath = false,
  mobile = false,
  onNavigate,
  options,
  pathname,
  query,
}: Omit<CatalogFiltersProps, "children"> & {
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  const submitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const selection: FilterSelection = {
    audience: query.audience,
    type: query.type,
    colors: query.color ?? [],
    sizes: query.size ?? [],
    minPriceBdt: query.minPriceBdt,
    maxPriceBdt: query.maxPriceBdt,
  };
  const selectionKey = JSON.stringify(selection);
  const clearHref = getCatalogHref(pathname, query, categoryInPath, {
    audience: query.audience,
    type: query.type,
    colors: [],
    sizes: [],
    minPriceBdt: undefined,
    maxPriceBdt: undefined,
  });
  useEffect(
    () => () => {
      if (submitTimer.current !== null) clearTimeout(submitTimer.current);
    },
    [],
  );

  function schedulePriceSubmit(form: HTMLFormElement | null) {
    if (!form) return;
    if (submitTimer.current !== null) clearTimeout(submitTimer.current);
    submitTimer.current = setTimeout(() => {
      submitTimer.current = null;
      syncSearchParam(form);
      form.requestSubmit();
    }, 300);
  }

  function submitPriceSelection() {
    if (submitTimer.current !== null) clearTimeout(submitTimer.current);
    submitTimer.current = setTimeout(() => {
      submitTimer.current = null;
      const form = formRef.current;
      if (!form) return;
      syncSearchParam(form);
      form.requestSubmit();
    }, 0);
  }

  const clearLink =
    mobile && getActiveFilters(query).length > 0 ? (
      <Link
        className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        href={clearHref}
        onClick={onNavigate}
      >
        Clear filters
      </Link>
    ) : null;

  return (
    <Form
      action={pathname}
      aria-label="Filter products"
      className={
        mobile
          ? "relative flex min-h-0 flex-1 flex-col"
          : "relative min-w-0 rounded-xl border border-border bg-card p-5"
      }
      ref={formRef}
      scroll={false}
      onChange={(event) => {
        // On phones, choices are collected and applied with one button so
        // each tap does not reload the results behind the sheet.
        if (mobile) return;
        const target = event.target;
        if (
          target instanceof HTMLInputElement &&
          (target.type === "checkbox" || target.type === "radio")
        ) {
          if (submitTimer.current !== null) {
            clearTimeout(submitTimer.current);
            submitTimer.current = null;
          }
          syncSearchParam(event.currentTarget);
          event.currentTarget.requestSubmit();
        }
      }}
    >
      <PreservedCatalogFields
        categoryInPath={categoryInPath}
        omit="filters"
        query={query}
      />
      <div className={mobile ? "min-h-0 flex-1 overflow-y-auto p-4" : ""}>
        <div key={selectionKey} className="space-y-5">
          <PriceRangeFilter
            maxPriceBdt={selection.maxPriceBdt}
            minPriceBdt={selection.minPriceBdt}
            onPriceCommit={mobile ? () => {} : submitPriceSelection}
            onPriceChange={mobile ? () => {} : schedulePriceSubmit}
            priceRange={options?.priceRange ?? null}
          />
          <FilterGroups options={options} selection={selection} />
        </div>
      </div>
      {mobile ? (
        <SheetFooter className="flex-row items-center justify-between gap-4 border-t border-border">
          {clearLink ?? <span />}
          <Button
            className="h-11 px-6"
            onClick={(event) => {
              const form = event.currentTarget.form;
              if (form) syncSearchParam(form);
            }}
            type="submit"
          >
            Show results
          </Button>
        </SheetFooter>
      ) : null}
      <CatalogFormStatus />
    </Form>
  );
}

function PriceRangeFilter({
  minPriceBdt,
  maxPriceBdt,
  priceRange,
  onPriceCommit,
  onPriceChange,
}: Pick<FilterSelection, "minPriceBdt" | "maxPriceBdt"> & {
  priceRange: CatalogProductFilterOptions["priceRange"];
  onPriceCommit: () => void;
  onPriceChange: (form: HTMLFormElement | null) => void;
}) {
  const id = useId();
  const [minimum, setMinimum] = useState(
    minPriceBdt === undefined ? "" : String(minPriceBdt),
  );
  const [maximum, setMaximum] = useState(
    maxPriceBdt === undefined ? "" : String(maxPriceBdt),
  );
  const sliderMin = 0;
  const sliderMax = priceRange?.maxPriceBdt ?? 0;
  const selectedMinimum = minimum === "" ? sliderMin : Number(minimum);
  const selectedMaximum = maximum === "" ? sliderMax : Number(maximum);
  const sliderValues = priceRange
    ? [
        Math.max(sliderMin, Math.min(sliderMax, selectedMinimum)),
        Math.max(sliderMin, Math.min(sliderMax, selectedMaximum)),
      ]
    : null;

  if (!priceRange) return null;

  function updatePriceRange(value: number | readonly number[]) {
    if (!Array.isArray(value) || value.length < 2 || !priceRange) return;
    const [nextMinimum, nextMaximum] = value;
    setMinimum(nextMinimum <= sliderMin ? "" : String(nextMinimum));
    setMaximum(
      nextMaximum >= priceRange.maxPriceBdt ? "" : String(nextMaximum),
    );
  }

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold text-foreground">
        Price range
      </legend>
      {priceRange && sliderMax > sliderMin && sliderValues && (
        <Slider
          max={sliderMax}
          min={sliderMin}
          onValueChange={updatePriceRange}
          onValueCommitted={(value) => {
            updatePriceRange(value);
            onPriceCommit();
          }}
          step={1}
          thumbAriaLabels={["Minimum price", "Maximum price"]}
          value={sliderValues}
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor={`${id}-min`}>Minimum (৳)</FieldLabel>
          <Input
            id={`${id}-min`}
            inputMode="numeric"
            max={selectedMaximum}
            min={sliderMin}
            name={minimum === "" ? undefined : "minPriceBdt"}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setMinimum(
                value === "" || Number(value) <= sliderMin ? "" : value,
              );
              onPriceChange(event.currentTarget.form);
            }}
            step={1}
            type="number"
            value={minimum === "" ? sliderMin : minimum}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-max`}>Maximum (৳)</FieldLabel>
          <Input
            id={`${id}-max`}
            inputMode="numeric"
            max={sliderMax}
            min={selectedMinimum}
            name={maximum === "" ? undefined : "maxPriceBdt"}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setMaximum(
                value === "" || Number(value) >= sliderMax ? "" : value,
              );
              onPriceChange(event.currentTarget.form);
            }}
            step={1}
            type="number"
            value={maximum === "" ? sliderMax : maximum}
          />
        </Field>
      </div>
    </fieldset>
  );
}

function SortControl({
  categoryInPath,
  pathname,
  query,
}: {
  categoryInPath: boolean;
  pathname: string;
  query: CatalogPublishedProductListQuery;
}) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const submitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The default order has no name, so it shows "Sort by" until one is chosen.
  const selectedSort =
    sortOptions.find(({ value }) => value === query.sort)?.value ?? null;
  useEffect(
    () => () => {
      if (submitTimer.current !== null) clearTimeout(submitTimer.current);
    },
    [],
  );

  function submitSortChange() {
    if (submitTimer.current !== null) clearTimeout(submitTimer.current);
    submitTimer.current = setTimeout(() => {
      submitTimer.current = null;
      const form = formRef.current;
      if (!form) return;
      syncSearchParam(form);
      form.requestSubmit();
    }, 0);
  }

  return (
    <Form
      action={pathname}
      aria-label="Sort products"
      className="relative w-full lg:w-auto"
      ref={formRef}
      scroll={false}
    >
      <PreservedCatalogFields
        categoryInPath={categoryInPath}
        omit="sort"
        query={query}
      />
      <Field className="w-full sm:w-44">
        <FieldLabel className="sr-only" htmlFor={id}>
          Sort by
        </FieldLabel>
        <Select
          defaultValue={selectedSort}
          items={sortOptions}
          key={selectedSort ?? "default"}
          name="sort"
          onValueChange={submitSortChange}
        >
          <SelectTrigger id={id}>
            <SelectValue placeholder="Sort by" />
          </SelectTrigger>
          <SelectContent>
            {sortOptions.map(({ label, value }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <CatalogFormStatus />
    </Form>
  );
}

// Shoppers sort by these; the other sorts still work from a URL.
const sortOptions = [
  { label: "Newest", value: "newest" },
  { label: "Price: low to high", value: "price-ascending" },
  { label: "Price: high to low", value: "price-descending" },
] as const;

function PreservedCatalogFields({
  categoryInPath,
  omit,
  query,
}: {
  categoryInPath: boolean;
  omit: "filters" | "sort";
  query: CatalogPublishedProductListQuery;
}) {
  return (
    <>
      {query.limit !== DEFAULT_PUBLIC_CATALOG_PAGE_SIZE && (
        <input name="limit" type="hidden" value={query.limit} />
      )}
      {query.search && (
        <input name="search" type="hidden" value={query.search} />
      )}
      {query.category && !categoryInPath && (
        <input name="category" type="hidden" value={query.category} />
      )}
      {query.audience && (
        <input name="audience" type="hidden" value={query.audience} />
      )}
      {query.type && <input name="type" type="hidden" value={query.type} />}
      {omit !== "filters" &&
        (query.color ?? []).map((color) => (
          <input
            key={`color:${color}`}
            name="color"
            type="hidden"
            value={color}
          />
        ))}
      {omit !== "filters" &&
        (query.size ?? []).map((size) => (
          <input key={`size:${size}`} name="size" type="hidden" value={size} />
        ))}
      {omit !== "filters" && query.minPriceBdt !== undefined && (
        <input name="minPriceBdt" type="hidden" value={query.minPriceBdt} />
      )}
      {omit !== "filters" && query.maxPriceBdt !== undefined && (
        <input name="maxPriceBdt" type="hidden" value={query.maxPriceBdt} />
      )}
      {omit !== "sort" && query.sort && (
        <input name="sort" type="hidden" value={query.sort} />
      )}
    </>
  );
}

function FilterGroups({
  options,
  selection,
}: {
  options: CatalogFiltersProps["options"];
  selection: FilterSelection;
}) {
  const sizes = options?.sizes ?? [];
  const colors = options?.colors ?? [];

  return (
    <div className="space-y-6">
      <CheckboxFilterGroup
        label="Size"
        name="size"
        options={sizes}
        selectedValues={selection.sizes}
      />
      <CheckboxFilterGroup
        label="Color"
        name="color"
        options={colors}
        selectedValues={selection.colors}
      />
    </div>
  );
}

function CheckboxFilterGroup({
  label,
  name,
  options,
  selectedValues,
}: {
  label: string;
  name: "color" | "size";
  options: string[];
  selectedValues: readonly string[];
}) {
  const id = useId();
  if (options.length === 0) return null;

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold text-foreground">{label}</legend>
      {/* Columns follow the space available (1 in the 1024px sidebar and on
          small phones, 2-3 elsewhere) so labels like "Chocolate" never split. */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-2">
        {options.map((value, index) => {
          const inputId = `${id}-${index}`;
          return (
            <FieldLabel
              className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-2.5 font-normal transition-colors hover:bg-muted/50 has-[[data-checked]]:border-primary/50 has-[[data-checked]]:bg-primary/5"
              htmlFor={inputId}
              key={value}
            >
              <Checkbox
                defaultChecked={hasFilterValue(selectedValues, value)}
                id={inputId}
                name={name}
                value={value}
              />
              <span className="min-w-0 break-words">{value}</span>
            </FieldLabel>
          );
        })}
      </div>
    </fieldset>
  );
}

function AppliedFilters({
  activeFilters,
  categoryInPath = false,
  pathname,
  query,
}: Omit<CatalogFiltersProps, "children" | "options"> & {
  activeFilters: ActiveFilter[];
}) {
  return (
    <div
      aria-label="Active filters"
      className="flex flex-wrap items-center gap-2"
      role="group"
    >
      {activeFilters.map((filter) => (
        <Link
          aria-label={`Remove ${filter.label} filter`}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href={getCatalogHref(
            pathname,
            query,
            categoryInPath,
            filter.selection,
          )}
          key={filter.key}
        >
          {filter.label}
          <X aria-hidden="true" className="size-3.5" />
        </Link>
      ))}
      <Link
        className="px-2 py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
        href={getCatalogHref(pathname, query, categoryInPath, {
          audience: query.audience,
          type: query.type,
          colors: [],
          sizes: [],
          minPriceBdt: undefined,
          maxPriceBdt: undefined,
        })}
      >
        Clear filters
      </Link>
    </div>
  );
}

type ActiveFilter = {
  key: string;
  label: string;
  selection: FilterSelection;
};

function getActiveFilters(
  query: CatalogPublishedProductListQuery,
): ActiveFilter[] {
  const colors = query.color ?? [];
  const sizes = query.size ?? [];
  const filters: ActiveFilter[] = [];

  for (const color of colors) {
    filters.push({
      key: `color:${color}`,
      label: `Color: ${color}`,
      selection: {
        audience: query.audience,
        type: query.type,
        colors: colors.filter((value) => value !== color),
        sizes,
        minPriceBdt: query.minPriceBdt,
        maxPriceBdt: query.maxPriceBdt,
      },
    });
  }
  for (const size of sizes) {
    filters.push({
      key: `size:${size}`,
      label: `Size: ${size}`,
      selection: {
        audience: query.audience,
        type: query.type,
        colors,
        sizes: sizes.filter((value) => value !== size),
        minPriceBdt: query.minPriceBdt,
        maxPriceBdt: query.maxPriceBdt,
      },
    });
  }
  if (query.minPriceBdt !== undefined || query.maxPriceBdt !== undefined) {
    const minimum = query.minPriceBdt;
    const maximum = query.maxPriceBdt;
    const range =
      minimum !== undefined
        ? maximum !== undefined
          ? `${formatBdtPrice({ amountBdt: minimum })}–${formatBdtPrice({ amountBdt: maximum })}`
          : `From ${formatBdtPrice({ amountBdt: minimum })}`
        : maximum !== undefined
          ? `Up to ${formatBdtPrice({ amountBdt: maximum })}`
          : "";
    filters.push({
      key: "price",
      label: `Price: ${range}`,
      selection: {
        audience: query.audience,
        type: query.type,
        colors,
        sizes,
        minPriceBdt: undefined,
        maxPriceBdt: undefined,
      },
    });
  }
  return filters;
}

function hasFilterValue(values: readonly string[], value: string): boolean {
  const normalizedValue = value.trim().toLocaleLowerCase("en-US");
  return values.some(
    (candidate) =>
      candidate.trim().toLocaleLowerCase("en-US") === normalizedValue,
  );
}

function getCatalogHref(
  pathname: string,
  query: CatalogPublishedProductListQuery,
  categoryInPath: boolean,
  selection: FilterSelection,
): string {
  const params = new URLSearchParams();
  if (query.limit !== DEFAULT_PUBLIC_CATALOG_PAGE_SIZE) {
    params.set("limit", String(query.limit));
  }
  if (query.search) params.set("search", query.search);
  if (query.category && !categoryInPath) {
    params.set("category", query.category);
  }
  // Like page links, filter links leave the default order out of the URL.
  if (query.sort && query.sort !== defaultCatalogSort(pathname)) {
    params.set("sort", query.sort);
  }
  if (selection.audience) params.set("audience", selection.audience);
  if (selection.type) params.set("type", selection.type);
  for (const color of selection.colors) params.append("color", color);
  for (const size of selection.sizes) params.append("size", size);
  if (selection.minPriceBdt !== undefined) {
    params.set("minPriceBdt", String(selection.minPriceBdt));
  }
  if (selection.maxPriceBdt !== undefined) {
    params.set("maxPriceBdt", String(selection.maxPriceBdt));
  }
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}
