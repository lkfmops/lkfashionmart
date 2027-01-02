"use client";

import Link from "next/link";
import { memo, useEffect, useEffectEvent, useRef, useState } from "react";
import {
  CURRENCY,
  type CatalogPublishedProductListItem,
  type CatalogPublishedProductListQuery,
  type CatalogPublishedProductPage,
} from "@lkfashionmart/contracts";
import {
  sendEcommerceEvent,
  type EcommerceItem,
} from "@/features/analytics/gtm-ecommerce";
import { buttonVariants } from "@/components/ui/button";
import { ProductCard, ProductCardSkeleton } from "./product-card";
import { fetchPublishedProducts, productPageHref } from "./published-products";

const GridCard = memo(ProductCard);

/**
 * GA4 list item. The canonical catalog id is the variant SKU; the list
 * API returns the SKU of the variant its matched price came from. A
 * combo's catalog id is its product id. Omit item_id rather than send an
 * id no feed row has.
 */
function listEcommerceItem(
  product: CatalogPublishedProductListItem,
  index: number,
): EcommerceItem {
  return {
    ...(product.productType === "combo"
      ? { item_id: product.id }
      : product.matchedVariantSku
        ? { item_id: product.matchedVariantSku }
        : {}),
    item_name: product.name,
    ...(product.category ? { item_category: product.category.name } : {}),
    ...(product.matchedVariantPrice
      ? { price: product.matchedVariantPrice.amountBdt }
      : {}),
    quantity: 1,
    index,
  };
}

// Scrolling loads this many batches; later batches wait for the button, so
// the footer stays reachable and the page stays a bounded size.
const AUTO_LOAD_BATCHES = 2;
// Cards in one row of the widest grid: the first row loads eagerly, and a
// loading batch holds one row of skeletons.
const ROW_CARDS = 6;

// Back/forward reuses the original page object. Restore its height before
// Next scrolls, and let the router release the appended cards with that page.
const restoredPages = new WeakMap<
  CatalogPublishedProductPage,
  CatalogPublishedProductPage
>();

