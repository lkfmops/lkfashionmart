import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  AnyPgColumn,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  CATALOG_MEDIA_RENDITIONS,
  MAX_CATALOG_MEDIA_DERIVATIVE_BYTES,
  MAX_CATALOG_MEDIA_UPLOAD_BYTES,
  type CatalogMediaContentType,
  type CatalogMediaDerivatives,
  type CatalogMediaStatus,
  type CatalogMeasurementKey,
} from "@lkfashionmart/contracts";

export const catalogSchema = pgSchema("catalog");

export const catalogCategory = catalogSchema.table(
  "category",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    parentId: uuid("parent_id").references(
      (): AnyPgColumn => catalogCategory.id,
      { onDelete: "restrict" },
    ),
    imageObjectKey: text("image_object_key"),
    imageSha256: text("image_sha256"),
    imageSizeBytes: integer("image_size_bytes"),
    imageWidth: integer("image_width"),
    imageHeight: integer("image_height"),
    isActive: boolean("is_active").notNull().default(true),
    /**
     * "manual" categories hold assigned products; "combo_products" is a
     * virtual collection containing combo products automatically; a manual parent scopes it to that subtree.
     * A product's primary category is always a manual category.
     */
    membershipRule: text("membership_rule")
      .$type<"manual" | "combo_products">()
      .notNull()
      .default("manual"),
    editRevision: integer("edit_revision").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("category_slug_uidx").on(table.slug),
    check(
      "category_membership_rule_check",
      sql`${table.membershipRule} in ('manual', 'combo_products')`,
    ),
    index("category_parent_idx").on(table.parentId),
    check(
      "category_name_nonempty_check",
      sql`${table.name} = btrim(${table.name}) AND length(${table.name}) > 0`,
    ),
    check(
      "category_slug_format_check",
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      "category_image_metadata_check",
      sql`(${table.imageObjectKey} is null and ${table.imageSha256} is null and ${table.imageSizeBytes} is null and ${table.imageWidth} is null and ${table.imageHeight} is null) or (${table.imageObjectKey} is not null and ${table.imageSha256} is not null and ${table.imageSizeBytes} is not null and ${table.imageWidth} is not null and ${table.imageHeight} is not null and ${table.imageSha256} ~ '^[0-9a-f]{64}$' and ${table.imageSizeBytes} between 1 and ${sql.raw(String(MAX_CATALOG_MEDIA_DERIVATIVE_BYTES))} and ${table.imageWidth} between 1 and ${sql.raw(String(CATALOG_MEDIA_RENDITIONS.card.width))} and ${table.imageHeight} between 1 and ${sql.raw(String(CATALOG_MEDIA_RENDITIONS.card.height))})`,
    ),
    check(
      "category_image_object_key_check",
      sql`${table.imageObjectKey} is null or ${table.imageObjectKey} = 'published/catalog/categories/' || ${table.id}::text || '/' || ${table.imageSha256} || '.webp'`,
    ),
    check(
      "category_parent_not_self_check",
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`,
    ),
    check("category_edit_revision_check", sql`${table.editRevision} > 0`),
  ],
);

export const catalogSizeGuide = catalogSchema.table(
  "size_guide",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => catalogCategory.id, { onDelete: "restrict" }),
    fit: text("fit"),
    measurementBasis: text("measurement_basis")
      .$type<"garment" | "body">()
      .notNull(),
    editRevision: integer("edit_revision").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("size_guide_category_id_idx").on(table.categoryId),
    check(
      "size_guide_name_nonempty_check",
      sql`${table.name} = btrim(${table.name}) AND length(${table.name}) > 0`,
    ),
    check(
      "size_guide_measurement_basis_check",
      sql`${table.measurementBasis} in ('garment', 'body')`,
    ),
    check("size_guide_edit_revision_check", sql`${table.editRevision} > 0`),
  ],
);

export const catalogSizeGuideRow = catalogSchema.table(
  "size_guide_row",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    guideId: uuid("guide_id")
      .notNull()
      .references(() => catalogSizeGuide.id, { onDelete: "cascade" }),
    sizeLabel: text("size_label").notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (table) => [
    uniqueIndex("size_guide_row_label_uidx").on(
      table.guideId,
      sql`lower(btrim(${table.sizeLabel}))`,
    ),
    uniqueIndex("size_guide_row_order_uidx").on(table.guideId, table.sortOrder),
    check(
      "size_guide_row_label_nonempty_check",
      sql`${table.sizeLabel} = btrim(${table.sizeLabel}) AND length(${table.sizeLabel}) > 0`,
    ),
    check("size_guide_row_order_check", sql`${table.sortOrder} >= 0`),
  ],
);

export const catalogSizeGuideMeasurement = catalogSchema.table(
  "size_guide_measurement",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    rowId: uuid("row_id")
      .notNull()
      .references(() => catalogSizeGuideRow.id, { onDelete: "cascade" }),
    key: text("key").$type<CatalogMeasurementKey>().notNull(),
    valueIn: numeric("value_in", { precision: 6, scale: 1 }).notNull(),
  },
  (table) => [
    uniqueIndex("size_guide_measurement_key_uidx").on(table.rowId, table.key),
    check(
      "size_guide_measurement_key_check",
      sql`${table.key} in ('height', 'chest_width', 'body_length', 'shoulder_width', 'sleeve_length', 'waist', 'hip', 'inseam', 'outseam', 'rise', 'thigh', 'hem')`,
    ),
    check("size_guide_measurement_value_check", sql`${table.valueIn} > 0`),
  ],
);

export const catalogProduct = catalogSchema.table(
  "product",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productType: text("product_type")
      .$type<"single" | "combo">()
      .notNull()
      .default("single"),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    /** Plain text of the description, kept for search, feeds and checks. */
    description: text("description"),
    /** The formatted description as Tiptap JSON; null for text-only rows. */
    descriptionDocument: jsonb("description_document").$type<
      Record<string, unknown>
    >(),
    audience: text("audience").$type<"men" | "women" | "unisex" | "kids">(),
    categoryId: uuid("category_id").references(() => catalogCategory.id, {
      onDelete: "restrict",
    }),
    fit: text("fit"),
    fabricComposition: text("fabric_composition"),
    fabricGsm: integer("fabric_gsm"),
    careInstructions: text("care_instructions"),
    sizeGuideId: uuid("size_guide_id").references(() => catalogSizeGuide.id, {
      onDelete: "restrict",
    }),
    /** Bulk-create group key: colour-wise siblings share a design code. */
    designCode: text("design_code"),
    colourCode: text("colour_code"),
    isPublished: boolean("is_published").notNull().default(false),
    editRevision: integer("edit_revision").notNull().default(1),
    createCommandId: uuid("create_command_id"),
    createRequestFingerprint: text("create_request_fingerprint"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("product_slug_uidx").on(table.slug),
    uniqueIndex("product_create_command_uidx")
      .on(table.createCommandId)
      .where(sql`${table.createCommandId} is not null`),
    index("product_category_id_idx").on(table.categoryId),
    index("product_design_colour_idx").on(table.designCode, table.colourCode),
    check(
      "product_design_colour_code_check",
      sql`(${table.designCode} is null or ${table.designCode} ~ '^[A-Z0-9][A-Z0-9-]{0,31}$') and (${table.colourCode} is null or ${table.colourCode} ~ '^[a-z0-9]+(-[a-z0-9]+)*$')`,
    ),
    index("product_published_updated_idx").on(
      table.isPublished,
      table.updatedAt,
      table.id,
    ),
    index("product_size_guide_published_idx").on(
      table.sizeGuideId,
      table.isPublished,
    ),
    check(
      "product_slug_format_check",
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      "product_name_nonempty_check",
      sql`${table.name} = btrim(${table.name}) AND length(${table.name}) > 0`,
    ),
    check(
      "product_audience_check",
      sql`${table.audience} is null or ${table.audience} in ('men', 'women', 'unisex', 'kids')`,
    ),
    check(
      "product_type_check",
      sql`${table.productType} in ('single', 'combo')`,
    ),
    check("product_edit_revision_check", sql`${table.editRevision} > 0`),
    check(
      "product_fabric_gsm_check",
      sql`${table.fabricGsm} is null or ${table.fabricGsm} > 0`,
    ),
    check(
      "product_description_document_check",
      sql`${table.descriptionDocument} is null or (jsonb_typeof(${table.descriptionDocument}) = 'object' and ${table.descriptionDocument} ->> 'type' = 'doc')`,
    ),
    check(
      "product_create_command_fingerprint_check",
      sql`(${table.createCommandId} is null and ${table.createRequestFingerprint} is null) or (${table.createCommandId} is not null and ${table.createRequestFingerprint} ~ '^[0-9a-f]{64}$')`,
    ),
  ],
);

export const catalogCombo = catalogSchema.table(
  "combo",
  {
    productId: uuid("product_id")
      .primaryKey()
      .references(() => catalogProduct.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull().default(1),
    selectionMode: text("selection_mode")
      .$type<"fixed_combo" | "mix_colors_one_size" | "mix_sizes_and_colors">()
      .notNull(),
    itemCount: integer("item_count").notNull(),
    priceBdt: integer("price_bdt").notNull(),
    compareAtPriceBdt: integer("compare_at_price_bdt"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("combo_revision_check", sql`${table.revision} > 0`),
    check(
      "combo_selection_mode_check",
      sql`${table.selectionMode} in ('fixed_combo', 'mix_colors_one_size', 'mix_sizes_and_colors')`,
    ),
    check("combo_item_count_check", sql`${table.itemCount} between 2 and 10`),
    check("combo_price_check", sql`${table.priceBdt} between 0 and 2147483647`),
    check(
      "combo_compare_at_price_check",
      sql`${table.compareAtPriceBdt} is null or (${table.compareAtPriceBdt} between 0 and 2147483647 and ${table.compareAtPriceBdt} > ${table.priceBdt})`,
    ),
  ],
);

export const catalogComboComponent = catalogSchema.table(
  "combo_component",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    comboProductId: uuid("combo_product_id")
      .notNull()
      .references(() => catalogCombo.productId, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => catalogProduct.id, { onDelete: "restrict" }),
    fixedColor: text("fixed_color"),
    sortOrder: integer("sort_order").notNull(),
  },
  (table) => [
    uniqueIndex("combo_component_order_uidx").on(
      table.comboProductId,
      table.sortOrder,
    ),
    index("combo_component_product_idx").on(table.productId),
    check(
      "combo_component_not_self_check",
      sql`${table.productId} <> ${table.comboProductId}`,
    ),
    check("combo_component_order_check", sql`${table.sortOrder} >= 0`),
    check(
      "combo_component_fixed_color_check",
      sql`${table.fixedColor} is null or (${table.fixedColor} = btrim(${table.fixedColor}) and length(${table.fixedColor}) between 1 and 80)`,
    ),
  ],
);

export const catalogProductVariant = catalogSchema.table(
  "product_variant",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => catalogProduct.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    color: text("color").notNull(),
    sizeLabel: text("size_label").notNull(),
    priceBdt: integer("price_bdt"),
    compareAtPriceBdt: integer("compare_at_price_bdt"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("product_variant_sku_uidx").on(sql`lower(btrim(${table.sku}))`),
    uniqueIndex("product_variant_product_color_size_uidx").on(
      table.productId,
      sql`lower(btrim(${table.color}))`,
      sql`lower(btrim(${table.sizeLabel}))`,
    ),
    index("product_variant_product_active_idx").on(
      table.productId,
      table.isActive,
    ),
    check(
      "product_variant_fields_nonempty_check",
      sql`${table.sku} = btrim(${table.sku}) AND length(${table.sku}) > 0 AND ${table.color} = btrim(${table.color}) AND length(${table.color}) > 0 AND ${table.sizeLabel} = btrim(${table.sizeLabel}) AND length(${table.sizeLabel}) > 0`,
    ),
    check(
      "product_variant_price_bdt_check",
      sql`${table.priceBdt} is null OR ${table.priceBdt} >= 0`,
    ),
    check(
      "product_variant_compare_at_price_bdt_check",
      sql`${table.compareAtPriceBdt} is null OR (${table.priceBdt} is not null AND ${table.compareAtPriceBdt} > ${table.priceBdt})`,
    ),
  ],
);

export const catalogProductMedia = catalogSchema.table(
  "product_media",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    commandId: uuid("command_id").notNull(),
    productId: uuid("product_id")
      .notNull()
      .references(() => catalogProduct.id, { onDelete: "restrict" }),
    variantId: uuid("variant_id").references(() => catalogProductVariant.id, {
      onDelete: "set null",
    }),
    objectKey: text("object_key").notNull(),
    contentType: text("content_type")
      .$type<CatalogMediaContentType>()
      .notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sourceSha256: text("source_sha256").notNull(),
    derivatives: jsonb("derivatives")
      .$type<CatalogMediaDerivatives>()
      .notNull()
      .default([]),
    altText: text("alt_text").notNull(),
    reason: text("reason"),
    deletionReason: text("deletion_reason"),
    sortOrder: integer("sort_order").notNull(),
    status: text("status").$type<CatalogMediaStatus>().notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("product_media_command_uidx").on(table.commandId),
    uniqueIndex("product_media_product_order_uidx").on(
      table.productId,
      table.sortOrder,
    ),
    index("product_media_variant_idx").on(table.variantId),
    check(
      "product_media_object_key_check",
      sql`${table.objectKey} = 'quarantine/' || ${table.id}::text || '/source'`,
    ),
    check(
      "product_media_content_type_check",
      sql`${table.contentType} in ('image/jpeg', 'image/png', 'image/webp')`,
    ),
    check(
      "product_media_size_check",
      sql`${table.sizeBytes} between 1 and ${sql.raw(String(MAX_CATALOG_MEDIA_UPLOAD_BYTES))}`,
    ),
    check(
      "product_media_sha256_check",
      sql`${table.sourceSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "product_media_alt_text_check",
      sql`${table.altText} = btrim(${table.altText}) and length(${table.altText}) between 1 and 500`,
    ),
    check(
      "product_media_reason_check",
      sql`${table.reason} is null or (${table.reason} = btrim(${table.reason}) and length(${table.reason}) between 3 and 500)`,
    ),
    check(
      "product_media_deletion_reason_check",
      sql`${table.deletionReason} is null or (${table.deletionReason} = btrim(${table.deletionReason}) and length(${table.deletionReason}) between 3 and 500)`,
    ),
    check("product_media_sort_order_check", sql`${table.sortOrder} >= 0`),
    check(
      "product_media_status_check",
      sql`${table.status} in ('uploading', 'quarantined', 'processing', 'ready', 'rejected', 'deleting', 'deleted')`,
    ),
    check(
      "product_media_derivatives_check",
      sql`jsonb_typeof(${table.derivatives}) = 'array' and jsonb_array_length(${table.derivatives}) <= 2 and (${table.status} <> 'ready' or jsonb_array_length(${table.derivatives}) = 2)`,
    ),
    check(
      "product_media_created_by_check",
      sql`${table.createdBy} = btrim(${table.createdBy}) and length(${table.createdBy}) > 0`,
    ),
  ],
);

