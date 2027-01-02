import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { AuthorizationService } from "@nestjs/authorization";
import type {
  BulkCreateCounts,
  BulkCreatePreviewItem,
  CatalogBulkCreateCommitInput,
  CatalogBulkCreateCommitResult,
  CatalogBulkCreateInput,
  CatalogBulkCreatePreview,
  CatalogBulkPublishResult,
  CatalogBulkUndoResult,
} from "@lkfashionmart/contracts";
import { and, eq, inArray, sql } from "drizzle-orm";
import { AuditService } from "../platform/audit/audit.service.js";
import type { AuditTransaction } from "../platform/audit/audit.types.js";
import { DatabaseService } from "../platform/database/database.service.js";
import type { AccessPrincipal } from "../platform/authorization/permissions.service.js";
import {
  inventoryStockBalance,
  inventoryStockMovement,
} from "../inventory/inventory-schema.js";
import { customerOrderLine } from "../orders/orders-schema.js";
import { requireActiveLeafCategory } from "./catalog-category.helpers.js";
import {
  catalogBulkBatch,
  catalogProduct,
  catalogProductMedia,
  catalogProductVariant,
} from "./catalog-schema.js";
import { CatalogPolicy } from "./catalog.policy.js";
import {
  bulkCreateInputHash,
  expandBulkCreate,
  type ExpandedBulkProduct,
} from "./bulk-create.js";
import { invalidatePublishedFilterOptionsCache } from "./published-filter-cache.js";

interface ClassifiedProduct {
  product: ExpandedBulkProduct;
  item: BulkCreatePreviewItem;
}

@Injectable()
export class CatalogBulkService {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async preview(
    actor: AccessPrincipal,
    input: CatalogBulkCreateInput,
  ): Promise<CatalogBulkCreatePreview> {
    await this.authorization.authorize(CatalogPolicy, "manage", actor);
    return this.database.db.transaction(async (transaction) => {
      const { items, errors, warnings } = await this.classify(
        transaction,
        input,
      );
      return {
        inputHash: bulkCreateInputHash(input),
        counts: countsFor(input, items),
        warnings,
        errors,
        items,
      };
    });
  }

