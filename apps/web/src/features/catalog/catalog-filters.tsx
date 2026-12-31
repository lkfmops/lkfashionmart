"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Form from "next/form";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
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
    | "colors"
    | "sizes"
    | "priceRange"
    | "colorFacets"
    | "sizeFacets"
    | "availability"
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
  inStockOnly: boolean | undefined;
};

function hasAvailableCatalogFilters(
  options: CatalogFiltersProps["options"],
): boolean {
  return Boolean(
    options &&
    (options.colors.length > 0 ||
      options.sizes.length > 0 ||
      options.priceRange ||
      (options.availability?.publishedProductCount ?? 0) > 0),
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
  const activeCount = getActiveFilters(currentQuery).length;

  return (
    <div className="grid gap-6 lg:grid-cols-4 xl:gap-8">
      {showFilters && (
        <aside
          aria-label="Product filters"
          className="hidden min-w-0 lg:sticky lg:top-24 lg:col-span-1 lg:block lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:pr-1"
        >
          <div className="mb-3 mt-5 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <SlidersHorizontal
                aria-hidden="true"
                className="size-4 text-muted-foreground"
              />
              Filters
              {activeCount > 0 && (
                <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground">
                  {activeCount}
                  <span className="sr-only"> active filters</span>
                </span>
              )}
            </h2>
            {activeCount > 0 && (
              <Link
                className="cursor-pointer text-sm font-medium text-primary underline-offset-4 hover:underline"
                href={getCatalogHref(pathname, currentQuery, categoryInPath, {
                  audience: currentQuery.audience,
                  type: currentQuery.type,
                  colors: [],
                  sizes: [],
                  minPriceBdt: undefined,
                  maxPriceBdt: undefined,
                  inStockOnly: undefined,
                })}
              >
                Clear all
              </Link>
            )}
          </div>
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
    currentQuery.maxPriceBdt !== undefined ||
    currentQuery.inStockOnly,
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
              inStockOnly: currentQuery.inStockOnly,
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
    currentQuery.maxPriceBdt !== undefined ||
    currentQuery.inStockOnly,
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
              inStockOnly: currentQuery.inStockOnly,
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
  resultCount,
}: Omit<CatalogFiltersProps, "children"> & { resultCount?: number }) {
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
            resultCount={resultCount}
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
      {resultCount !== undefined && (
        <p
          aria-live="polite"
          className="col-span-2 text-sm text-muted-foreground lg:order-first lg:basis-full"
        >
          {resultCount} {resultCount === 1 ? "product" : "products"}
          {activeFilters.length > 0 ? " match your filters" : ""}
        </p>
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

// Never remove a React-rendered hidden input here: React still owns that
// DOM node and removing it behind its back crashes the next render with a
// removeChild error (the live second-click in-stock crash). Disable inputs
// to keep them out of the submission instead, and only ever remove the
// marked sync node this code appended itself.
const SYNC_INPUT_ATTRIBUTE = "data-catalog-sync-input";

function syncHiddenParam(
  form: HTMLFormElement,
  name: string,
  value: string | null,
) {
  const inputs = [
    ...form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`),
  ];
  const reactInputs = inputs.filter(
    (input) => !input.hasAttribute(SYNC_INPUT_ATTRIBUTE),
  );
  const syncInputs = inputs.filter((input) =>
    input.hasAttribute(SYNC_INPUT_ATTRIBUTE),
  );

  if (value === null) {
    inputs.forEach((input) => {
      input.disabled = true;
    });
    return;
  }

  reactInputs.forEach((input) => {
    input.disabled = false;
    input.value = value;
  });
  if (reactInputs.length > 0) {
    syncInputs.forEach((input) => input.remove());
    return;
  }
  const input = syncInputs[0] ?? document.createElement("input");
  input.type = "hidden";
  input.name = name;
  input.value = value;
  input.disabled = false;
  input.setAttribute(SYNC_INPUT_ATTRIBUTE, "");
  if (!syncInputs[0]) form.append(input);
  syncInputs.slice(1).forEach((duplicate) => duplicate.remove());
}

function syncAvailabilityParam(form: HTMLFormElement, checked: boolean) {
  syncHiddenParam(form, "inStockOnly", checked ? "true" : null);
}

function syncSearchParam(form: HTMLFormElement) {
  const currentSearch = new URLSearchParams(window.location.search).get(
    "search",
  );
  syncHiddenParam(form, "search", currentSearch);
}

function MobileCatalogFilters({
  activeFilterCount,
  categoryInPath,
  options,
  pathname,
  query,
  resultCount,
}: Omit<CatalogFiltersProps, "children"> & {
  activeFilterCount: number;
  resultCount?: number;
}) {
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
          resultCount={resultCount}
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
  resultCount,
}: Omit<CatalogFiltersProps, "children"> & {
  mobile?: boolean;
  onNavigate?: () => void;
  resultCount?: number;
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
    inStockOnly: query.inStockOnly,
  };
  const selectionKey = JSON.stringify(selection);
  const clearHref = getCatalogHref(pathname, query, categoryInPath, {
    audience: query.audience,
    type: query.type,
    colors: [],
    sizes: [],
    minPriceBdt: undefined,
    maxPriceBdt: undefined,
    inStockOnly: undefined,
  });
  useEffect(
    () => () => {
      if (submitTimer.current !== null) clearTimeout(submitTimer.current);
    },
    [],
  );

  function submitAvailabilitySelection(checked: boolean) {
    if (submitTimer.current !== null) {
      clearTimeout(submitTimer.current);
      submitTimer.current = null;
    }
    const form = formRef.current;
    if (!form) return;
    // Write the clicked value into the form synchronously. Relying on the
    // switch state rendering its hidden input first raced the submit, so
    // the first click could navigate without inStockOnly.
    syncAvailabilityParam(form, checked);
    syncSearchParam(form);
    form.requestSubmit();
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
          : "relative min-w-0 rounded-xl border border-border bg-card px-4 py-2"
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
        <div key={selectionKey} className="divide-y divide-border">
          <PriceRangeFilter
            maxPriceBdt={selection.maxPriceBdt}
            minPriceBdt={selection.minPriceBdt}
            onPriceCommit={mobile ? () => {} : submitPriceSelection}
            priceRange={options?.priceRange ?? null}
          />
          <FilterGroups
            mobile={mobile}
            onAvailabilityChange={
              mobile ? undefined : submitAvailabilitySelection
            }
            options={options}
            selection={selection}
          />
        </div>
      </div>
      {mobile ? (
        <SheetFooter className="flex-row items-center justify-between gap-4 border-t border-border">
          {clearLink ?? <span />}
          <Button
            className="h-11 px-6"
            onClick={(event) => {
              const form = event.currentTarget.form;
              if (!form) return;
              const availabilitySwitch = form.querySelector("#in-stock-mobile");
              if (availabilitySwitch) {
                syncAvailabilityParam(
                  form,
                  availabilitySwitch.getAttribute("aria-checked") === "true",
                );
              }
              syncSearchParam(form);
            }}
            type="submit"
          >
            {resultCount !== undefined
              ? `Show ${resultCount} ${resultCount === 1 ? "result" : "results"}`
              : "Show results"}
          </Button>
        </SheetFooter>
      ) : null}
      <CatalogFormStatus />
    </Form>
  );
}

function FilterSection({
  activeCount = 0,
  children,
  defaultOpen = true,
  title,
}: {
  activeCount?: number;
  children: ReactNode;
  defaultOpen?: boolean;
  title: string;
}) {
  return (
    <details className="group py-3" open={defaultOpen || activeCount > 0}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1 text-sm font-semibold text-foreground marker:hidden [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          {title}
          {activeCount > 0 && (
            <span className="rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary-foreground">
              {activeCount}
              <span className="sr-only"> selected</span>
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}

function PriceRangeFilter({
  minPriceBdt,
  maxPriceBdt,
  priceRange,
  onPriceCommit,
}: Pick<FilterSelection, "minPriceBdt" | "maxPriceBdt"> & {
  priceRange: CatalogProductFilterOptions["priceRange"];
  onPriceCommit: () => void;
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
  const clamp = (value: number) =>
    Math.max(sliderMin, Math.min(sliderMax, Math.round(value) || 0));
  const selectedMinimum = clamp(minimum === "" ? sliderMin : Number(minimum));
  const selectedMaximum = clamp(maximum === "" ? sliderMax : Number(maximum));
  const active = minPriceBdt !== undefined || maxPriceBdt !== undefined;

  if (!priceRange) return null;

  function updatePriceRange(value: number | readonly number[]) {
    if (!Array.isArray(value) || value.length < 2 || !priceRange) return;
    const [nextMinimum, nextMaximum] = value;
    setMinimum(nextMinimum <= sliderMin ? "" : String(nextMinimum));
    setMaximum(
      nextMaximum >= priceRange.maxPriceBdt ? "" : String(nextMaximum),
    );
  }

  // Inputs apply on blur/Enter only, never per keystroke; values are
  // clamped to the catalogue range and swapped if entered backwards.
  function commitInputs() {
    let nextMinimum = minimum === "" ? sliderMin : clamp(Number(minimum));
    let nextMaximum = maximum === "" ? sliderMax : clamp(Number(maximum));
    if (nextMinimum > nextMaximum) {
      [nextMinimum, nextMaximum] = [nextMaximum, nextMinimum];
    }
    setMinimum(nextMinimum <= sliderMin ? "" : String(nextMinimum));
    setMaximum(nextMaximum >= sliderMax ? "" : String(nextMaximum));
    onPriceCommit();
  }

  return (
    <FilterSection activeCount={active ? 1 : 0} title="Price">
      <div className="space-y-3 px-0.5">
        {sliderMax > sliderMin && (
          <Slider
            max={sliderMax}
            min={sliderMin}
            onValueChange={updatePriceRange}
            onValueCommitted={(value) => {
              updatePriceRange(value);
              onPriceCommit();
            }}
            step={10}
            thumbAriaLabels={["Minimum price", "Maximum price"]}
            value={[
              Math.min(selectedMinimum, selectedMaximum),
              Math.max(selectedMinimum, selectedMaximum),
            ]}
          />
        )}
        <div className="flex items-end gap-2">
          <Field className="flex-1">
            <FieldLabel htmlFor={`${id}-min`}>Min</FieldLabel>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
              >
                ৳
              </span>
              <Input
                className="h-9 pl-7 tabular-nums"
                id={`${id}-min`}
                inputMode="numeric"
                min={sliderMin}
                name={minimum === "" ? undefined : "minPriceBdt"}
                onBlur={commitInputs}
                onChange={(event) =>
                  setMinimum(event.currentTarget.value.replace(/[^\d]/g, ""))
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitInputs();
                  }
                }}
                placeholder={String(sliderMin)}
                type="text"
                value={minimum}
              />
            </div>
          </Field>
          <span aria-hidden="true" className="pb-2 text-muted-foreground">
            –
          </span>
          <Field className="flex-1">
            <FieldLabel htmlFor={`${id}-max`}>Max</FieldLabel>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
              >
                ৳
              </span>
              <Input
                className="h-9 pl-7 tabular-nums"
                id={`${id}-max`}
                inputMode="numeric"
                max={sliderMax}
                name={maximum === "" ? undefined : "maxPriceBdt"}
                onBlur={commitInputs}
                onChange={(event) =>
                  setMaximum(event.currentTarget.value.replace(/[^\d]/g, ""))
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitInputs();
                  }
                }}
                placeholder={String(sliderMax)}
                type="text"
                value={maximum}
              />
            </div>
          </Field>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {formatBdtPrice({ amountBdt: selectedMinimum })} –{" "}
            {formatBdtPrice({ amountBdt: selectedMaximum })}
          </span>
          {active && (
            <button
              className="cursor-pointer font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => {
                setMinimum("");
                setMaximum("");
                onPriceCommit();
              }}
              type="button"
            >
              Clear price
            </button>
          )}
        </div>
      </div>
    </FilterSection>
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
      {omit !== "filters" && query.inStockOnly && (
        <input name="inStockOnly" type="hidden" value="true" />
      )}
      {omit !== "sort" && query.sort && (
        <input name="sort" type="hidden" value={query.sort} />
      )}
    </>
  );
}

const COLOR_SWATCHES: Record<string, string> = {
  ash: "#b8b3ad",
  beige: "#d9c7a7",
  black: "#171717",
  blue: "#3b6ea5",
  brown: "#6b4226",
  burgundy: "#7b2220",
  caramel: "#b07d4f",
  chocolate: "#4b2e2b",
  coffee: "#5c4033",
  cream: "#f3ead8",
  gold: "#c9a227",
  green: "#3f7a4e",
  grey: "#8a8a8a",
  gray: "#8a8a8a",
  maroon: "#6e1423",
  navy: "#1f2a5a",
  olive: "#6b7043",
  orange: "#e07b39",
  pink: "#f2a7bb",
  purple: "#9472b4",
  red: "#c0392b",
  sand: "#d6c29a",
  "slate blue": "#5b7a99",
  white: "#ffffff",
  yellow: "#e8c547",
};

function colorSwatchStyle(value: string): { background: string } {
  const parts = value
    .toLowerCase()
    .split(/&|\/| and /)
    .map((part) => part.trim())
    .filter(Boolean);
  const colors = parts
    .map(
      (part) =>
        COLOR_SWATCHES[part] ??
        Object.entries(COLOR_SWATCHES).find(([name]) =>
          part.includes(name),
        )?.[1],
    )
    .filter((color): color is string => Boolean(color));
  if (colors.length >= 2) {
    return {
      background: `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)`,
    };
  }
  return { background: colors[0] ?? "#d4d4d8" };
}

function isKidsSize(value: string): boolean {
  return /year/i.test(value) || /^\d+\s*-\s*\d+$/.test(value.trim());
}

function FilterGroups({
  mobile,
  onAvailabilityChange,
  options,
  selection,
}: {
  mobile?: boolean;
  onAvailabilityChange?: (checked: boolean) => void;
  options: CatalogFiltersProps["options"];
  selection: FilterSelection;
}) {
  const sizeFacets = options?.sizeFacets?.length
    ? options.sizeFacets
    : (options?.sizes ?? []).map((value) => ({ value, productCount: 0 }));
  const colorFacets = options?.colorFacets?.length
    ? options.colorFacets
    : (options?.colors ?? []).map((value) => ({ value, productCount: 0 }));
  const availability = options?.availability;
  const [inStockOnly, setInStockOnly] = useState(
    Boolean(selection.inStockOnly),
  );
  const [showAllColors, setShowAllColors] = useState(false);
  const kidsSizes = sizeFacets.filter(({ value }) => isKidsSize(value));
  const adultSizes = sizeFacets.filter(({ value }) => !isKidsSize(value));
  const visibleColors = showAllColors
    ? colorFacets
    : colorFacets.filter(
        ({ value }, index) =>
          index < 8 || hasFilterValue(selection.colors, value),
      );

  return (
    <>
      {availability && availability.publishedProductCount > 0 && (
        <FilterSection
          activeCount={selection.inStockOnly ? 1 : 0}
          title="Availability"
        >
          <div className="flex min-h-9 items-center justify-between gap-3">
            <label
              className="flex cursor-pointer items-center gap-2 text-sm text-foreground"
              htmlFor={mobile ? "in-stock-mobile" : "in-stock-desktop"}
            >
              In stock only
              <span className="text-xs tabular-nums text-muted-foreground">
                {availability.inStockProductCount} of{" "}
                {availability.publishedProductCount}
              </span>
            </label>
            {inStockOnly && (
              <input name="inStockOnly" type="hidden" value="true" />
            )}
            <Switch
              checked={inStockOnly}
              className="cursor-pointer"
              id={mobile ? "in-stock-mobile" : "in-stock-desktop"}
              onCheckedChange={(checked) => {
                const nextChecked = Boolean(checked);
                setInStockOnly(nextChecked);
                onAvailabilityChange?.(nextChecked);
              }}
            />
          </div>
        </FilterSection>
      )}
      {sizeFacets.length > 0 && (
        <FilterSection activeCount={selection.sizes.length} title="Size">
          {kidsSizes.length > 0 && adultSizes.length > 0 ? (
            <div className="space-y-3">
              <SizeChips
                facets={kidsSizes}
                label="Kids"
                selectedValues={selection.sizes}
              />
              <SizeChips
                facets={adultSizes}
                label="Adults"
                selectedValues={selection.sizes}
              />
            </div>
          ) : (
            <SizeChips facets={sizeFacets} selectedValues={selection.sizes} />
          )}
        </FilterSection>
      )}
      {colorFacets.length > 0 && (
        <FilterSection activeCount={selection.colors.length} title="Color">
          <div className="space-y-0.5">
            {visibleColors.map(({ value, productCount }) => (
              <ColorRow
                count={productCount}
                key={value}
                selected={hasFilterValue(selection.colors, value)}
                value={value}
              />
            ))}
          </div>
          {colorFacets.length > 8 && (
            <button
              aria-expanded={showAllColors}
              className="mt-1 cursor-pointer py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => setShowAllColors((current) => !current)}
              type="button"
            >
              {showAllColors
                ? "Show less"
                : `Show ${colorFacets.length - 8} more colors`}
            </button>
          )}
        </FilterSection>
      )}
    </>
  );
}

function SizeChips({
  facets,
  label,
  selectedValues,
}: {
  facets: { value: string; productCount: number }[];
  label?: string;
  selectedValues: readonly string[];
}) {
  const id = useId();
  return (
    <fieldset>
      {label && (
        <legend className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </legend>
      )}
      <div className="flex flex-wrap gap-1.5">
        {facets.map(({ value, productCount }, index) => {
          const inputId = `${id}-${index}`;
          return (
            <FieldLabel
              className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-normal transition-colors hover:border-primary/60 has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary has-[[data-checked]]:text-primary-foreground"
              htmlFor={inputId}
              key={value}
            >
              <Checkbox
                className="size-3.5"
                defaultChecked={hasFilterValue(selectedValues, value)}
                id={inputId}
                name="size"
                value={value}
              />
              <span>{value}</span>
              {productCount > 0 && (
                <span className="text-[11px] tabular-nums opacity-70">
                  {productCount}
                </span>
              )}
            </FieldLabel>
          );
        })}
      </div>
    </fieldset>
  );
}

function ColorRow({
  count,
  selected,
  value,
}: {
  count: number;
  selected: boolean;
  value: string;
}) {
  const id = useId();
  return (
    <FieldLabel
      className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm font-normal transition-colors hover:bg-muted/60 has-[[data-checked]]:bg-primary/5"
      htmlFor={id}
    >
      <Checkbox defaultChecked={selected} id={id} name="color" value={value} />
      <span
        aria-hidden="true"
        className="size-4 shrink-0 rounded-full border border-border shadow-inner"
        style={colorSwatchStyle(value)}
      />
      <span className="min-w-0 flex-1 truncate">{value}</span>
      {count > 0 && (
        <span className="text-xs tabular-nums text-muted-foreground">
          {count}
        </span>
      )}
    </FieldLabel>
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
          inStockOnly: undefined,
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
        inStockOnly: query.inStockOnly,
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
        inStockOnly: query.inStockOnly,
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
        inStockOnly: query.inStockOnly,
      },
    });
  }
  if (query.inStockOnly) {
    filters.push({
      key: "inStockOnly",
      label: "In stock only",
      selection: {
        audience: query.audience,
        type: query.type,
        colors,
        sizes,
        minPriceBdt: query.minPriceBdt,
        maxPriceBdt: query.maxPriceBdt,
        inStockOnly: undefined,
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
  if (selection.inStockOnly) params.set("inStockOnly", "true");
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}