export function InfiniteProductGrid({
  page,
  query,
  pathname,
  className,
  groupCombos = false,
  manualLoadOnly = false,
  eagerCount = ROW_CARDS,
  cardHeadingLevel,
}: {
  page: CatalogPublishedProductPage;
  query: CatalogPublishedProductListQuery;
  pathname: string;
  className: string;
  /** Virtual combo collection: group combos into subcategory sections. */
  groupCombos?: boolean;
  /**
   * Subcategory section on a parent category page: never auto-load on
   * scroll (the section would grow over the sections below it); the
   * Load more button still appends within the section.
   */
  manualLoadOnly?: boolean;
  /** Cards whose images load eagerly; later sections pass 0. */
  eagerCount?: number;
  /** Heading level for card titles; h3 under a section h2. */
  cardHeadingLevel?: "h2" | "h3";
}) {
  const [results, setResults] = useState(() => restoredPages.get(page) ?? page);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const request = useRef<AbortController | null>(null);
  const observer = useRef<IntersectionObserver | null>(null);
  const more = useRef<HTMLAnchorElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const focusIndex = useRef<number | null>(null);
  const reportedListIds = useRef(new Set<string>());
  const { products, nextOffset, nextCursor, hasMore } = results;
  const autoLoad =
    !manualLoadOnly &&
    products.length < page.products.length + AUTO_LOAD_BATCHES * query.limit;

  async function loadMore(manual: boolean) {
    if (nextOffset === null || nextCursor === null || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus("loading");
    const next = await fetchPublishedProducts(
      { ...query, offset: nextOffset, cursor: nextCursor },
      { signal: controller.signal },
    );
    if (controller.signal.aborted) return;
    request.current = null;
    if (
      !next ||
      next.offset !== nextOffset ||
      (next.nextOffset !== null && next.nextOffset <= nextOffset)
    ) {
      setStatus("error");
      return;
    }

    // A product edited onto a later position can return once.
    const seen = new Set(products.map((product) => product.id));
    const added = next.products.filter(({ id }) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (manual && added.length && document.activeElement === more.current) {
      focusIndex.current = products.length;
    }
    const updated = { ...next, products: [...products, ...added] };
    restoredPages.set(page, updated);
    setResults(updated);
    setStatus("idle");
  }

  useEffect(() => {
    if (focusIndex.current !== null) {
      list.current?.children[focusIndex.current]?.querySelector("a")?.focus();
      focusIndex.current = null;
    }
    // The observer reports changes only. Observing again reports whether the
    // link is still near the viewport after this batch.
    const link = more.current;
    if (link && observer.current) {
      observer.current.unobserve(link);
      observer.current.observe(link);
    }
  }, [products]);

  // One view_item_list per batch of products first shown in this list;
  // appended batches report only their new products, with list indexes.
  useEffect(() => {
    const fresh = products
      .map((product, index) => ({ product, index }))
      .filter(({ product }) => !reportedListIds.current.has(product.id));
    if (!fresh.length) return;
    const items = fresh.map(({ product, index }) =>
      listEcommerceItem(product, index),
    );
    const sent = sendEcommerceEvent("view_item_list", {
      currency: CURRENCY,
      value: items.reduce(
        (total, item) => total + (item.price ?? 0) * item.quantity,
        0,
      ),
      item_list_id: pathname,
      item_list_name: pathname,
      items,
    });
    if (sent) {
      for (const { product } of fresh) reportedListIds.current.add(product.id);
    }
  }, [pathname, products]);

  const onApproach = useEffectEvent(() => {
    if (
      autoLoad &&
      status === "idle" &&
      document.activeElement !== more.current
    ) {
      void loadMore(false);
    }
  });

  useEffect(() => {
    const link = more.current;
    if (!link || typeof IntersectionObserver === "undefined") return;
    observer.current = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onApproach();
      },
      { rootMargin: "0px 0px 400px" },
    );
    observer.current.observe(link);
    return () => {
      observer.current?.disconnect();
      observer.current = null;
    };
  }, []);

  // Runs on unmount, and when a preserved route is hidden, so a cancelled
  // request cannot leave the grid loading.
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
      setStatus("idle");
    },
    [],
  );

  const grouped = groupCombos && !query.audience && query.type !== "single";
  const sections = grouped
    ? (() => {
        const byKey = new Map<
          string,
          {
            key: string;
            label: string;
            order: number;
            items: { product: (typeof products)[number]; index: number }[];
            href: string | null;
          }
        >();
        products.forEach((product, index) => {
          const categories = product.comboSummary?.categories ?? [];
          // Label from the product name before "Combo" (colour suffix after
          // the dash dropped), so Henley and Sweatshirt & Jacket read as
          // their own subcategories; grouping itself is by component
          // categories from the API, never by name or slug lists.
          const nameLabel = product.name
            .split(/\s+[\u2013-]\s+/)[0]
            ?.replace(/\s+Combo$/i, "")
            .trim();
          const label =
            product.audience === "kids"
              ? "Kids Combos"
              : nameLabel
                ? `${nameLabel} Combos`
                : categories.length
                  ? `${categories.map(({ name }) => name).join(" & ")} Combos`
                  : "More Combos";
          // Merge by audience + label: component-category sets that read
          // as the same subcategory (e.g. sweatshirt+jacket in either
          // order) must not render as two identically titled sections.
          const key = `${product.audience ?? "more"}:${label}`;
          const order =
            product.audience === "kids"
              ? 0
              : product.audience === "men"
                ? 1
                : product.audience === "women"
                  ? 2
                  : 3;
          const section = byKey.get(key) ?? {
            key,
            label,
            order,
            items: [],
            // Direct subcategory route when a real category carries
            // this section's name (combo subcategories in admin data).
            href: page.filters?.categories.find(
              (category) => category.name === label,
            )
              ? `/shop/categories/${page.filters.categories.find((category) => category.name === label)!.slug}`
              : null,
          };
          section.items.push({ product, index });
          byKey.set(key, section);
        });
        return [...byKey.values()]
          .filter((section) => section.items.length > 0)
          .sort((a, b) => a.order - b.order);
      })()
    : null;
  const renderItems = (
    items: { product: (typeof products)[number]; index: number }[],
  ) =>
    items.map(({ product, index }) => (
      <li
        className="min-w-0"
        key={product.id}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest("a")) return;
          const item = listEcommerceItem(product, index);
          sendEcommerceEvent("select_item", {
            currency: CURRENCY,
            ...(item.price === undefined ? {} : { value: item.price }),
            item_list_id: pathname,
            item_list_name: pathname,
            items: [item],
          });
        }}
      >
        <GridCard
          product={product}
          eager={index < eagerCount}
          headingLevel={cardHeadingLevel ?? (sections ? "h3" : "h2")}
        />
      </li>
    ));
  return (
    <>
      {sections ? (
        <div className="space-y-10">
          {sections.map((section) => (
            <section
              key={section.key}
              aria-labelledby={`combo-${section.key.replace(/[^a-z0-9]+/gi, "-")}`}
            >
              <div className="mb-4 flex items-baseline justify-between gap-4 sm:mb-8">
                <h2
                  id={`combo-${section.key.replace(/[^a-z0-9]+/gi, "-")}`}
                  className="text-foreground text-left text-2xl font-bold uppercase tracking-tight sm:text-3xl"
                >
                  {section.href ? (
                    <Link className="hover:underline" href={section.href}>
                      {section.label}
                    </Link>
                  ) : (
                    section.label
                  )}
                </h2>
                {/* Plain count label, not a control: no uppercase/pill
                    styling that reads as a tappable PRODUCTS button. */}
                <span className="shrink-0 cursor-default text-sm font-normal text-muted-foreground select-none">
                  {section.items.length}{" "}
                  {section.items.length === 1 ? "product" : "products"}
                </span>
              </div>
              <ul aria-busy={status === "loading"} className={className}>
                {renderItems(section.items)}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <ul ref={list} aria-busy={status === "loading"} className={className}>
          {renderItems(products.map((product, index) => ({ product, index })))}
          {status === "loading" &&
            Array.from({ length: ROW_CARDS }, (_, index) => (
              <li aria-hidden="true" className="min-w-0" key={index}>
                <ProductCardSkeleton />
              </li>
            ))}
        </ul>
      )}
      <p
        role="status"
        className={
          status === "error" || (hasMore && nextOffset === null)
            ? "mt-5 text-center text-sm text-warning"
            : "sr-only"
        }
      >
        {status === "error"
          ? "Couldn’t load more products."
          : status === "loading"
            ? "Loading more products"
            : hasMore && nextOffset === null
              ? "More products are available. Narrow your search to see them."
              : `${products.length} ${products.length === 1 ? "product" : "products"} shown`}
      </p>
      {nextOffset !== null && (
        <div className="mt-8 text-center">
          <Link
            prefetch={false}
            ref={more}
            className={buttonVariants({ variant: "outline", size: "lg" })}
            rel="next"
            href={productPageHref(pathname, query, nextOffset)}
            aria-disabled={status === "loading"}
            onNavigate={(event) => {
              event.preventDefault();
              void loadMore(true);
            }}
          >
            {status === "loading"
              ? "Loading…"
              : status === "error"
                ? "Try again"
                : "Load more products"}
          </Link>
        </div>
      )}
    </>
  );
}
