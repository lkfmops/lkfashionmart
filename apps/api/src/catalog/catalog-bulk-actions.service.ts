import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { AuthorizationService } from "@nestjs/authorization";
import {
  MAX_BULK_ACTION_PRODUCTS,
  type CatalogBulkActionCommitInput,
  type CatalogBulkActionCommitResult,
  type CatalogBulkActionInput,
  type CatalogBulkActionPreview,
  type CatalogBulkActionPreviewItem,
  type CatalogBulkActionUndoResult,
  type CatalogBulkSelectionInput,
  type CatalogBulkSelectionResult,
} from "@lkfashionmart/contracts";
import {
  and,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { AuditService } from "../platform/audit/audit.service.js";
import type { AuditTransaction } from "../platform/audit/audit.types.js";
import { DatabaseService } from "../platform/database/database.service.js";
import type { AccessPrincipal } from "../platform/authorization/permissions.service.js";
import {
  inventoryStockBalance,
  inventoryStockMovement,
} from "../inventory/inventory-schema.js";
import { customerOrder, customerOrderLine } from "../orders/orders-schema.js";
import {
  catalogBulkBatch,
  catalogCategory,
  catalogCombo,
  catalogComboComponent,
  catalogProduct,
  catalogProductMedia,
  catalogProductVariant,
  catalogSizeGuide,
  catalogSizeGuideRow,
} from "./catalog-schema.js";
import { CatalogPolicy } from "./catalog.policy.js";
import {
  bulkActionIdempotencyHash,
  bulkActionPreviewHash,
  classifyBulkAction,
  productStateFingerprint,
  type BulkActionContext,
  type BulkActionProductState,
} from "./bulk-actions.js";
import { invalidatePublishedFilterOptionsCache } from "./published-filter-cache.js";

interface VariantSnapshot {
  variantId: string;
  priceBdt: number | null;
  compareAtPriceBdt: number | null;
  quantityOnHand: number;
  /** Stock delta this batch applied to the variant (0 for other actions). */
  stockDelta: number;
}

interface ProductSnapshot {
  productId: string;
  title: string;
  isPublished: boolean;
  categoryId: string | null;
  sizeGuideId: string | null;
  variants: VariantSnapshot[];
  combo: { priceBdt: number; compareAtPriceBdt: number | null } | null;
}

interface BulkActionBatchSummary {
  action?: CatalogBulkActionInput["action"];
  result?: CatalogBulkActionCommitResult;
  snapshot?: ProductSnapshot[];
  undoneProductIds?: string[];
}

interface ClassifiedItem {
  state: BulkActionProductState | null;
  item: CatalogBulkActionPreviewItem;
  stateFingerprint: string;
  clearSizeGuide: boolean;
}

@Injectable()
export class CatalogBulkActionsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async selection(
    actor: AccessPrincipal,
    input: CatalogBulkSelectionInput,
  ): Promise<CatalogBulkSelectionResult> {
    await this.authorization.authorize(CatalogPolicy, "manage", actor);
    const predicates = [];
    if (input.search) {
      const pattern = `%${escapeLikeWildcards(input.search)}%`;
      predicates.push(
        or(
          ilike(catalogProduct.name, pattern),
          ilike(catalogProduct.slug, pattern),
          exists(
            this.database.db
              .select({ id: catalogProductVariant.id })
              .from(catalogProductVariant)
              .where(
                and(
                  eq(catalogProductVariant.productId, catalogProduct.id),
                  ilike(catalogProductVariant.sku, pattern),
                ),
              ),
          ),
        ),
      );
    }
    if (input.categoryId) {
      predicates.push(
        input.categoryId === "uncategorized"
          ? isNull(catalogProduct.categoryId)
          : eq(catalogProduct.categoryId, input.categoryId),
      );
    }
    if (input.status) {
      predicates.push(
        eq(catalogProduct.isPublished, input.status === "published"),
      );
    }
    const where = predicates.length ? and(...predicates) : undefined;
    const [total] = await this.database.db
      .select({ value: count() })
      .from(catalogProduct)
      .where(where);
    const rows = await this.database.db
      .select({ id: catalogProduct.id })
      .from(catalogProduct)
      .where(where)
      .orderBy(desc(catalogProduct.updatedAt), desc(catalogProduct.id))
      .limit(MAX_BULK_ACTION_PRODUCTS);
    const totalMatching = total?.value ?? 0;
    return {
      productIds: rows.map((row) => row.id),
      totalMatching,
      truncated: totalMatching > rows.length,
    };
  }

  async preview(
    actor: AccessPrincipal,
    input: CatalogBulkActionInput,
  ): Promise<CatalogBulkActionPreview> {
    await this.authorization.authorize(CatalogPolicy, "manage", actor);
    return this.database.db.transaction(async (transaction) => {
      const classified = await this.classify(transaction, input, false);
      return previewFrom(input, classified);
    });
  }

  async commit(
    actor: AccessPrincipal,
    input: CatalogBulkActionCommitInput,
  ): Promise<CatalogBulkActionCommitResult> {
    const result = await this.database.db.transaction(async (transaction) => {
      await this.authorization.authorize(
        CatalogPolicy,
        "manage",
        actor,
        transaction,
      );
      const inputHash = bulkActionIdempotencyHash(input.idempotencyKey);
      await transaction.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${inputHash}, 0))`,
      );
      const [existing] = await transaction
        .select()
        .from(catalogBulkBatch)
        .where(eq(catalogBulkBatch.inputHash, inputHash))
        .limit(1);
      if (existing) {
        const summary = existing.summary as BulkActionBatchSummary;
        if (!summary.result) {
          throw new ConflictException(
            "This idempotency key was already used for another bulk operation.",
          );
        }
        return { ...summary.result, replayed: true };
      }

      const classified = await this.classify(transaction, input.input, true);
      const preview = previewFrom(input.input, classified);
      if (preview.previewHash !== input.previewHash) {
        throw new BadRequestException(
          "Preview is stale. Product data changed since preview; run preview again.",
        );
      }
      if (input.applyMode === "all-or-nothing" && preview.counts.blocked > 0) {
        throw new ConflictException(
          `${preview.counts.blocked} product(s) are blocked. Fix them or commit ready items only.`,
        );
      }

      const ready = classified.filter(
        (entry) => entry.item.status === "ready" && entry.state,
      );
      const snapshot = ready.map((entry) =>
        snapshotFor(input.input, entry.state as BulkActionProductState),
      );

      const [batch] = await transaction
        .insert(catalogBulkBatch)
        .values({
          actorId: actor.id,
          mode: "bulk-action",
          status: "committed",
          inputHash,
          counts: { ...preview.counts, applied: ready.length },
          createdProductIds: ready.map((entry) => entry.item.productId),
          summary: {},
        })
        .returning({ id: catalogBulkBatch.id });
      if (!batch) throw new Error("Bulk batch insert returned no row.");

      for (const entry of ready) {
        await this.apply(
          transaction,
          actor,
          batch.id,
          input.input,
          entry.state as BulkActionProductState,
          entry.clearSizeGuide,
        );
      }

      const failures = classified
        .filter((entry) => entry.item.status === "blocked")
        .map((entry) => ({
          productId: entry.item.productId,
          title: entry.item.title,
          reason: entry.item.reason ?? "Blocked.",
        }));
      const commitResult: CatalogBulkActionCommitResult = {
        batchId: batch.id,
        replayed: false,
        action: input.input.action,
        applied: ready.length,
        blocked: preview.counts.blocked,
        already: preview.counts.already,
        failures,
      };
      const summary: BulkActionBatchSummary = {
        action: input.input.action,
        result: commitResult,
        snapshot,
        undoneProductIds: [],
      };
      await transaction
        .update(catalogBulkBatch)
        .set({
          summary: summary as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        })
        .where(eq(catalogBulkBatch.id, batch.id));
      await this.audit.append(transaction, {
        actorType: "user",
        actorId: actor.id,
        eventType: "catalog.bulk_action_committed",
        subjectType: "catalog_bulk_batch",
        subjectId: batch.id,
        reason: `Bulk ${input.input.action}`,
        metadata: {
          action: input.input.action,
          applied: ready.length,
          blocked: preview.counts.blocked,
          already: preview.counts.already,
        },
      });
      return commitResult;
    });
    await invalidatePublishedFilterOptionsCache();
    return result;
  }

  async undo(
    actor: AccessPrincipal,
    batchId: string,
  ): Promise<CatalogBulkActionUndoResult> {
    const result = await this.database.db.transaction(async (transaction) => {
      await this.authorization.authorize(
        CatalogPolicy,
        "manage",
        actor,
        transaction,
      );
      const [batch] = await transaction
        .select()
        .from(catalogBulkBatch)
        .where(eq(catalogBulkBatch.id, batchId))
        .for("update")
        .limit(1);
      if (!batch) throw new NotFoundException("Bulk batch not found");
      if (batch.mode !== "bulk-action") {
        throw new BadRequestException(
          "This batch is not a bulk action batch.",
        );
      }
      const summary = batch.summary as BulkActionBatchSummary;
      const snapshot = summary.snapshot ?? [];
      if (batch.status === "undone") {
        return { batchId, undone: 0, failures: [] };
      }

      // Publishing/stock changes that already produced orders are not
      // safely reversible; refuse the whole undo with the reason.
      if (summary.action === "publish" || summary.action === "stock") {
        const variantIds = snapshot.flatMap((entry) =>
          entry.variants.map((variant) => variant.variantId),
        );
        if (variantIds.length > 0) {
          const [ordered] = await transaction
            .select({ id: customerOrderLine.id })
            .from(customerOrderLine)
            .innerJoin(
              customerOrder,
              eq(customerOrder.id, customerOrderLine.orderId),
            )
            .where(
              and(
                inArray(customerOrderLine.variantId, variantIds),
                gt(customerOrder.createdAt, batch.createdAt),
              ),
            )
            .limit(1);
          if (ordered) {
            throw new ConflictException(
              "Orders were placed after this batch, so it cannot be undone safely.",
            );
          }
        }
      }

      const alreadyUndone = new Set(summary.undoneProductIds ?? []);
      const failures: CatalogBulkActionUndoResult["failures"] = [];
      let undone = 0;
      for (const entry of snapshot) {
        if (alreadyUndone.has(entry.productId)) continue;
        const reason = await this.undoOne(
          transaction,
          actor,
          batchId,
          summary.action,
          entry,
        );
        if (reason) {
          failures.push({
            productId: entry.productId,
            title: entry.title,
            reason,
          });
        } else {
          undone += 1;
          alreadyUndone.add(entry.productId);
        }
      }

      const complete = failures.length === 0;
      await transaction
        .update(catalogBulkBatch)
        .set({
          status: complete ? "undone" : "committed",
          summary: {
            ...summary,
            undoneProductIds: [...alreadyUndone],
          } as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        })
        .where(eq(catalogBulkBatch.id, batchId));
      await this.audit.append(transaction, {
        actorType: "user",
        actorId: actor.id,
        eventType: "catalog.bulk_action_undone",
        subjectType: "catalog_bulk_batch",
        subjectId: batchId,
        reason: `Bulk ${summary.action ?? "action"} undo`,
        metadata: { undone, failures: failures.length },
      });
      return { batchId, undone, failures };
    });
    await invalidatePublishedFilterOptionsCache();
    return result;
  }

  private async undoOne(
    transaction: AuditTransaction,
    actor: AccessPrincipal,
    batchId: string,
    action: CatalogBulkActionInput["action"] | undefined,
    entry: ProductSnapshot,
  ): Promise<string | null> {
    const [product] = await transaction
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, entry.productId))
      .for("update")
      .limit(1);
    if (!product) return "Product no longer exists.";

    switch (action) {
      case "publish":
      case "unpublish": {
        if (action === "unpublish" && !product.isPublished) {
          const [state] = await this.loadStates(
            transaction,
            [entry.productId],
            false,
          );
          if (state && state.publishBlockers.length > 0) {
            return `Cannot republish: ${state.publishBlockers.join(" ")}`;
          }
        }
        await transaction
          .update(catalogProduct)
          .set({
            isPublished: entry.isPublished,
            editRevision: sql`${catalogProduct.editRevision} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(catalogProduct.id, entry.productId));
        return null;
      }
      case "price": {
        for (const variant of entry.variants) {
          await transaction
            .update(catalogProductVariant)
            .set({
              priceBdt: variant.priceBdt,
              compareAtPriceBdt: variant.compareAtPriceBdt,
              updatedAt: new Date(),
            })
            .where(eq(catalogProductVariant.id, variant.variantId));
        }
        if (entry.combo) {
          await transaction
            .update(catalogCombo)
            .set({
              priceBdt: entry.combo.priceBdt,
              compareAtPriceBdt: entry.combo.compareAtPriceBdt,
              updatedAt: new Date(),
            })
            .where(eq(catalogCombo.productId, entry.productId));
        }
        await this.touchProduct(transaction, entry.productId);
        return null;
      }
      case "stock": {
        for (const variant of entry.variants) {
          if (variant.stockDelta === 0) continue;
          const [balance] = await transaction
            .select()
            .from(inventoryStockBalance)
            .where(eq(inventoryStockBalance.variantId, variant.variantId))
            .for("update")
            .limit(1);
          const onHand = balance?.quantityOnHand ?? 0;
          const reserved = balance?.quantityReserved ?? 0;
          const next = onHand - variant.stockDelta;
          if (next < reserved || next < 0) {
            return "Reversing this stock change would drop below reserved stock.";
          }
        }
        for (const variant of entry.variants) {
          if (variant.stockDelta === 0) continue;
          const [balance] = await transaction
            .select()
            .from(inventoryStockBalance)
            .where(eq(inventoryStockBalance.variantId, variant.variantId))
            .limit(1);
          const next = (balance?.quantityOnHand ?? 0) - variant.stockDelta;
          await upsertBalance(transaction, variant.variantId, next);
          await transaction.insert(inventoryStockMovement).values({
            variantId: variant.variantId,
            quantityDelta: -variant.stockDelta,
            quantityAfter: next,
            reason: `Bulk stock undo (batch ${batchId})`,
            actorId: actor.id,
            commandId: randomUUID(),
          });
        }
        await this.touchProduct(transaction, entry.productId);
        return null;
      }
      case "category": {
        if (entry.categoryId) {
          const blocker = await categoryBlocker(transaction, entry.categoryId);
          if (blocker) return `Cannot restore category: ${blocker}`;
        }
        await transaction
          .update(catalogProduct)
          .set({
            categoryId: entry.categoryId,
            sizeGuideId: entry.sizeGuideId,
            editRevision: sql`${catalogProduct.editRevision} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(catalogProduct.id, entry.productId));
        return null;
      }
      default:
        return "Unknown bulk action.";
    }
  }

  private async apply(
    transaction: AuditTransaction,
    actor: AccessPrincipal,
    batchId: string,
    input: CatalogBulkActionInput,
    state: BulkActionProductState,
    clearSizeGuide: boolean,
  ): Promise<void> {
    switch (input.action) {
      case "publish":
      case "unpublish":
        await transaction
          .update(catalogProduct)
          .set({
            isPublished: input.action === "publish",
            editRevision: sql`${catalogProduct.editRevision} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(catalogProduct.id, state.productId));
        return;
      case "price": {
        const compareAt =
          input.compareAt.mode === "keep"
            ? undefined
            : input.compareAt.mode === "clear"
              ? null
              : input.compareAt.compareAtPriceBdt;
        if (state.productType === "combo") {
          await transaction
            .update(catalogCombo)
            .set({
              priceBdt: input.priceBdt,
              ...(compareAt !== undefined
                ? { compareAtPriceBdt: compareAt }
                : {}),
              updatedAt: new Date(),
            })
            .where(eq(catalogCombo.productId, state.productId));
        } else {
          for (const variant of state.variants) {
            await transaction
              .update(catalogProductVariant)
              .set({
                priceBdt: input.priceBdt,
                ...(compareAt !== undefined
                  ? { compareAtPriceBdt: compareAt }
                  : {}),
                updatedAt: new Date(),
              })
              .where(eq(catalogProductVariant.id, variant.variantId));
          }
        }
        await this.touchProduct(transaction, state.productId);
        return;
      }
      case "stock": {
        for (const variant of state.variants) {
          const next =
            input.mode === "set"
              ? input.quantity
              : variant.quantityOnHand + input.quantity;
          const delta = next - variant.quantityOnHand;
          if (delta === 0) continue;
          await upsertBalance(transaction, variant.variantId, next);
          await transaction.insert(inventoryStockMovement).values({
            variantId: variant.variantId,
            quantityDelta: delta,
            quantityAfter: next,
            reason: `Bulk stock ${input.mode} ${input.quantity}: ${input.reason} (batch ${batchId})`.slice(
              0,
              500,
            ),
            actorId: actor.id,
            commandId: randomUUID(),
          });
        }
        await this.touchProduct(transaction, state.productId);
        return;
      }
      case "category": {
        const clearGuide = clearSizeGuide && state.sizeGuideId !== null;
        await transaction
          .update(catalogProduct)
          .set({
            categoryId: input.categoryId,
            ...(clearGuide ? { sizeGuideId: null } : {}),
            editRevision: sql`${catalogProduct.editRevision} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(catalogProduct.id, state.productId));
        return;
      }
    }
  }

  private async touchProduct(
    transaction: AuditTransaction,
    productId: string,
  ): Promise<void> {
    await transaction
      .update(catalogProduct)
      .set({
        editRevision: sql`${catalogProduct.editRevision} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(catalogProduct.id, productId));
  }

  private async classify(
    transaction: AuditTransaction,
    input: CatalogBulkActionInput,
    lock: boolean,
  ): Promise<ClassifiedItem[]> {
    const states = await this.loadStates(transaction, input.productIds, lock);
    const stateById = new Map(
      states.map((state) => [state.productId, state]),
    );
    const context = await this.actionContext(transaction, input, states);
    return input.productIds.map((productId) => {
      const state = stateById.get(productId) ?? null;
      if (!state) {
        return {
          state: null,
          item: {
            productId,
            title: "Unknown product",
            slug: "",
            status: "blocked" as const,
            reason: "Product no longer exists.",
            diff: [],
          },
          stateFingerprint: "missing",
          clearSizeGuide: false,
        };
      }
      const classified = classifyBulkAction(input, state, context);
      return {
        state,
        item: {
          productId,
          title: state.title,
          slug: state.slug,
          status: classified.status,
          reason: classified.reason,
          diff: classified.diff,
        },
        stateFingerprint: productStateFingerprint(state),
        clearSizeGuide:
          input.action === "category" &&
          input.clearSizeGuideIfMismatch &&
          (context.sizeGuideMismatchProductIds?.has(productId) ?? false),
      };
    });
  }

  private async actionContext(
    transaction: AuditTransaction,
    input: CatalogBulkActionInput,
    states: BulkActionProductState[],
  ): Promise<BulkActionContext> {
    if (input.action !== "category") return {};
    const [target] = await transaction
      .select()
      .from(catalogCategory)
      .where(eq(catalogCategory.id, input.categoryId))
      .limit(1);
    if (!target) {
      return {
        targetCategory: {
          id: input.categoryId,
          name: "Unknown category",
          blocker: "Target category not found.",
        },
      };
    }
    const blocker = await categoryBlocker(transaction, input.categoryId);
    const mismatch = new Set<string>();
    const guideIds = [
      ...new Set(
        states
          .map((state) => state.sizeGuideId)
          .filter((id): id is string => id !== null),
      ),
    ];
    if (guideIds.length > 0) {
      const guides = await transaction
        .select()
        .from(catalogSizeGuide)
        .where(inArray(catalogSizeGuide.id, guideIds));
      const guideById = new Map(guides.map((guide) => [guide.id, guide]));
      const parentMap = await loadParentMap(transaction);
      const products = await transaction
        .select({ id: catalogProduct.id, fit: catalogProduct.fit })
        .from(catalogProduct)
        .where(
          inArray(
            catalogProduct.id,
            states.map((state) => state.productId),
          ),
        );
      const fitById = new Map(products.map((row) => [row.id, row.fit]));
      for (const state of states) {
        if (!state.sizeGuideId) continue;
        const guide = guideById.get(state.sizeGuideId);
        if (!guide) {
          mismatch.add(state.productId);
          continue;
        }
        const categoryMatches = isDescendantOrSelf(
          input.categoryId,
          guide.categoryId,
          parentMap,
        );
        const fitMatches =
          normalize(fitById.get(state.productId)) === normalize(guide.fit);
        if (!categoryMatches || !fitMatches) mismatch.add(state.productId);
      }
    }
    return {
      targetCategory: { id: target.id, name: target.name, blocker },
      sizeGuideMismatchProductIds: mismatch,
    };
  }

  private async loadStates(
    transaction: AuditTransaction,
    productIds: string[],
    lock: boolean,
  ): Promise<BulkActionProductState[]> {
    if (productIds.length === 0) return [];
    const productQuery = transaction
      .select()
      .from(catalogProduct)
      .where(inArray(catalogProduct.id, productIds));
    const products = lock
      ? await productQuery.for("update")
      : await productQuery;
    const ids = products.map((product) => product.id);

    const [variants, combos, components, readyMedia, categories] =
      await Promise.all([
        transaction
          .select()
          .from(catalogProductVariant)
          .where(
            and(
              inArray(catalogProductVariant.productId, ids),
              eq(catalogProductVariant.isActive, true),
            ),
          ),
        transaction
          .select()
          .from(catalogCombo)
          .where(inArray(catalogCombo.productId, ids)),
        transaction
          .select({ comboProductId: catalogComboComponent.comboProductId })
          .from(catalogComboComponent)
          .where(inArray(catalogComboComponent.comboProductId, ids)),
        transaction
          .select({ productId: catalogProductMedia.productId })
          .from(catalogProductMedia)
          .where(
            and(
              inArray(catalogProductMedia.productId, ids),
              eq(catalogProductMedia.status, "ready"),
            ),
          ),
        transaction.select().from(catalogCategory),
      ]);

    const variantIds = variants.map((variant) => variant.id);
    const balances = variantIds.length
      ? await transaction
          .select()
          .from(inventoryStockBalance)
          .where(inArray(inventoryStockBalance.variantId, variantIds))
      : [];
    const balanceByVariant = new Map(
      balances.map((balance) => [balance.variantId, balance]),
    );
    const variantsByProduct = groupBy(variants, (variant) => variant.productId);
    const comboByProduct = new Map(
      combos.map((combo) => [combo.productId, combo]),
    );
    const componentCount = new Map<string, number>();
    for (const component of components) {
      componentCount.set(
        component.comboProductId,
        (componentCount.get(component.comboProductId) ?? 0) + 1,
      );
    }
    const readyImageProducts = new Set(
      readyMedia.map((media) => media.productId),
    );
    const categoryById = new Map(
      categories.map((category) => [category.id, category]),
    );
    const manualParentIds = new Set(
      categories
        .filter((category) => category.membershipRule === "manual")
        .map((category) => category.parentId)
        .filter((id): id is string => id !== null),
    );
    const parentMap = new Map(
      categories.map((category) => [category.id, category.parentId]),
    );

    const guideIds = [
      ...new Set(
        products
          .map((product) => product.sizeGuideId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const guides = guideIds.length
      ? await transaction
          .select()
          .from(catalogSizeGuide)
          .where(inArray(catalogSizeGuide.id, guideIds))
      : [];
    const guideRows = guideIds.length
      ? await transaction
          .select()
          .from(catalogSizeGuideRow)
          .where(inArray(catalogSizeGuideRow.guideId, guideIds))
      : [];
    const guideById = new Map(guides.map((guide) => [guide.id, guide]));
    const guideSizes = new Map<string, Set<string>>();
    for (const row of guideRows) {
      const sizes = guideSizes.get(row.guideId) ?? new Set<string>();
      sizes.add(normalize(row.sizeLabel));
      guideSizes.set(row.guideId, sizes);
    }

    return products.map((product) => {
      const productVariants = (variantsByProduct.get(product.id) ?? []).map(
        (variant) => ({
          variantId: variant.id,
          sku: variant.sku,
          priceBdt: variant.priceBdt,
          compareAtPriceBdt: variant.compareAtPriceBdt,
          quantityOnHand:
            balanceByVariant.get(variant.id)?.quantityOnHand ?? 0,
          quantityReserved:
            balanceByVariant.get(variant.id)?.quantityReserved ?? 0,
        }),
      );
      const combo = comboByProduct.get(product.id) ?? null;
      const category = product.categoryId
        ? categoryById.get(product.categoryId)
        : undefined;

      const blockers: string[] = [];
      if (!product.audience) blockers.push("Choose a product audience.");
      if (!product.categoryId || !category) {
        blockers.push("Choose a product category.");
      } else if (
        !category.isActive ||
        category.membershipRule !== "manual" ||
        manualParentIds.has(category.id)
      ) {
        blockers.push("Category is not an active leaf category.");
      }
      if (!product.description?.trim()) {
        blockers.push("Add a product-specific description.");
      }
      if (product.productType === "combo") {
        if (!combo || (componentCount.get(product.id) ?? 0) < 2) {
          blockers.push("Configure the combo components.");
        }
      } else {
        if (productVariants.length === 0) {
          blockers.push("Add at least one sellable variant.");
        } else if (
          productVariants.some((variant) => variant.priceBdt === null)
        ) {
          blockers.push("Set a BDT price for every active variant.");
        }
      }
      if (product.sizeGuideId) {
        const guide = guideById.get(product.sizeGuideId);
        if (!guide) {
          blockers.push("Assigned size guide no longer exists.");
        } else {
          const categoryMatches =
            product.categoryId !== null &&
            isDescendantOrSelf(product.categoryId, guide.categoryId, parentMap);
          const fitMatches =
            normalize(product.fit) === normalize(guide.fit) ||
            (product.productType === "combo" && !product.fit?.trim());
          if (!categoryMatches || !fitMatches) {
            blockers.push(
              "Select a size guide that matches the product category and fit.",
            );
          } else if (product.productType !== "combo") {
            const sizes = guideSizes.get(guide.id) ?? new Set<string>();
            const variantSizes = (variantsByProduct.get(product.id) ?? []).map(
              (variant) => normalize(variant.sizeLabel),
            );
            if (variantSizes.some((size) => !sizes.has(size))) {
              blockers.push(
                "Every active variant size must appear in the assigned size guide.",
              );
            }
          }
        }
      }
      if (!readyImageProducts.has(product.id)) {
        blockers.push("Add at least one ready product image.");
      }

      return {
        productId: product.id,
        title: product.name,
        slug: product.slug,
        productType: product.productType,
        isPublished: product.isPublished,
        categoryId: product.categoryId,
        categoryName: category?.name ?? null,
        sizeGuideId: product.sizeGuideId,
        publishBlockers: blockers,
        variants: productVariants,
        combo: combo
          ? {
              priceBdt: combo.priceBdt,
              compareAtPriceBdt: combo.compareAtPriceBdt,
            }
          : null,
      };
    });
  }
}

function previewFrom(
  input: CatalogBulkActionInput,
  classified: ClassifiedItem[],
): CatalogBulkActionPreview {
  const counts = {
    ready: classified.filter((entry) => entry.item.status === "ready")
      .length,
    blocked: classified.filter((entry) => entry.item.status === "blocked")
      .length,
    already: classified.filter((entry) => entry.item.status === "already")
      .length,
    total: classified.length,
  };
  return {
    previewHash: bulkActionPreviewHash(
      input,
      classified.map((entry) => ({
        productId: entry.item.productId,
        status: entry.item.status,
        reason: entry.item.reason,
        diff: entry.item.diff,
        stateFingerprint: entry.stateFingerprint,
      })),
    ),
    action: input.action,
    counts,
    items: classified.map((entry) => entry.item),
  };
}

function snapshotFor(
  input: CatalogBulkActionInput,
  state: BulkActionProductState,
): ProductSnapshot {
  return {
    productId: state.productId,
    title: state.title,
    isPublished: state.isPublished,
    categoryId: state.categoryId,
    sizeGuideId: state.sizeGuideId,
    variants: state.variants.map((variant) => ({
      variantId: variant.variantId,
      priceBdt: variant.priceBdt,
      compareAtPriceBdt: variant.compareAtPriceBdt,
      quantityOnHand: variant.quantityOnHand,
      stockDelta:
        input.action === "stock"
          ? (input.mode === "set"
              ? input.quantity
              : variant.quantityOnHand + input.quantity) -
            variant.quantityOnHand
          : 0,
    })),
    combo: state.combo,
  };
}

async function upsertBalance(
  transaction: AuditTransaction,
  variantId: string,
  quantityOnHand: number,
): Promise<void> {
  await transaction
    .insert(inventoryStockBalance)
    .values({ variantId, quantityOnHand, quantityReserved: 0 })
    .onConflictDoUpdate({
      target: inventoryStockBalance.variantId,
      set: { quantityOnHand, updatedAt: new Date() },
    });
}

async function categoryBlocker(
  transaction: AuditTransaction,
  categoryId: string,
): Promise<string | null> {
  const [category] = await transaction
    .select()
    .from(catalogCategory)
    .where(eq(catalogCategory.id, categoryId))
    .limit(1);
  if (!category) return "Target category not found.";
  if (!category.isActive) return "Select an active category.";
  if (category.membershipRule !== "manual") {
    return "A virtual collection cannot be a product's primary category.";
  }
  const [child] = await transaction
    .select({ id: catalogCategory.id })
    .from(catalogCategory)
    .where(
      and(
        eq(catalogCategory.parentId, categoryId),
        eq(catalogCategory.membershipRule, "manual"),
      ),
    )
    .limit(1);
  if (child) return "Products must use a leaf category.";
  return null;
}

async function loadParentMap(
  transaction: AuditTransaction,
): Promise<Map<string, string | null>> {
  const categories = await transaction
    .select({ id: catalogCategory.id, parentId: catalogCategory.parentId })
    .from(catalogCategory);
  return new Map(categories.map((row) => [row.id, row.parentId]));
}

function isDescendantOrSelf(
  categoryId: string,
  ancestorId: string,
  parentMap: ReadonlyMap<string, string | null>,
): boolean {
  const visited = new Set<string>();
  let current: string | null = categoryId;
  while (current && !visited.has(current)) {
    if (current === ancestorId) return true;
    visited.add(current);
    current = parentMap.get(current) ?? null;
  }
  return false;
}

function groupBy<T>(
  rows: readonly T[],
  key: (row: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row)) ?? [];
    group.push(row);
    groups.set(key(row), group);
  }
  return groups;
}

function normalize(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function escapeLikeWildcards(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}
