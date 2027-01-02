import { createHash } from "node:crypto";
import type {
  BulkActionItemStatus,
  CatalogBulkActionInput,
} from "@lkfashionmart/contracts";

/**
 * Pure classification for bulk actions on existing products. The service
 * loads state, this module decides ready / blocked / already and the
 * human-readable diff, so preview and commit can never disagree and the
 * rules are unit-testable without a database.
 */

export interface BulkActionVariantState {
  variantId: string;
  sku: string;
  priceBdt: number | null;
  compareAtPriceBdt: number | null;
  quantityOnHand: number;
  quantityReserved: number;
}

export interface BulkActionProductState {
  productId: string;
  title: string;
  slug: string;
  productType: "single" | "combo";
  isPublished: boolean;
  categoryId: string | null;
  categoryName: string | null;
  sizeGuideId: string | null;
  /** Publishability blockers, empty when publishable. */
  publishBlockers: string[];
  /** Active variants only; empty for combos. */
  variants: BulkActionVariantState[];
  combo: { priceBdt: number; compareAtPriceBdt: number | null } | null;
}

export interface BulkActionClassification {
  status: BulkActionItemStatus;
  reason: string | null;
  diff: string[];
}

export interface BulkActionContext {
  /** Target category for the category action, resolved by the service. */
  targetCategory?: {
    id: string;
    name: string;
    /** Null when the target is an active manual leaf category. */
    blocker: string | null;
  };
  /** Product ids whose size guide would mismatch the target category. */
  sizeGuideMismatchProductIds?: ReadonlySet<string>;
}

function taka(amount: number | null): string {
  return amount === null ? "not set" : `৳${amount.toLocaleString("en-US")}`;
}

function range(values: number[]): string {
  if (values.length === 0) return "none";
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? String(min) : `${min}–${max}`;
}

export function classifyBulkAction(
  input: CatalogBulkActionInput,
  product: BulkActionProductState,
  context: BulkActionContext = {},
): BulkActionClassification {
  switch (input.action) {
    case "publish": {
      if (product.isPublished) {
        return { status: "already", reason: "Already published.", diff: [] };
      }
      if (product.publishBlockers.length > 0) {
        return {
          status: "blocked",
          reason: product.publishBlockers.join(" "),
          diff: [],
        };
      }
      return { status: "ready", reason: null, diff: ["Draft → Published"] };
    }
    case "unpublish": {
      if (!product.isPublished) {
        return { status: "already", reason: "Already a draft.", diff: [] };
      }
      return { status: "ready", reason: null, diff: ["Published → Draft"] };
    }
    case "price":
      return classifyPrice(input, product);
    case "stock":
      return classifyStock(input, product);
    case "category":
      return classifyCategory(input, product, context);
  }
}

function classifyPrice(
  input: Extract<CatalogBulkActionInput, { action: "price" }>,
  product: BulkActionProductState,
): BulkActionClassification {
  if (
    input.compareAt.mode === "set" &&
    input.compareAt.compareAtPriceBdt <= input.priceBdt
  ) {
    return {
      status: "blocked",
      reason: "Compare-at price must be higher than the selling price.",
      diff: [],
    };
  }

  const current: {
    priceBdt: number | null;
    compareAtPriceBdt: number | null;
  }[] =
    product.productType === "combo"
      ? product.combo
        ? [product.combo]
        : []
      : product.variants;
  if (current.length === 0) {
    return {
      status: "blocked",
      reason:
        product.productType === "combo"
          ? "Combo is not configured yet."
          : "No active variants to price.",
      diff: [],
    };
  }

  if (
    input.compareAt.mode === "keep" &&
    current.some(
      (entry) =>
        entry.compareAtPriceBdt !== null &&
        entry.compareAtPriceBdt <= input.priceBdt,
    )
  ) {
    return {
      status: "blocked",
      reason:
        "Existing compare-at price is not higher than the new price. Choose clear or set a higher compare-at price.",
      diff: [],
    };
  }

  const compareMatches = (entry: {
    compareAtPriceBdt: number | null;
  }): boolean => {
    switch (input.compareAt.mode) {
      case "keep":
        return true;
      case "clear":
        return entry.compareAtPriceBdt === null;
      case "set":
        return entry.compareAtPriceBdt === input.compareAt.compareAtPriceBdt;
    }
  };
  if (
    current.every(
      (entry) => entry.priceBdt === input.priceBdt && compareMatches(entry),
    )
  ) {
    return { status: "already", reason: "Price already matches.", diff: [] };
  }

  const diff = [
    `Price ${range(current.map((entry) => entry.priceBdt ?? 0))} → ${taka(input.priceBdt)}${current.length > 1 ? ` (${current.length} variants)` : ""}`,
  ];
  if (input.compareAt.mode === "clear") diff.push("Compare-at price cleared");
  if (input.compareAt.mode === "set") {
    diff.push(
      `Compare-at ${range(current.map((entry) => entry.compareAtPriceBdt ?? 0))} → ${taka(input.compareAt.compareAtPriceBdt)}`,
    );
  }
  return { status: "ready", reason: null, diff };
}

