import { z } from "zod";
import { CatalogAudienceSchema } from "./products.js";

/**
 * Bulk create: one manifest expands a designs x colours matrix into
 * colour-wise separate products. Identity is deterministic (slug + SKU);
 * a collision is Skip/Conflict, never an auto-suffixed duplicate.
 */

export const BULK_CREATE_COLOURS = [
  { code: "white", name: "White", skuCode: "WHT" },
  { code: "sky-blue", name: "Sky Blue", skuCode: "SKY" },
  { code: "navy-blue", name: "Navy Blue", skuCode: "NVY" },
  { code: "red", name: "Red", skuCode: "RED" },
  { code: "sunshine-yellow", name: "Sunshine Yellow", skuCode: "YEL" },
  { code: "mint-sage-green", name: "Mint Sage Green", skuCode: "MNT" },
  { code: "black", name: "Black", skuCode: "BLK" },
  { code: "grey-melange", name: "Grey Melange", skuCode: "GRY" },
  { code: "baby-pink", name: "Baby Pink", skuCode: "PNK" },
  { code: "lavender", name: "Lavender", skuCode: "LAV" },
  { code: "peach", name: "Peach", skuCode: "PCH" },
] as const;

export type BulkCreateColour = (typeof BULK_CREATE_COLOURS)[number];

export const BULK_CREATE_DEFAULT_SIZES = [
  "3-4 Years",
  "4-5 Years",
  "5-6 Years",
  "6-7 Years",
  "7-8 Years",
  "8-10 Years",
  "10-12 Years",
] as const;

export const BulkCreateDesignSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{0,31}$/, "Use letters, digits and hyphens."),
  name: z.string().trim().min(1).max(100),
});
export type BulkCreateDesign = z.infer<typeof BulkCreateDesignSchema>;

export const BulkCreateCellSchema = z.strictObject({
  designCode: BulkCreateDesignSchema.shape.code,
  colourCode: z.string().trim().min(1).max(40),
  imageFilename: z.string().trim().min(1).max(300),
});
export type BulkCreateCell = z.infer<typeof BulkCreateCellSchema>;

export const CatalogBulkCreateInputSchema = z.strictObject({
  categoryId: z.uuid(),
  audience: CatalogAudienceSchema,
  priceBdt: z.number().int().positive().max(2_147_483_647),
  stockPerVariant: z.number().int().min(0).max(1_000_000),
  sizes: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  titleTemplate: z.string().trim().min(1).max(160),
  descriptionTemplate: z.string().trim().min(1).max(5000),
  altTemplate: z.string().trim().min(1).max(500),
  designs: z.array(BulkCreateDesignSchema).min(1).max(100),
  cells: z.array(BulkCreateCellSchema).min(1).max(500),
});
export type CatalogBulkCreateInput = z.infer<
  typeof CatalogBulkCreateInputSchema
>;

export const CatalogBulkCreateCommitInputSchema =
  CatalogBulkCreateInputSchema.extend({
    inputHash: z.string().regex(/^[0-9a-f]{64}$/),
  });
export type CatalogBulkCreateCommitInput = z.infer<
  typeof CatalogBulkCreateCommitInputSchema
>;

export const BulkCreateItemStatusSchema = z.enum([
  "create",
  "skip",
  "conflict",
  "error",
]);
export type BulkCreateItemStatus = z.infer<typeof BulkCreateItemStatusSchema>;

export const BulkCreatePreviewItemSchema = z.strictObject({
  designCode: z.string(),
  colourCode: z.string(),
  colourName: z.string(),
  title: z.string(),
  slug: z.string(),
  skus: z.array(z.string()),
  imageFilename: z.string(),
  altText: z.string(),
  status: BulkCreateItemStatusSchema,
  reason: z.string().nullable(),
  existingProductId: z.uuid().nullable(),
});
export type BulkCreatePreviewItem = z.infer<typeof BulkCreatePreviewItemSchema>;

export const BulkCreateCountsSchema = z.strictObject({
  create: z.number().int().min(0),
  skip: z.number().int().min(0),
  conflict: z.number().int().min(0),
  error: z.number().int().min(0),
  products: z.number().int().min(0),
  variants: z.number().int().min(0),
  totalUnits: z.number().int().min(0),
});
export type BulkCreateCounts = z.infer<typeof BulkCreateCountsSchema>;

export const CatalogBulkCreatePreviewSchema = z.strictObject({
  inputHash: z.string(),
  counts: BulkCreateCountsSchema,
  warnings: z.array(z.string()),
  errors: z.array(z.string()),
  items: z.array(BulkCreatePreviewItemSchema),
});
export type CatalogBulkCreatePreview = z.infer<
  typeof CatalogBulkCreatePreviewSchema
>;

export const BulkCreateCreatedProductSchema = z.strictObject({
  productId: z.uuid(),
  slug: z.string(),
  title: z.string(),
  designCode: z.string(),
  colourCode: z.string(),
  imageFilename: z.string(),
  altText: z.string(),
});
export type BulkCreateCreatedProduct = z.infer<
  typeof BulkCreateCreatedProductSchema
>;

export const CatalogBulkCreateCommitResultSchema = z.strictObject({
  batchId: z.uuid(),
  replayed: z.boolean(),
  counts: BulkCreateCountsSchema,
  created: z.array(BulkCreateCreatedProductSchema),
  skipped: z.array(BulkCreatePreviewItemSchema),
});
export type CatalogBulkCreateCommitResult = z.infer<
  typeof CatalogBulkCreateCommitResultSchema
>;

export const CatalogBulkBatchActionInputSchema = z.strictObject({
  batchId: z.uuid(),
});
export type CatalogBulkBatchActionInput = z.infer<
  typeof CatalogBulkBatchActionInputSchema
>;

export const CatalogBulkPublishResultSchema = z.strictObject({
  batchId: z.uuid(),
  published: z.number().int().min(0),
  failures: z.array(
    z.strictObject({
      productId: z.uuid(),
      slug: z.string(),
      reason: z.string(),
    }),
  ),
});
export type CatalogBulkPublishResult = z.infer<
  typeof CatalogBulkPublishResultSchema
>;

export const CatalogBulkUndoResultSchema = z.strictObject({
  batchId: z.uuid(),
  undone: z.number().int().min(0),
});
export type CatalogBulkUndoResult = z.infer<typeof CatalogBulkUndoResultSchema>;
