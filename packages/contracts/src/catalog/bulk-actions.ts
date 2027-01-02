import { z } from "zod";

/**
 * Bulk actions on existing products (publish / unpublish / price / stock /
 * category) from the admin product list. Every action is previewed first:
 * ready / blocked / already-in-state with per-product reasons and diffs,
 * then committed in one transaction under an idempotency key so a retry
 * never double-applies (especially stock deltas).
 */

export const MAX_BULK_ACTION_PRODUCTS = 500;

const ProductIdsSchema = z
  .array(z.uuid())
  .min(1)
  .max(MAX_BULK_ACTION_PRODUCTS)
  .transform((ids) => [...new Set(ids)]);

export const CatalogBulkActionInputSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("publish"),
    productIds: ProductIdsSchema,
  }),
  z.strictObject({
    action: z.literal("unpublish"),
    productIds: ProductIdsSchema,
  }),
  z.strictObject({
    action: z.literal("price"),
    productIds: ProductIdsSchema,
    priceBdt: z.number().int().min(0).max(2_147_483_647),
    compareAt: z.discriminatedUnion("mode", [
      z.strictObject({ mode: z.literal("keep") }),
      z.strictObject({ mode: z.literal("clear") }),
      z.strictObject({
        mode: z.literal("set"),
        compareAtPriceBdt: z.number().int().min(1).max(2_147_483_647),
      }),
    ]),
  }),
  z.strictObject({
    action: z.literal("stock"),
    productIds: ProductIdsSchema,
    mode: z.enum(["set", "delta"]),
    quantity: z.number().int().min(-1_000_000).max(1_000_000),
    reason: z.string().trim().min(3).max(500),
  }),
  z.strictObject({
    action: z.literal("category"),
    productIds: ProductIdsSchema,
    categoryId: z.uuid(),
    clearSizeGuideIfMismatch: z.boolean().default(false),
  }),
]);
export type CatalogBulkActionInput = z.infer<
  typeof CatalogBulkActionInputSchema
>;
export type CatalogBulkActionKind = CatalogBulkActionInput["action"];

export const CatalogBulkActionCommitInputSchema = z.strictObject({
  input: CatalogBulkActionInputSchema,
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  idempotencyKey: z.uuid(),
  applyMode: z.enum(["ready-only", "all-or-nothing"]).default("ready-only"),
});
export type CatalogBulkActionCommitInput = z.infer<
  typeof CatalogBulkActionCommitInputSchema
>;

export const BulkActionItemStatusSchema = z.enum([
  "ready",
  "blocked",
  "already",
]);
export type BulkActionItemStatus = z.infer<typeof BulkActionItemStatusSchema>;

export const CatalogBulkActionPreviewItemSchema = z.strictObject({
  productId: z.uuid(),
  title: z.string(),
  slug: z.string(),
  status: BulkActionItemStatusSchema,
  reason: z.string().nullable(),
  diff: z.array(z.string()).max(20),
});
export type CatalogBulkActionPreviewItem = z.infer<
  typeof CatalogBulkActionPreviewItemSchema
>;

export const CatalogBulkActionCountsSchema = z.strictObject({
  ready: z.number().int().nonnegative(),
  blocked: z.number().int().nonnegative(),
  already: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type CatalogBulkActionCounts = z.infer<
  typeof CatalogBulkActionCountsSchema
>;

export const CatalogBulkActionPreviewSchema = z.strictObject({
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  action: z.enum(["publish", "unpublish", "price", "stock", "category"]),
  counts: CatalogBulkActionCountsSchema,
  items: z.array(CatalogBulkActionPreviewItemSchema),
});
export type CatalogBulkActionPreview = z.infer<
  typeof CatalogBulkActionPreviewSchema
>;

export const CatalogBulkActionCommitResultSchema = z.strictObject({
  batchId: z.uuid(),
  replayed: z.boolean(),
  action: z.enum(["publish", "unpublish", "price", "stock", "category"]),
  applied: z.number().int().nonnegative(),
  blocked: z.number().int().nonnegative(),
  already: z.number().int().nonnegative(),
  failures: z.array(
    z.strictObject({
      productId: z.uuid(),
      title: z.string(),
      reason: z.string(),
    }),
  ),
});
export type CatalogBulkActionCommitResult = z.infer<
  typeof CatalogBulkActionCommitResultSchema
>;

export const CatalogBulkActionUndoInputSchema = z.strictObject({
  batchId: z.uuid(),
});
export type CatalogBulkActionUndoInput = z.infer<
  typeof CatalogBulkActionUndoInputSchema
>;

export const CatalogBulkActionUndoResultSchema = z.strictObject({
  batchId: z.uuid(),
  undone: z.number().int().nonnegative(),
  failures: z.array(
    z.strictObject({
      productId: z.uuid(),
      title: z.string(),
      reason: z.string(),
    }),
  ),
});
export type CatalogBulkActionUndoResult = z.infer<
  typeof CatalogBulkActionUndoResultSchema
>;

/** Resolve "select all matching the current list filter" to product ids. */
export const CatalogBulkSelectionInputSchema = z.strictObject({
  search: z.string().trim().max(200).optional(),
  categoryId: z.union([z.uuid(), z.literal("uncategorized")]).optional(),
  status: z.enum(["draft", "published"]).optional(),
});
export type CatalogBulkSelectionInput = z.infer<
  typeof CatalogBulkSelectionInputSchema
>;

export const CatalogBulkSelectionResultSchema = z.strictObject({
  productIds: z.array(z.uuid()).max(MAX_BULK_ACTION_PRODUCTS),
  totalMatching: z.number().int().nonnegative(),
  truncated: z.boolean(),
});
export type CatalogBulkSelectionResult = z.infer<
  typeof CatalogBulkSelectionResultSchema
>;