function classifyStock(
  input: Extract<CatalogBulkActionInput, { action: "stock" }>,
  product: BulkActionProductState,
): BulkActionClassification {
  if (product.productType === "combo") {
    return {
      status: "blocked",
      reason: "Combo stock comes from its component products.",
      diff: [],
    };
  }
  if (product.variants.length === 0) {
    return { status: "blocked", reason: "No active variants.", diff: [] };
  }
  if (input.mode === "set" && input.quantity < 0) {
    return {
      status: "blocked",
      reason: "Stock cannot be set below zero.",
      diff: [],
    };
  }
  if (input.mode === "delta" && input.quantity === 0) {
    return {
      status: "blocked",
      reason: "Stock change cannot be zero.",
      diff: [],
    };
  }

  const nextFor = (variant: BulkActionVariantState) =>
    input.mode === "set"
      ? input.quantity
      : variant.quantityOnHand + input.quantity;

  const belowReserved = product.variants.filter(
    (variant) => nextFor(variant) < variant.quantityReserved,
  );
  if (belowReserved.length > 0) {
    return {
      status: "blocked",
      reason: `Would drop below reserved stock on ${belowReserved.length} variant(s) (${belowReserved
        .slice(0, 3)
        .map((variant) => variant.sku)
        .join(", ")}).`,
      diff: [],
    };
  }
  if (
    input.mode === "set" &&
    product.variants.every(
      (variant) => variant.quantityOnHand === input.quantity,
    )
  ) {
    return { status: "already", reason: "Stock already matches.", diff: [] };
  }

  return {
    status: "ready",
    reason: null,
    diff: [
      `Stock per variant ${range(product.variants.map((variant) => variant.quantityOnHand))} → ${range(product.variants.map(nextFor))} (${product.variants.length} variants)`,
    ],
  };
}

function classifyCategory(
  input: Extract<CatalogBulkActionInput, { action: "category" }>,
  product: BulkActionProductState,
  context: BulkActionContext,
): BulkActionClassification {
  const target = context.targetCategory;
  if (!target) {
    return {
      status: "blocked",
      reason: "Target category not found.",
      diff: [],
    };
  }
  if (target.blocker) {
    return { status: "blocked", reason: target.blocker, diff: [] };
  }
  const mismatch =
    product.sizeGuideId !== null &&
    (context.sizeGuideMismatchProductIds?.has(product.productId) ?? false);
  if (product.categoryId === target.id && !mismatch) {
    return {
      status: "already",
      reason: "Already in this category.",
      diff: [],
    };
  }
  if (mismatch && !input.clearSizeGuideIfMismatch) {
    return {
      status: "blocked",
      reason:
        "Assigned size guide does not match the new category. Tick “clear size guide if it mismatches” to move and clear it.",
      diff: [],
    };
  }
  const diff = [
    `Category ${product.categoryName ?? "Uncategorized"} → ${target.name}`,
  ];
  if (mismatch) diff.push("Size guide cleared (does not match new category)");
  return { status: "ready", reason: null, diff };
}

/**
 * Preview hash binds the action input to the exact product state it was
 * previewed against; commit recomputes it and refuses stale previews.
 */
export function bulkActionPreviewHash(
  input: CatalogBulkActionInput,
  items: readonly {
    productId: string;
    status: BulkActionItemStatus;
    reason: string | null;
    diff: readonly string[];
    stateFingerprint: string;
  }[],
): string {
  return createHash("sha256")
    .update(JSON.stringify({ input, items }))
    .digest("hex");
}

export function bulkActionIdempotencyHash(idempotencyKey: string): string {
  return createHash("sha256")
    .update(`catalog-bulk-action:${idempotencyKey}`)
    .digest("hex");
}

export function productStateFingerprint(
  product: BulkActionProductState,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        published: product.isPublished,
        categoryId: product.categoryId,
        sizeGuideId: product.sizeGuideId,
        blockers: product.publishBlockers,
        variants: product.variants.map((variant) => [
          variant.variantId,
          variant.priceBdt,
          variant.compareAtPriceBdt,
          variant.quantityOnHand,
          variant.quantityReserved,
        ]),
        combo: product.combo,
      }),
    )
    .digest("hex");
}