  async commit(
    actor: AccessPrincipal,
    input: CatalogBulkCreateCommitInput,
  ): Promise<CatalogBulkCreateCommitResult> {
    const { inputHash, ...manifest } = input;
    if (bulkCreateInputHash(manifest) !== inputHash) {
      throw new BadRequestException(
        "Preview is stale. Run preview again before committing.",
      );
    }

    const result = await this.database.db.transaction(async (transaction) => {
      await this.authorization.authorize(
        CatalogPolicy,
        "manage",
        actor,
        transaction,
      );
      await transaction.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${inputHash}, 0))`,
      );

      const [existingBatch] = await transaction
        .select()
        .from(catalogBulkBatch)
        .where(eq(catalogBulkBatch.inputHash, inputHash))
        .limit(1);
      if (existingBatch) {
        const summary = existingBatch.summary as {
          created?: CatalogBulkCreateCommitResult["created"];
          skipped?: BulkCreatePreviewItem[];
        };
        return {
          batchId: existingBatch.id,
          replayed: true,
          counts: existingBatch.counts as unknown as BulkCreateCounts,
          created: summary.created ?? [],
          skipped: summary.skipped ?? [],
        } satisfies CatalogBulkCreateCommitResult;
      }

      const { classified, items, errors } = await this.classify(
        transaction,
        manifest,
      );
      if (errors.length > 0) {
        throw new BadRequestException(errors[0]);
      }
      const conflicts = items.filter((item) => item.status === "conflict");
      if (conflicts.length > 0) {
        throw new ConflictException(
          `${conflicts.length} product(s) conflict with existing catalogue data. Resolve them in preview first.`,
        );
      }

      const toCreate = classified.filter(
        ({ item }) => item.status === "create",
      );
      const skipped = items.filter((item) => item.status === "skip");
      const counts = countsFor(manifest, items);
      const created: CatalogBulkCreateCommitResult["created"] = [];

      const [batch] = await transaction
        .insert(catalogBulkBatch)
        .values({
          actorId: actor.id,
          mode: "create",
          status: "committed",
          inputHash,
          counts: { ...counts },
          createdProductIds: [],
          summary: {},
        })
        .returning({ id: catalogBulkBatch.id });
      if (!batch) throw new Error("Bulk batch insert returned no row.");

      for (const { product } of toCreate) {
        const [row] = await transaction
          .insert(catalogProduct)
          .values({
            productType: "single",
            slug: product.slug,
            name: product.title,
            description: product.description,
            audience: manifest.audience,
            categoryId: manifest.categoryId,
            designCode: product.designCode,
            colourCode: product.colour.code,
            isPublished: false,
          })
          .onConflictDoNothing({ target: catalogProduct.slug })
          .returning({ id: catalogProduct.id });
        if (!row) continue; // raced with another create: skip, never suffix

        const variants = await transaction
          .insert(catalogProductVariant)
          .values(
            product.variants.map((variant) => ({
              productId: row.id,
              sku: variant.sku,
              color: variant.color,
              sizeLabel: variant.sizeLabel,
              priceBdt: manifest.priceBdt,
              isActive: true,
            })),
          )
          .returning({ id: catalogProductVariant.id });

        if (manifest.stockPerVariant > 0) {
          await transaction.insert(inventoryStockBalance).values(
            variants.map((variant) => ({
              variantId: variant.id,
              quantityOnHand: manifest.stockPerVariant,
              quantityReserved: 0,
            })),
          );
          await transaction.insert(inventoryStockMovement).values(
            variants.map((variant) => ({
              variantId: variant.id,
              quantityDelta: manifest.stockPerVariant,
              quantityAfter: manifest.stockPerVariant,
              reason: `Bulk create initial stock (batch ${batch.id})`,
              actorId: actor.id,
              commandId: randomUUID(),
            })),
          );
        }

        created.push({
          productId: row.id,
          slug: product.slug,
          title: product.title,
          designCode: product.designCode,
          colourCode: product.colour.code,
          imageFilename: product.imageFilename,
          altText: product.altText,
        });
      }

      await transaction
        .update(catalogBulkBatch)
        .set({
          createdProductIds: created.map((entry) => entry.productId),
          summary: { created, skipped },
          updatedAt: new Date(),
        })
        .where(eq(catalogBulkBatch.id, batch.id));

      await this.audit.append(transaction, {
        actorType: "user",
        actorId: actor.id,
        eventType: "catalog.bulk_create_committed",
        subjectType: "catalog_bulk_batch",
        subjectId: batch.id,
        reason: "Bulk create commit",
        metadata: {
          created: created.length,
          skipped: skipped.length,
          variants: counts.variants,
          totalUnits: counts.totalUnits,
        },
      });

      return {
        batchId: batch.id,
        replayed: false,
        counts,
        created,
        skipped,
      } satisfies CatalogBulkCreateCommitResult;
    });
    await invalidatePublishedFilterOptionsCache();
    return result;
  }

  async publishBatch(
    actor: AccessPrincipal,
    batchId: string,
  ): Promise<CatalogBulkPublishResult> {
    const result = await this.database.db.transaction(async (transaction) => {
      await this.authorization.authorize(
        CatalogPolicy,
        "manage",
        actor,
        transaction,
      );
      const batch = await this.requireBatch(transaction, batchId);
      if (batch.status === "undone") {
        throw new BadRequestException("This batch was undone.");
      }
      const failures: CatalogBulkPublishResult["failures"] = [];
      let published = 0;

      for (const productId of batch.createdProductIds) {
        const [product] = await transaction
          .select()
          .from(catalogProduct)
          .where(eq(catalogProduct.id, productId))
          .for("update")
          .limit(1);
        if (!product || product.isPublished) continue;
        const reason = await this.publishBlocker(transaction, product);
        if (reason) {
          failures.push({ productId, slug: product.slug, reason });
          continue;
        }
        await transaction
          .update(catalogProduct)
          .set({
            isPublished: true,
            editRevision: product.editRevision + 1,
            updatedAt: new Date(),
          })
          .where(eq(catalogProduct.id, productId));
        published += 1;
      }

      if (failures.length === 0) {
        await transaction
          .update(catalogBulkBatch)
          .set({ status: "published", updatedAt: new Date() })
          .where(eq(catalogBulkBatch.id, batchId));
      }
      await this.audit.append(transaction, {
        actorType: "user",
        actorId: actor.id,
        eventType: "catalog.bulk_create_published",
        subjectType: "catalog_bulk_batch",
        subjectId: batchId,
        reason: "Bulk create publish all",
        metadata: { published, failures: failures.length },
      });
      return { batchId, published, failures };
    });
    await invalidatePublishedFilterOptionsCache();
    return result;
  }

  async undoBatch(
    actor: AccessPrincipal,
    batchId: string,
  ): Promise<CatalogBulkUndoResult> {
    const result = await this.database.db.transaction(async (transaction) => {
      await this.authorization.authorize(
        CatalogPolicy,
        "manage",
        actor,
        transaction,
      );
      const batch = await this.requireBatch(transaction, batchId);
      if (batch.status === "undone") return { batchId, undone: 0 };
      if (batch.createdProductIds.length === 0) {
        await transaction
          .update(catalogBulkBatch)
          .set({ status: "undone", updatedAt: new Date() })
          .where(eq(catalogBulkBatch.id, batchId));
        return { batchId, undone: 0 };
      }

      const variants = await transaction
        .select({ id: catalogProductVariant.id })
        .from(catalogProductVariant)
        .where(
          inArray(catalogProductVariant.productId, batch.createdProductIds),
        );
      if (variants.length > 0) {
        const [ordered] = await transaction
          .select({ id: customerOrderLine.id })
          .from(customerOrderLine)
          .where(
            inArray(
              customerOrderLine.variantId,
              variants.map((variant) => variant.id),
            ),
          )
          .limit(1);
        if (ordered) {
          throw new ConflictException(
            "This batch already has orders and cannot be undone.",
          );
        }
      }

      await transaction
        .update(catalogProduct)
        .set({
          isPublished: false,
          editRevision: sql`${catalogProduct.editRevision} + 1`,
          updatedAt: new Date(),
        })
        .where(inArray(catalogProduct.id, batch.createdProductIds));
      await transaction
        .update(catalogProductVariant)
        .set({ isActive: false, updatedAt: new Date() })
        .where(
          inArray(catalogProductVariant.productId, batch.createdProductIds),
        );
      await transaction
        .update(catalogBulkBatch)
        .set({ status: "undone", updatedAt: new Date() })
        .where(eq(catalogBulkBatch.id, batchId));
      await this.audit.append(transaction, {
        actorType: "user",
        actorId: actor.id,
        eventType: "catalog.bulk_create_undone",
        subjectType: "catalog_bulk_batch",
        subjectId: batchId,
        reason: "Bulk create undo batch",
        metadata: { undone: batch.createdProductIds.length },
      });
      return { batchId, undone: batch.createdProductIds.length };
    });
    await invalidatePublishedFilterOptionsCache();
    return result;
  }

  private async requireBatch(transaction: AuditTransaction, batchId: string) {
    const [batch] = await transaction
      .select()
      .from(catalogBulkBatch)
      .where(eq(catalogBulkBatch.id, batchId))
      .for("update")
      .limit(1);
    if (!batch) throw new NotFoundException("Bulk batch not found");
    return batch;
  }

  private async publishBlocker(
    transaction: AuditTransaction,
    product: typeof catalogProduct.$inferSelect,
  ): Promise<string | null> {
    if (!product.categoryId) return "No category assigned.";
    try {
      await requireActiveLeafCategory(transaction, product.categoryId);
    } catch {
      return "Category is not an active leaf category.";
    }
    if (!product.description?.trim()) return "Description is missing.";
    const variants = await transaction
      .select()
      .from(catalogProductVariant)
      .where(
        and(
          eq(catalogProductVariant.productId, product.id),
          eq(catalogProductVariant.isActive, true),
        ),
      );
    if (variants.length === 0) return "No active variants.";
    if (variants.some((variant) => variant.priceBdt === null)) {
      return "A variant has no price.";
    }
    const [readyImage] = await transaction
      .select({ id: catalogProductMedia.id })
      .from(catalogProductMedia)
      .where(
        and(
          eq(catalogProductMedia.productId, product.id),
          eq(catalogProductMedia.status, "ready"),
        ),
      )
      .limit(1);
    if (!readyImage) return "No ready image uploaded yet.";
    return null;
  }

  private async classify(
    transaction: AuditTransaction,
    input: CatalogBulkCreateInput,
  ): Promise<{
    classified: ClassifiedProduct[];
    items: BulkCreatePreviewItem[];
    errors: string[];
    warnings: string[];
  }> {
    const expansion = expandBulkCreate(input);
    const errors = [...expansion.errors];
    try {
      await requireActiveLeafCategory(transaction, input.categoryId);
    } catch (error) {
      errors.push(
        error instanceof Error
          ? error.message
          : "Category must be an active leaf category.",
      );
    }

    const slugs = expansion.products.map((product) => product.slug);
    const skus = expansion.products.flatMap((product) =>
      product.variants.map((variant) => variant.sku.toLowerCase()),
    );
    const existingProducts = slugs.length
      ? await transaction
          .select()
          .from(catalogProduct)
          .where(inArray(catalogProduct.slug, slugs))
      : [];
    const existingVariants = skus.length
      ? await transaction
          .select({
            sku: catalogProductVariant.sku,
            productId: catalogProductVariant.productId,
          })
          .from(catalogProductVariant)
          .where(inArray(sql`lower(btrim(${catalogProductVariant.sku}))`, skus))
      : [];
    const productBySlug = new Map(
      existingProducts.map((product) => [product.slug, product]),
    );
    const variantOwnerBySku = new Map(
      existingVariants.map((variant) => [
        variant.sku.trim().toLowerCase(),
        variant.productId,
      ]),
    );

    const classified = expansion.products.map((product) => {
      const existing = productBySlug.get(product.slug);
      let status: BulkCreatePreviewItem["status"] = "create";
      let reason: string | null = null;
      if (existing) {
        const sameIdentity =
          (existing.designCode === null ||
            existing.designCode === product.designCode) &&
          (existing.colourCode === null ||
            existing.colourCode === product.colour.code);
        status = sameIdentity ? "skip" : "conflict";
        reason = sameIdentity
          ? "Already exists; left untouched (stock unchanged)."
          : "Slug already belongs to a different design/colour.";
      } else {
        const foreignSku = product.variants.find((variant) =>
          variantOwnerBySku.has(variant.sku.toLowerCase()),
        );
        if (foreignSku) {
          status = "conflict";
          reason = `SKU ${foreignSku.sku} already belongs to another product.`;
        }
      }
      const item: BulkCreatePreviewItem = {
        designCode: product.designCode,
        colourCode: product.colour.code,
        colourName: product.colour.name,
        title: product.title,
        slug: product.slug,
        skus: product.variants.map((variant) => variant.sku),
        imageFilename: product.imageFilename,
        altText: product.altText,
        status: errors.length > 0 && status === "create" ? "error" : status,
        reason,
        existingProductId: existing?.id ?? null,
      };
      return { product, item };
    });

    return {
      classified,
      items: classified.map(({ item }) => item),
      errors,
      warnings: expansion.warnings,
    };
  }
}

function countsFor(
  input: CatalogBulkCreateInput,
  items: BulkCreatePreviewItem[],
): BulkCreateCounts {
  const count = (status: BulkCreatePreviewItem["status"]) =>
    items.filter((item) => item.status === status).length;
  const create = count("create");
  return {
    create,
    skip: count("skip"),
    conflict: count("conflict"),
    error: count("error"),
    products: items.length,
    variants: create * input.sizes.length,
    totalUnits: create * input.sizes.length * input.stockPerVariant,
  };
}