/**
 * Old product/category slugs after a rename, so indexed/shared URLs
 * 308-redirect to the current slug instead of 404ing. One row per
 * (kind, old slug); renaming back deletes the row for the restored slug.
 */
export const catalogSlugRedirect = catalogSchema.table(
  "slug_redirect",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    kind: text("kind").$type<"product" | "category">().notNull(),
    oldSlug: text("old_slug").notNull(),
    productId: uuid("product_id").references(() => catalogProduct.id, {
      onDelete: "cascade",
    }),
    categoryId: uuid("category_id").references(() => catalogCategory.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("slug_redirect_kind_old_slug_uidx").on(
      table.kind,
      table.oldSlug,
    ),
    check(
      "slug_redirect_kind_check",
      sql`${table.kind} in ('product', 'category')`,
    ),
    check(
      "slug_redirect_target_check",
      sql`(${table.kind} = 'product' and ${table.productId} is not null and ${table.categoryId} is null) or (${table.kind} = 'category' and ${table.categoryId} is not null and ${table.productId} is null)`,
    ),
    check(
      "slug_redirect_old_slug_format_check",
      sql`${table.oldSlug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
  ],
);

/**
 * One row per bulk-create commit: audit log, idempotent replay detection
 * (input_hash) and undo scope (created_product_ids) in a single table.
 */
export const catalogBulkBatch = catalogSchema.table(
  "bulk_batch",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: text("actor_id").notNull(),
    mode: text("mode")
      .$type<"create" | "bulk-action">()
      .notNull()
      .default("create"),
    status: text("status")
      .$type<"committed" | "published" | "undone">()
      .notNull()
      .default("committed"),
    inputHash: text("input_hash").notNull(),
    counts: jsonb("counts").$type<Record<string, number>>().notNull(),
    createdProductIds: jsonb("created_product_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("bulk_batch_input_hash_uidx").on(table.inputHash),
    check(
      "bulk_batch_mode_check",
      sql`${table.mode} in ('create', 'bulk-action')`,
    ),
    check(
      "bulk_batch_status_check",
      sql`${table.status} in ('committed', 'published', 'undone')`,
    ),
    check(
      "bulk_batch_input_hash_check",
      sql`${table.inputHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "bulk_batch_actor_check",
      sql`${table.actorId} = btrim(${table.actorId}) and length(${table.actorId}) > 0`,
    ),
  ],
);
