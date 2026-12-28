import { z } from "zod";
import { CatalogComboSchema } from "./combos.js";
import { CatalogProductDetailImageSchema } from "./media.js";
import { ProductDescriptionDocumentSchema } from "./product-description.js";
import {
  CatalogAudienceSchema,
  CatalogFabricGsmSchema,
  CatalogManagedProductVariantSchema,
  CatalogProductSchema,
  CatalogProductSlugSchema,
  CatalogProductVariantInputSchema,
  CatalogProductVariantSchema,
  CatalogPublishedProductSchema,
  type CatalogProductVariantInput,
} from "./products.js";
import { CatalogSizeGuideSchema } from "./size-guides.js";

// Schemas that carry the formatted description live apart from products.ts,
// so storefront code that only lists products does not bundle Tiptap.

export const CatalogProductDetailSchema = CatalogPublishedProductSchema.extend({
  /** The formatted description; `description` holds its plain text. */
  descriptionDocument: ProductDescriptionDocumentSchema.nullable(),
  images: CatalogProductDetailImageSchema.array().max(12),
  variants: CatalogProductVariantSchema.array(),
  sizeGuide: CatalogSizeGuideSchema.nullable(),
  combo: CatalogComboSchema.nullable().default(null),
});
export type CatalogProductDetail = z.infer<typeof CatalogProductDetailSchema>;

export const CatalogManagedProductDetailSchema = CatalogProductSchema.extend({
  descriptionDocument: ProductDescriptionDocumentSchema.nullable(),
  editRevision: z.number().int().positive(),
  variants: CatalogManagedProductVariantSchema.array(),
  sizeGuide: CatalogSizeGuideSchema.nullable(),
  combo: CatalogComboSchema.nullable().default(null),
});
export type CatalogManagedProductDetail = z.infer<
  typeof CatalogManagedProductDetailSchema
>;

const CatalogProductFieldsSchema = z.strictObject({
  productType: z.enum(["single", "combo"]).optional(),
  slug: CatalogProductSlugSchema.optional(),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(5000).nullable().optional(),
  /**
   * The formatted description. When given, it replaces `description`, which
   * the API sets to the document's plain text.
   */
  descriptionDocument: ProductDescriptionDocumentSchema.nullable().optional(),
  audience: CatalogAudienceSchema,
  categoryId: z.uuid().nullable().optional(),
  fit: z.string().trim().min(1).max(80).nullable().optional(),
  fabricComposition: z.string().trim().max(1000).nullable().optional(),
  fabricGsm: CatalogFabricGsmSchema.nullable().optional(),
  careInstructions: z.string().trim().max(2000).nullable().optional(),
  sizeGuideId: z.uuid().nullable().optional(),
  variants: z.array(CatalogProductVariantInputSchema).max(200).optional(),
  isPublished: z.boolean().optional(),
});

export const CatalogProductSlugSuggestionQuerySchema = z.strictObject({
  name: CatalogProductFieldsSchema.shape.name,
});
export type CatalogProductSlugSuggestionQuery = z.infer<
  typeof CatalogProductSlugSuggestionQuerySchema
>;

export const CatalogProductCreateSchema = CatalogProductFieldsSchema.extend({
  commandId: z.uuid().optional(),
  reason: z.string().trim().min(3).max(500).optional(),
}).check(({ value, issues }) => {
  for (const issue of validateVariantInputs(value)) {
    issues.push({
      code: "custom",
      ...issue,
      input: value,
      continue: true,
    });
  }
});
export type CatalogProductCreateInput = z.input<
  typeof CatalogProductCreateSchema
>;

export const CatalogProductUpdateSchema = CatalogProductFieldsSchema.partial()
  .omit({ productType: true })
  .extend({
    audience: CatalogAudienceSchema.nullable().optional(),
    categoryId: z.uuid().nullable().optional(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .refine(
    ({ reason: _reason, ...changes }) => Object.keys(changes).length > 0,
    { message: "At least one product field must change." },
  )
  .check(({ value, issues }) => {
    for (const issue of validateVariantInputs(value)) {
      issues.push({
        code: "custom",
        ...issue,
        input: value,
        continue: true,
      });
    }
  });
export type CatalogProductUpdateInput = z.input<
  typeof CatalogProductUpdateSchema
>;

function validateVariantInputs(input: {
  variants?: CatalogProductVariantInput[];
}): Array<{ path: (string | number)[]; message: string }> {
  const issues: Array<{ path: (string | number)[]; message: string }> = [];
  const variants = input.variants ?? [];
  const skus = new Set<string>();
  const combinations = new Set<string>();

  for (const [index, variant] of variants.entries()) {
    const sku = variant.sku.trim().toLowerCase();
    const combination = `${variant.color.trim().toLowerCase()}\u0000${variant.sizeLabel.trim().toLowerCase()}`;
    if (skus.has(sku)) {
      issues.push({
        path: ["variants", index, "sku"],
        message: "Variant SKUs must be unique.",
      });
    }
    if (combinations.has(combination)) {
      issues.push({
        path: ["variants", index, "sizeLabel"],
        message: "Each color and size combination may appear only once.",
      });
    }
    skus.add(sku);
    combinations.add(combination);
    if (
      variant.compareAtPrice &&
      (variant.price === null ||
        variant.compareAtPrice.amountBdt <= variant.price.amountBdt)
    ) {
      issues.push({
        path: ["variants", index, "compareAtPrice"],
        message:
          "Regular price must be greater than the current selling price.",
      });
    }
  }
  return issues;
}
