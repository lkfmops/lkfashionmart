import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import { AuthorizationService } from "@nestjs/authorization";
import type {
  CatalogProductDetailImage,
  CatalogProduct,
  CatalogProductListQuery,
  CatalogProductPage,
  CatalogProductFilterOptions,
  CatalogPublishedProductListQuery,
  CatalogPublishedProductPage,
  CatalogPublishedProductSort,
  CatalogProductVariantInput,
  CatalogCategoryReference,
  CatalogPrice,
  CatalogPriceRange,
  CatalogCombo,
  CatalogAudience,
  CatalogAudienceFacet,
  CatalogProductTypeFacet,
} from "@lkfashionmart/contracts";
import {
  API_V1_BASE_PATH,
  CATALOG_PRODUCT_SLUG_MAX_LENGTH,
  CatalogAudienceSchema,
  CatalogProductIdSchema,
  getAvailableComboFacetValues,
  getComboRegularPrice,
  summarizeCatalogCombo,
  CatalogMediaDerivativesSchema,
  MAX_CATALOG_PRODUCT_MEDIA,
  CURRENCY,
} from "@lkfashionmart/contracts";
import {
  invalidatePublishedFilterOptionsCache,
  readPublishedFilterOptionsCache,
  writePublishedFilterOptionsCache,
  type PublishedFilterOptionsCache,
} from "./published-filter-cache.js";
import { MAX_LIST_OFFSET } from "@lkfashionmart/contracts";
import {
  productDescriptionFromText,
  ProductDescriptionDocumentSchema,
  productDescriptionText,
  type ProductDescriptionDocument,
} from "@lkfashionmart/contracts/product-description";
import {
  CatalogProductUpdateSchema,
  type CatalogProductCreateInput,
  type CatalogProductDetail,
  type CatalogManagedProductDetail,
  type CatalogProductUpdateInput,
} from "@lkfashionmart/contracts/product-details";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
  ilike,
  lte,
  isNotNull,
  isNull,
  not,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { AuditService } from "../platform/audit/audit.service.js";
import type { AuditTransaction } from "../platform/audit/audit.types.js";
import { DatabaseService } from "../platform/database/database.service.js";
import type { AccessPrincipal } from "../platform/authorization/permissions.service.js";
import {
  catalogProduct,
  catalogProductVariant,
  catalogProductMedia,
  catalogCategory,
  catalogSizeGuide,
  catalogSizeGuideRow,
  catalogCombo,
  catalogComboComponent,
} from "./catalog-schema.js";
import { CatalogPolicy } from "./catalog.policy.js";
import { inventoryStockBalance } from "../inventory/inventory-schema.js";
import type {
  CatalogCartVariant,
  PurchasableCatalogVariant,
} from "./catalog-cart.port.js";
import { CategoryService } from "./category.service.js";
import {
  isCategoryOrDescendant,
  loadCategoryParentMap,
  loadCategoryReference,
  loadCategoryReferences,
  requireActiveLeafCategory,
} from "./catalog-category.helpers.js";
import { loadCatalogSizeGuideContent } from "./catalog-size-guide.helpers.js";
import {
  catalogSlugBase,
  catalogSlugCandidate,
  findAvailableCatalogSlug,
} from "./catalog-slug.js";
import { recordSlugRedirect } from "./catalog-slug-redirect.helpers.js";
import { catalogSlugRedirect } from "./catalog-schema.js";
import {
  comboHasAvailableSet,
  limitComboAvailabilityForStorefront,
  loadCombo,
  loadCombos,
  validateComboConfiguration,
} from "./catalog-combo.helpers.js";

@Injectable()
export class CatalogService {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
    private readonly categories: CategoryService,
  ) {}

  async findPurchasableVariants(
    variantIds: readonly string[],
    options: { includeImages?: boolean } = {},
  ): Promise<CatalogCartVariant[]> {
    if (variantIds.length === 0) return [];

    const rows = await this.database.db
      .select({
        variantId: catalogProductVariant.id,
        sku: catalogProductVariant.sku,
        productId: catalogProduct.id,
        slug: catalogProduct.slug,
        name: catalogProduct.name,
        color: catalogProductVariant.color,
        sizeLabel: catalogProductVariant.sizeLabel,
        inStock: sql<boolean>`coalesce(${inventoryStockBalance.quantityOnHand}, 0) > coalesce(${inventoryStockBalance.quantityReserved}, 0)`,
        availableQuantity: sql<number>`greatest(coalesce(${inventoryStockBalance.quantityOnHand}, 0) - coalesce(${inventoryStockBalance.quantityReserved}, 0), 0)::int`,
        unitPriceBdt: catalogProductVariant.priceBdt,
        compareAtPriceBdt: catalogProductVariant.compareAtPriceBdt,
      })
      .from(catalogProductVariant)
      .innerJoin(
        catalogProduct,
        eq(catalogProduct.id, catalogProductVariant.productId),
      )
      .leftJoin(
        inventoryStockBalance,
        eq(inventoryStockBalance.variantId, catalogProductVariant.id),
      )
      .where(
        and(
          inArray(catalogProductVariant.id, [...new Set(variantIds)]),
          eq(catalogProductVariant.isActive, true),
          isNotNull(catalogProductVariant.priceBdt),
          ...this.publishedProductEligibilityConditions(),
        ),
      );

    const imagesByProduct = options.includeImages
      ? await this.loadReadyProductImages([
          ...new Set(rows.map(({ productId }) => productId)),
        ])
      : new Map<string, CatalogProductDetailImage[]>();

    return rows.flatMap((row) => {
      if (row.unitPriceBdt === null) return [];
      const productImages = imagesByProduct.get(row.productId) ?? [];
      const image =
        productImages.find(({ variantId }) => variantId === row.variantId) ??
        productImages.find(({ variantId }) => variantId === null);
      return [
        {
          variantId: row.variantId,
          sku: row.sku,
          slug: row.slug,
          name: row.name,
          color: row.color,
          sizeLabel: row.sizeLabel,
          inStock: row.inStock,
          availableQuantity: row.availableQuantity,
          unitPriceBdt: safeAmountBdt(row.unitPriceBdt),
          compareAtPriceBdt:
            row.compareAtPriceBdt === null
              ? null
              : safeAmountBdt(row.compareAtPriceBdt),
          currency: CURRENCY,
          image: image ? { ...image.card, altText: image.altText } : null,
        },
      ];
    });
  }

  async findPurchasableVariantsWithinTransaction(
    transaction: AuditTransaction,
    variantIds: readonly string[],
    options: { allowZeroPrice?: boolean } = {},
  ): Promise<PurchasableCatalogVariant[]> {
    if (variantIds.length === 0) return [];

    const rows = await transaction
      .select({
        variantId: catalogProductVariant.id,
        sku: catalogProductVariant.sku,
        name: catalogProduct.name,
        color: catalogProductVariant.color,
        sizeLabel: catalogProductVariant.sizeLabel,
        unitPriceBdt: catalogProductVariant.priceBdt,
        compareAtPriceBdt: catalogProductVariant.compareAtPriceBdt,
      })
      .from(catalogProductVariant)
      .innerJoin(
        catalogProduct,
        eq(catalogProduct.id, catalogProductVariant.productId),
      )
      .where(
        and(
          inArray(catalogProductVariant.id, [...new Set(variantIds)]),
          eq(catalogProductVariant.isActive, true),
          isNotNull(catalogProductVariant.priceBdt),
          ...this.publishedProductEligibilityConditions(options.allowZeroPrice),
        ),
      )
      .for("share");

    return rows.flatMap((row) => {
      if (row.unitPriceBdt === null) return [];
      return [
        {
          variantId: row.variantId,
          sku: row.sku,
          name: row.name,
          color: row.color,
          sizeLabel: row.sizeLabel,
          unitPriceBdt: safeAmountBdt(row.unitPriceBdt),
          compareAtPriceBdt:
            row.compareAtPriceBdt === null
              ? null
              : safeAmountBdt(row.compareAtPriceBdt),
        },
      ];
    });
  }

  async findPurchasableCombos(productIds: readonly string[]) {
    if (productIds.length === 0) return [];
    const combos = await this.database.db.transaction((transaction) =>
      this.findPurchasableCombosWithinTransaction(transaction, productIds),
    );
    if (combos.length === 0) return [];
    const imagesByProduct = await this.loadReadyProductImages(
      combos.map(({ productId }) => productId),
    );
    return combos.map((combo) => {
      const image = (imagesByProduct.get(combo.productId) ?? []).find(
        ({ variantId }) => variantId === null,
      );
      return {
        ...combo,
        image: image ? { ...image.card, altText: image.altText } : null,
      };
    });
  }

  async findPurchasableCombosWithinTransaction(
    transaction: AuditTransaction,
    productIds: readonly string[],
    options: { allowZeroPrice?: boolean } = {},
  ) {
    if (productIds.length === 0) return [];
    const products = await transaction
      .select({
        id: catalogProduct.id,
        slug: catalogProduct.slug,
        name: catalogProduct.name,
      })
      .from(catalogProduct)
      .where(
        and(
          inArray(catalogProduct.id, [...new Set(productIds)]),
          eq(catalogProduct.productType, "combo"),
          ...this.publishedProductEligibilityConditions(options.allowZeroPrice),
        ),
      );
    if (products.length === 0) return [];
    const combos = await loadCombos(
      transaction,
      products.map(({ id }) => id),
    );
    return products.flatMap((product) => {
      const combo = combos.get(product.id);
      if (!combo) return [];
      return [
        {
          productId: product.id,
          revision: combo.revision,
          slug: product.slug,
          name: product.name,
          priceBdt: combo.price.amountBdt,
          image: null,
          combo,
        },
      ];
    });
  }

  async listPublished(
    query: CatalogPublishedProductListQuery,
  ): Promise<CatalogPublishedProductPage> {
    const conditions = [...this.publishedProductEligibilityConditions()];
    if (query.search) {
      const searchPattern = `%${escapeLikeWildcards(query.search)}%`;
      const searchCondition = or(
        ilike(catalogProduct.name, searchPattern),
        ilike(catalogProduct.description, searchPattern),
        ilike(catalogProduct.fit, searchPattern),
        ilike(catalogProduct.fabricComposition, searchPattern),
        ilike(catalogProduct.careInstructions, searchPattern),
      );
      if (searchCondition) conditions.push(searchCondition);
    }
    if (query.audience) {
      conditions.push(eq(catalogProduct.audience, query.audience));
    }
    if (query.type) {
      conditions.push(eq(catalogProduct.productType, query.type));
    }
    if (query.category) {
      const membership = await this.resolveCategoryMembership(query.category);
      if (!membership) {
        conditions.push(sql`false`);
      } else {
        // One canonical product, several memberships: a combo appears in
        // its primary category, in every component product's category and
        // in any virtual combo collection. The OR keeps it a single row.
        const componentProduct = alias(catalogProduct, "component_product");
        const componentInCategory = this.database.db
          .select({ id: catalogComboComponent.id })
          .from(catalogComboComponent)
          .innerJoin(
            componentProduct,
            eq(componentProduct.id, catalogComboComponent.productId),
          )
          .where(
            and(
              eq(catalogComboComponent.comboProductId, catalogProduct.id),
              inArray(componentProduct.categoryId, membership.categoryIds),
            ),
          );
        conditions.push(
          or(
            inArray(catalogProduct.categoryId, membership.categoryIds),
            and(
              eq(catalogProduct.productType, "combo"),
              exists(componentInCategory),
            ),
            ...(membership.membershipRule === "combo_products"
              ? [
                  membership.comboScopeCategoryIds
                    ? and(
                        eq(catalogProduct.productType, "combo"),
                        or(
                          inArray(
                            catalogProduct.categoryId,
                            membership.comboScopeCategoryIds,
                          ),
                          exists(
                            this.database.db
                              .select({ id: catalogComboComponent.id })
                              .from(catalogComboComponent)
                              .innerJoin(
                                componentProduct,
                                eq(
                                  componentProduct.id,
                                  catalogComboComponent.productId,
                                ),
                              )
                              .where(
                                and(
                                  eq(
                                    catalogComboComponent.comboProductId,
                                    catalogProduct.id,
                                  ),
                                  inArray(
                                    componentProduct.categoryId,
                                    membership.comboScopeCategoryIds,
                                  ),
                                ),
                              ),
                          ),
                        ),
                      )
                    : eq(catalogProduct.productType, "combo"),
                ]
              : []),
          )!,
        );
      }
    }

    if (query.inStockOnly) {
      // Buyable = a single with an in-stock variant, or a combo whose every
      // component still has an in-stock variant (fixed colour respected).
      const inStockVariant = this.database.db
        .select({ id: catalogProductVariant.id })
        .from(catalogProductVariant)
        .leftJoin(
          inventoryStockBalance,
          eq(inventoryStockBalance.variantId, catalogProductVariant.id),
        )
        .where(
          and(
            eq(catalogProductVariant.productId, catalogProduct.id),
            eq(catalogProductVariant.isActive, true),
            isNotNull(catalogProductVariant.priceBdt),
            sql`coalesce(${inventoryStockBalance.quantityOnHand}, 0) > coalesce(${inventoryStockBalance.quantityReserved}, 0)`,
          ),
        );
      const componentVariant = alias(
        catalogProductVariant,
        "component_variant",
      );
      const componentStock = alias(inventoryStockBalance, "component_stock");
      const componentWithoutStock = this.database.db
        .select({ id: catalogComboComponent.id })
        .from(catalogComboComponent)
        .where(
          and(
            eq(catalogComboComponent.comboProductId, catalogProduct.id),
            not(
              exists(
                this.database.db
                  .select({ id: componentVariant.id })
                  .from(componentVariant)
                  .leftJoin(
                    componentStock,
                    eq(componentStock.variantId, componentVariant.id),
                  )
                  .where(
                    and(
                      eq(
                        componentVariant.productId,
                        catalogComboComponent.productId,
                      ),
                      eq(componentVariant.isActive, true),
                      isNotNull(componentVariant.priceBdt),
                      or(
                        isNull(catalogComboComponent.fixedColor),
                        sql`lower(btrim(${catalogComboComponent.fixedColor})) = lower(btrim(${componentVariant.color}))`,
                      ),
                      sql`coalesce(${componentStock.quantityOnHand}, 0) > coalesce(${componentStock.quantityReserved}, 0)`,
                    ),
                  ),
              ),
            ),
          ),
        );
      conditions.push(
        or(
          and(eq(catalogProduct.productType, "single"), exists(inStockVariant)),
          and(
            eq(catalogProduct.productType, "combo"),
            exists(
              this.database.db
                .select({ id: catalogCombo.productId })
                .from(catalogCombo)
                .where(eq(catalogCombo.productId, catalogProduct.id)),
            ),
            not(exists(componentWithoutStock)),
          ),
        )!,
      );
    }

    if (hasVariantFilters(query)) {
      const matchingSingleVariant = this.database.db
        .select({ id: catalogProductVariant.id })
        .from(catalogProductVariant)
        .where(
          and(
            eq(catalogProductVariant.productId, catalogProduct.id),
            ...publishedVariantFilterConditions(query),
          ),
        );
      const matchingComboComponent = this.database.db
        .select({ id: catalogProductVariant.id })
        .from(catalogComboComponent)
        .innerJoin(
          catalogCombo,
          eq(catalogCombo.productId, catalogComboComponent.comboProductId),
        )
        .innerJoin(
          catalogProductVariant,
          eq(catalogProductVariant.productId, catalogComboComponent.productId),
        )
        .where(
          and(
            eq(catalogComboComponent.comboProductId, catalogProduct.id),
            ...publishedVariantFilterConditions({
              ...query,
              minPriceBdt: undefined,
              maxPriceBdt: undefined,
            }),
            or(
              isNull(catalogComboComponent.fixedColor),
              sql`lower(btrim(${catalogComboComponent.fixedColor})) = lower(btrim(${catalogProductVariant.color}))`,
            ),
          ),
        );
      const matchingCombo = this.database.db
        .select({ id: catalogCombo.productId })
        .from(catalogCombo)
        .where(
          and(
            eq(catalogCombo.productId, catalogProduct.id),
            ...(query.minPriceBdt !== undefined
              ? [gte(catalogCombo.priceBdt, query.minPriceBdt)]
              : []),
            ...(query.maxPriceBdt !== undefined
              ? [lte(catalogCombo.priceBdt, query.maxPriceBdt)]
              : []),
            ...(query.color?.length || query.size?.length
              ? [exists(matchingComboComponent)]
              : []),
          ),
        );
      conditions.push(
        or(exists(matchingSingleVariant), exists(matchingCombo))!,
      );
    }

    const matchingLowestVariantPrice = this.database.db
      .select({
        amountBdt: sql<number>`min(${catalogProductVariant.priceBdt})`,
      })
      .from(catalogProductVariant)
      .where(
        and(
          eq(catalogProductVariant.productId, catalogProduct.id),
          ...publishedVariantFilterConditions(query),
        ),
      );
    const comboPrice = this.database.db
      .select({ amountBdt: catalogCombo.priceBdt })
      .from(catalogCombo)
      .where(eq(catalogCombo.productId, catalogProduct.id));
    const lowestVariantPrice = sql<number>`coalesce((${comboPrice}), (${matchingLowestVariantPrice}))`;
    const sort = query.sort ?? "updated-descending";
    const createdAt: ProductSortKey = [
      catalogProduct.createdAt,
      "desc",
      "timestamptz",
    ];
    const sortKeys = (
      {
        "price-ascending": [
          [lowestVariantPrice, "asc", "integer"],
          createdAt,
          [catalogProduct.id, "desc", "uuid"],
        ],
        "price-descending": [
          [lowestVariantPrice, "desc", "integer"],
          createdAt,
          [catalogProduct.id, "desc", "uuid"],
        ],
        "updated-ascending": [
          [catalogProduct.updatedAt, "asc", "timestamptz"],
          [catalogProduct.id, "asc", "uuid"],
        ],
        newest: [createdAt, [catalogProduct.id, "desc", "uuid"]],
        "updated-descending": [
          [catalogProduct.updatedAt, "desc", "timestamptz"],
          [catalogProduct.id, "desc", "uuid"],
        ],
      } satisfies Record<typeof sort, ProductSortKey[]>
    )[sort];
    const countConditions = [...conditions];
    if (query.cursor) {
      conditions.push(
        afterSortKeys(
          sortKeys,
          decodeProductCursor(query.cursor, sort, sortKeys),
        ),
      );
    }
    const [rows, filterOptions, totalRows] = await Promise.all([
      this.database.db
        .select({
          product: catalogProduct,
          sortValues: sql<ProductCursorValue[]>`json_build_array(${sql.join(
            sortKeys.map(([expression]) => expression),
            sql`, `,
          )})`,
        })
        .from(catalogProduct)
        .where(and(...conditions))
        .orderBy(
          ...sortKeys.map(([expression, direction]) =>
            direction === "asc" ? asc(expression) : desc(expression),
          ),
        )
        .limit(query.limit + 1)
        .offset(query.cursor ? 0 : query.offset),
      query.cursor ? null : this.getPublishedProductFilterOptions(query),
      this.database.db
        .select({ totalCount: sql<number>`count(*)::int` })
        .from(catalogProduct)
        .where(and(...countConditions)),
    ]);

    const selectedRows = rows
      .slice(0, query.limit)
      .map(({ product }) => product);
    const productIds = selectedRows.map(({ id }) => id);
    const [categoryReferences, comboMap] = await Promise.all([
      loadCategoryReferences(
        this.database.db,
        selectedRows.map(({ categoryId }) => categoryId),
      ),
      this.database.db.transaction((transaction) =>
        loadCombos(transaction, productIds),
      ),
    ]);
    const [lowestVariantPricing, imagesByProduct, variantSummariesByProduct] =
      await Promise.all([
        loadLowestVariantPricing(this.database.db, productIds, comboMap),
        this.loadReadyProductImages(productIds),
        this.loadPublishedProductVariantSummaries(productIds, query, comboMap),
      ]);
    const page = toProductPage(
      rows.map(({ product }) => product),
      query,
      categoryReferences,
      lowestVariantPricing,
    );
    const componentProductIds = [
      ...new Set(
        [...comboMap.values()].flatMap((combo) =>
          combo.components.map(({ productId }) => productId),
        ),
      ),
    ];
    const componentRows = componentProductIds.length
      ? await this.database.db
          .select({
            id: catalogProduct.id,
            categoryId: catalogProduct.categoryId,
          })
          .from(catalogProduct)
          .where(inArray(catalogProduct.id, componentProductIds))
      : [];
    const componentCategoryReferences = await loadCategoryReferences(
      this.database.db,
      componentRows.map(({ categoryId }) => categoryId),
    );
    const categoryByComponentProduct = new Map(
      componentRows.flatMap(({ id, categoryId }) => {
        const category = categoryId
          ? componentCategoryReferences.get(categoryId)
          : undefined;
        return category ? [[id, category] as const] : [];
      }),
    );
    const comboSummaries = new Map(
      [...comboMap].map(([productId, combo]) => {
        const categories = [
          ...new Map(
            combo.components.flatMap(({ productId: componentId }) => {
              const category = categoryByComponentProduct.get(componentId);
              return category && category.membershipRule !== "combo_products"
                ? [
                    [
                      category.slug,
                      { name: category.name, slug: category.slug },
                    ] as const,
                  ]
                : [];
            }),
          ).values(),
        ];
        return [productId, summarizeCatalogCombo(combo, categories)];
      }),
    );
    return {
      ...page,
      nextCursor: page.hasMore
        ? encodeProductCursor(sort, rows[query.limit - 1]!.sortValues)
        : null,
      products: page.products.map((product) => ({
        ...product,
        images: (imagesByProduct.get(product.id) ?? []).map(
          ({ id, altText, card, detail }) => ({ id, altText, card, detail }),
        ),
        priceVaries:
          variantSummariesByProduct.get(product.id)?.priceVaries ?? false,
        inStock: variantSummariesByProduct.get(product.id)?.inStock ?? false,
        matchedVariantPrice:
          variantSummariesByProduct.get(product.id)?.price ?? null,
        matchedVariantCompareAtPrice:
          variantSummariesByProduct.get(product.id)?.compareAtPrice ?? null,
        matchedVariantSku:
          variantSummariesByProduct.get(product.id)?.matchedSku ?? null,
        comboSummary: comboSummaries.get(product.id) ?? null,
      })),
      filters: filterOptions,
      totalCount: totalRows[0]?.totalCount ?? 0,
    };
  }

  private async loadPublishedProductVariantSummaries(
    productIds: string[],
    query: CatalogPublishedProductListQuery,
    comboMap: ReadonlyMap<string, CatalogCombo>,
  ): Promise<
    Map<
      string,
      {
        price: CatalogPrice | null;
        compareAtPrice: CatalogPrice | null;
        matchedSku: string | null;
        priceVaries: boolean;
        inStock: boolean;
      }
    >
  > {
    if (!productIds.length) return new Map();

    const rows = await this.database.db
      .select({
        productId: catalogProductVariant.productId,
        sku: catalogProductVariant.sku,
        priceBdt: catalogProductVariant.priceBdt,
        compareAtPriceBdt: catalogProductVariant.compareAtPriceBdt,
        inStock: sql<boolean>`coalesce(${inventoryStockBalance.quantityOnHand}, 0) > coalesce(${inventoryStockBalance.quantityReserved}, 0)`,
      })
      .from(catalogProductVariant)
      .leftJoin(
        inventoryStockBalance,
        eq(inventoryStockBalance.variantId, catalogProductVariant.id),
      )
      .where(
        and(
          inArray(catalogProductVariant.productId, productIds),
          ...publishedVariantFilterConditions(query),
        ),
      )
      .orderBy(asc(catalogProductVariant.productId));

    const byProduct = new Map<
      string,
      Array<{
        sku: string;
        priceBdt: number | null;
        compareAtPriceBdt: number | null;
        inStock: boolean;
      }>
    >();
    for (const {
      productId,
      sku,
      priceBdt,
      compareAtPriceBdt,
      inStock,
    } of rows) {
      const variants = byProduct.get(productId) ?? [];
      variants.push({ sku, priceBdt, compareAtPriceBdt, inStock });
      byProduct.set(productId, variants);
    }
    const summaries = new Map(
      [...byProduct].map(([productId, variants]) => {
        const pricing = lowestVariantPricing(variants);
        return [
          productId,
          {
            ...pricing,
            // The variant the matched (lowest) price came from; SKU order
            // breaks ties so the reported id is stable between requests.
            matchedSku:
              variants
                .filter(({ priceBdt }) => priceBdt !== null)
                .sort(
                  (a, b) =>
                    (a.priceBdt ?? 0) - (b.priceBdt ?? 0) ||
                    a.sku.localeCompare(b.sku),
                )[0]?.sku ?? null,
            priceVaries:
              new Set(variants.map(({ priceBdt }) => priceBdt)).size > 1,
            inStock: variants.some(({ inStock }) => inStock),
          },
        ];
      }),
    );
    for (const [productId, combo] of comboMap) {
      summaries.set(productId, {
        price: combo.price,
        compareAtPrice: getComboRegularPrice(combo),
        matchedSku: null,
        priceVaries: false,
        inStock: comboHasAvailableSet(combo),
      });
    }
    return summaries;
  }

  private async loadReadyProductImages(
    productIds: string[],
    options: { firstPerProduct?: boolean } = {},
  ): Promise<Map<string, CatalogProductDetailImage[]>> {
    const imagesByProduct = new Map<string, CatalogProductDetailImage[]>();
    if (!productIds.length) return imagesByProduct;

    const imageSelection = {
      id: catalogProductMedia.id,
      productId: catalogProductMedia.productId,
      variantId: catalogProductMedia.variantId,
      altText: catalogProductMedia.altText,
      derivatives: catalogProductMedia.derivatives,
    };
    const imageQuery = options.firstPerProduct
      ? this.database.db.selectDistinctOn(
          [catalogProductMedia.productId],
          imageSelection,
        )
      : this.database.db.select(imageSelection);
    const rows = await imageQuery
      .from(catalogProductMedia)
      .leftJoin(
        catalogProductVariant,
        eq(catalogProductVariant.id, catalogProductMedia.variantId),
      )
      .where(
        and(
          inArray(catalogProductMedia.productId, productIds),
          eq(catalogProductMedia.status, "ready"),
          or(
            isNull(catalogProductMedia.variantId),
            eq(catalogProductVariant.isActive, true),
          ),
        ),
      )
      .orderBy(
        ...(options.firstPerProduct
          ? [asc(catalogProductMedia.productId)]
          : []),
        asc(catalogProductMedia.sortOrder),
        asc(catalogProductMedia.id),
      );

    for (const row of rows) {
      const parsed = CatalogMediaDerivativesSchema.safeParse(row.derivatives);
      if (!parsed.success) continue;
      const card = parsed.data.find(({ rendition }) => rendition === "card");
      const detail = parsed.data.find(
        ({ rendition }) => rendition === "detail",
      );
      if (!card || !detail) continue;

      const images = imagesByProduct.get(row.productId) ?? [];
      if (images.length >= MAX_CATALOG_PRODUCT_MEDIA) continue;
      images.push({
        id: row.id,
        variantId: row.variantId,
        altText: row.altText,
        card: {
          src: publicDerivativePath(row.id, "card", card.sha256),
          width: card.width,
          height: card.height,
        },
        detail: {
          src: publicDerivativePath(row.id, "detail", detail.sha256),
          width: detail.width,
          height: detail.height,
        },
      });
      imagesByProduct.set(row.productId, images);
    }
    return imagesByProduct;
  }

  // Positive price is a storefront/feed guard: a 0-price product must not
  // reach customers, schema or channels. Staff order editing passes
  // allowZeroPrice so a free item can still be added to a pending order.
  private publishedProductEligibilityConditions(allowZeroPrice = false) {
    const activeVariants = this.database.db
      .select({ id: catalogProductVariant.id })
      .from(catalogProductVariant)
      .where(
        and(
          eq(catalogProductVariant.productId, catalogProduct.id),
          eq(catalogProductVariant.isActive, true),
        ),
      );
    const unpricedVariants = this.database.db
      .select({ id: catalogProductVariant.id })
      .from(catalogProductVariant)
      .where(
        and(
          eq(catalogProductVariant.productId, catalogProduct.id),
          eq(catalogProductVariant.isActive, true),
          allowZeroPrice
            ? isNull(catalogProductVariant.priceBdt)
            : or(
                isNull(catalogProductVariant.priceBdt),
                lte(catalogProductVariant.priceBdt, 0),
              ),
        ),
      );
    const publicImages = this.database.db
      .select({ id: catalogProductMedia.id })
      .from(catalogProductMedia)
      .leftJoin(
        catalogProductVariant,
        and(
          eq(catalogProductVariant.id, catalogProductMedia.variantId),
          eq(catalogProductVariant.productId, catalogProduct.id),
          eq(catalogProductVariant.isActive, true),
        ),
      )
      .where(
        and(
          eq(catalogProductMedia.productId, catalogProduct.id),
          eq(catalogProductMedia.status, "ready"),
          or(
            isNull(catalogProductMedia.variantId),
            isNotNull(catalogProductVariant.id),
          ),
        ),
      );
    const comboOffer = this.database.db
      .select({ id: catalogCombo.productId })
      .from(catalogCombo)
      .where(
        and(
          eq(catalogCombo.productId, catalogProduct.id),
          allowZeroPrice
            ? sql`${catalogCombo.priceBdt} >= 0`
            : sql`${catalogCombo.priceBdt} > 0`,
          sql`(
            select count(*) from catalog.combo_component c
            where c.combo_product_id = ${catalogProduct.id}
          ) >= 1`,
          sql`not exists (
            select 1
            from catalog.combo_component c
            join catalog.product component on component.id = c.product_id
            where c.combo_product_id = ${catalogProduct.id}
              and (
                component.product_type <> 'single'
                or not exists (
                  select 1 from catalog.product_variant v
                  where v.product_id = component.id
                    and v.is_active = true
                    and v.price_bdt ${allowZeroPrice ? sql`is not null` : sql`> 0`}
                )
              )
          )`,
        ),
      );
    const eligibleSingle = and(
      eq(catalogProduct.productType, "single"),
      exists(activeVariants),
      not(exists(unpricedVariants)),
    );
    const eligibleCombo = and(
      eq(catalogProduct.productType, "combo"),
      exists(comboOffer),
    );

    return [
      eq(catalogProduct.isPublished, true),
      sql`${catalogProduct.description} is not null AND length(btrim(${catalogProduct.description})) > 0`,
      or(eligibleSingle, eligibleCombo),
      exists(publicImages),
    ];
  }

  private async resolveCategoryMembership(slug: string): Promise<{
    categoryIds: string[];
    membershipRule: "manual" | "combo_products";
    // A combo_products subcategory under a manual parent is scoped to
    // combos whose primary/component category is in that parent subtree
    // (e.g. Sweatshirt & Jacket Combos under Jacket); the root Combo
    // collection has no parent and contains every combo.
    comboScopeCategoryIds: string[] | null;
  } | null> {
    const categories = await this.database.db
      .select({
        id: catalogCategory.id,
        slug: catalogCategory.slug,
        parentId: catalogCategory.parentId,
        membershipRule: catalogCategory.membershipRule,
      })
      .from(catalogCategory)
      .where(eq(catalogCategory.isActive, true));
    const root = categories.find((category) => category.slug === slug);
    if (!root) return null;
    const ids = new Set([root.id]);
    const categoriesById = new Map(
      categories.map((category) => [category.id, category]),
    );
    for (const category of categories) {
      let parentId = category.parentId;
      const visited = new Set<string>();
      while (parentId && !visited.has(parentId)) {
        if (parentId === root.id) {
          ids.add(category.id);
          break;
        }
        visited.add(parentId);
        parentId = categoriesById.get(parentId)?.parentId ?? null;
      }
    }
    let comboScopeCategoryIds: string[] | null = null;
    if (root.membershipRule === "combo_products" && root.parentId) {
      const scope = new Set([root.parentId]);
      for (const category of categories) {
        let parentId = category.parentId;
        const visited = new Set<string>();
        while (parentId && !visited.has(parentId)) {
          if (parentId === root.parentId) {
            scope.add(category.id);
            break;
          }
          visited.add(parentId);
          parentId = categoriesById.get(parentId)?.parentId ?? null;
        }
      }
      scope.delete(root.id);
      comboScopeCategoryIds = [...scope];
    }
    return {
      categoryIds: [...ids],
      membershipRule: root.membershipRule,
      comboScopeCategoryIds,
    };
  }

  async getPublishedProductFilterOptions(
    query: Pick<
      CatalogPublishedProductListQuery,
      "category" | "audience" | "search" | "type"
    > = {},
  ): Promise<CatalogProductFilterOptions> {
    const categorySlug = query.category;
    const hasScopedFilters = Boolean(
      query.audience || query.search || query.type,
    );
    const cached = await readPublishedFilterOptionsCache();
    if (cached && !hasScopedFilters)
      return filterOptionsForCategory(cached, categorySlug);

    const [
      eligibleProducts,
      componentCategoryRows,
      variantValues,
      comboVariantValues,
      categoryOptions,
    ] = await Promise.all([
      this.database.db
        .select({
          id: catalogProduct.id,
          categoryId: catalogProduct.categoryId,
          audience: catalogProduct.audience,
          productType: catalogProduct.productType,
          name: catalogProduct.name,
          description: catalogProduct.description,
          fit: catalogProduct.fit,
          fabricComposition: catalogProduct.fabricComposition,
          careInstructions: catalogProduct.careInstructions,
        })
        .from(catalogProduct)
        .where(and(...this.publishedProductEligibilityConditions())),
      this.database.db
        .select({
          comboProductId: catalogComboComponent.comboProductId,
          categoryId: catalogProduct.categoryId,
        })
        .from(catalogComboComponent)
        .innerJoin(
          catalogProduct,
          eq(catalogProduct.id, catalogComboComponent.productId),
        ),
      this.database.db
        .select({
          productId: catalogProduct.id,
          color: catalogProductVariant.color,
          size: catalogProductVariant.sizeLabel,
          minPriceBdt: sql<number>`min(${catalogProductVariant.priceBdt})`,
          maxPriceBdt: sql<number>`max(${catalogProductVariant.priceBdt})`,
          inStock: sql<boolean>`bool_or(coalesce(${inventoryStockBalance.quantityOnHand}, 0) > coalesce(${inventoryStockBalance.quantityReserved}, 0))`,
        })
        .from(catalogProductVariant)
        .innerJoin(
          catalogProduct,
          eq(catalogProductVariant.productId, catalogProduct.id),
        )
        .leftJoin(
          inventoryStockBalance,
          eq(inventoryStockBalance.variantId, catalogProductVariant.id),
        )
        .where(
          and(
            ...this.publishedProductEligibilityConditions(),
            eq(catalogProduct.productType, "single"),
            eq(catalogProductVariant.isActive, true),
            isNotNull(catalogProductVariant.priceBdt),
          ),
        )
        .groupBy(
          catalogProduct.id,
          catalogProductVariant.color,
          catalogProductVariant.sizeLabel,
        ),
      this.database.db
        .select({
          productId: catalogProduct.id,
          selectionMode: catalogCombo.selectionMode,
          itemCount: catalogCombo.itemCount,
          priceBdt: catalogCombo.priceBdt,
          componentId: catalogComboComponent.id,
          componentProductId: catalogComboComponent.productId,
          fixedColor: catalogComboComponent.fixedColor,
          variantId: catalogProductVariant.id,
          color: catalogProductVariant.color,
          size: catalogProductVariant.sizeLabel,
          availableQuantity: sql<number>`greatest(coalesce(${inventoryStockBalance.quantityOnHand}, 0) - coalesce(${inventoryStockBalance.quantityReserved}, 0), 0)::int`,
        })
        .from(catalogCombo)
        .innerJoin(
          catalogProduct,
          eq(catalogCombo.productId, catalogProduct.id),
        )
        .innerJoin(
          catalogComboComponent,
          eq(catalogComboComponent.comboProductId, catalogCombo.productId),
        )
        .innerJoin(
          catalogProductVariant,
          eq(catalogProductVariant.productId, catalogComboComponent.productId),
        )
        .leftJoin(
          inventoryStockBalance,
          eq(inventoryStockBalance.variantId, catalogProductVariant.id),
        )
        .where(
          and(
            ...this.publishedProductEligibilityConditions(),
            eq(catalogProductVariant.isActive, true),
            isNotNull(catalogProductVariant.priceBdt),
            or(
              isNull(catalogComboComponent.fixedColor),
              sql`lower(btrim(${catalogComboComponent.fixedColor})) = lower(btrim(${catalogProductVariant.color}))`,
            ),
          ),
        ),
      this.categories.listPublic(),
    ]);
    // Combo facets need the complete-set rule, so component variants are
    // grouped back into combos and judged by the shared helper instead of
    // offering every component size/colour that merely exists.
    type FacetValues = {
      productId: string;
      // Offered values are buyable only; count values mirror what the
      // size/colour filter returns, including a sold-out match, so the
      // count beside a value equals selecting that value alone.
      colors: string[];
      sizes: string[];
      countColors: string[];
      countSizes: string[];
      priceRange: CatalogPriceRange | null;
    };
    const combosByProduct = new Map<
      string,
      {
        selectionMode: (typeof comboVariantValues)[number]["selectionMode"];
        itemCount: number;
        priceBdt: number;
        components: Map<
          string,
          {
            id: string;
            productId: string;
            productName: string;
            fixedColor: string | null;
            variants: {
              variantId: string;
              color: string;
              sizeLabel: string;
              price: { amountBdt: number };
              compareAtPrice: null;
              inStock: boolean;
              availableQuantity: number;
            }[];
          }
        >;
      }
    >();
    for (const row of comboVariantValues) {
      let combo = combosByProduct.get(row.productId);
      if (!combo) {
        combo = {
          selectionMode: row.selectionMode,
          itemCount: row.itemCount,
          priceBdt: row.priceBdt,
          components: new Map(),
        };
        combosByProduct.set(row.productId, combo);
      }
      let component = combo.components.get(row.componentId);
      if (!component) {
        component = {
          id: row.componentId,
          productId: row.componentProductId,
          productName: "",
          fixedColor: row.fixedColor,
          variants: [],
        };
        combo.components.set(row.componentId, component);
      }
      component.variants.push({
        variantId: row.variantId,
        color: row.color,
        sizeLabel: row.size,
        price: { amountBdt: row.priceBdt },
        compareAtPrice: null,
        inStock: row.availableQuantity > 0,
        availableQuantity: row.availableQuantity,
      });
    }
    const allVariantValues: FacetValues[] = [
      ...variantValues.map((row) => ({
        productId: row.productId,
        colors: row.inStock ? [row.color] : [],
        sizes: row.inStock ? [row.size] : [],
        countColors: [row.color],
        countSizes: [row.size],
        priceRange: row.inStock
          ? {
              minPriceBdt: row.minPriceBdt,
              maxPriceBdt: row.maxPriceBdt,
            }
          : null,
      })),
      ...[...combosByProduct].map(([productId, combo]) => {
        const facets = getAvailableComboFacetValues({
          selectionMode: combo.selectionMode,
          itemCount: combo.itemCount,
          components: [...combo.components.values()],
        });
        const countVariants = [...combo.components.values()].flatMap(
          (component) =>
            component.variants.filter(
              (variant) =>
                !component.fixedColor ||
                variant.color.trim().toLowerCase() ===
                  component.fixedColor.trim().toLowerCase(),
            ),
        );
        return {
          productId,
          colors: facets.colors,
          sizes: facets.sizes,
          countColors: countVariants.map(({ color }) => color),
          countSizes: countVariants.map(({ sizeLabel }) => sizeLabel),
          priceRange: facets.hasAvailableSet
            ? {
                minPriceBdt: combo.priceBdt,
                maxPriceBdt: combo.priceBdt,
              }
            : null,
        };
      }),
    ];

    const categoriesById = new Map(
      categoryOptions.categories.map((category) => [category.id, category]),
    );
    const virtualCategories = categoryOptions.categories.filter(
      ({ membershipRule }) => membershipRule === "combo_products",
    );
    const componentCategoryIdsByCombo = new Map<string, string[]>();
    for (const { comboProductId, categoryId } of componentCategoryRows) {
      if (!categoryId) continue;
      const rows = componentCategoryIdsByCombo.get(comboProductId) ?? [];
      rows.push(categoryId);
      componentCategoryIdsByCombo.set(comboProductId, rows);
    }
    // Distinct membership per product: primary category, every component
    // category (combos) and virtual combo collections, each expanded to
    // its ancestors once, so counts never double-count one product.
    const membershipCategoryIds = (product: {
      id: string;
      categoryId: string | null;
      productType: "single" | "combo";
    }): Set<string> => {
      const baseSeeds = [
        ...(product.categoryId ? [product.categoryId] : []),
        ...(product.productType === "combo"
          ? (componentCategoryIdsByCombo.get(product.id) ?? [])
          : []),
      ];
      // Scoped combo subcategories (parent set) only collect combos
      // whose primary/component category sits in the parent subtree;
      // the unparented Combo collection collects every combo.
      const baseExpanded = new Set<string>();
      for (const seed of baseSeeds) {
        let currentId: string | null = seed;
        const visited = new Set<string>();
        while (currentId && !visited.has(currentId)) {
          visited.add(currentId);
          baseExpanded.add(currentId);
          currentId = categoriesById.get(currentId)?.parentId ?? null;
        }
      }
      const seeds = [
        ...baseSeeds,
        ...(product.productType === "combo"
          ? virtualCategories
              .filter(
                ({ parentId }) =>
                  parentId === null || baseExpanded.has(parentId),
              )
              .map(({ id }) => id)
          : []),
      ];
      const expanded = new Set<string>();
      for (const seed of seeds) {
        let currentId: string | null = seed;
        const visited = new Set<string>();
        while (currentId && !visited.has(currentId)) {
          visited.add(currentId);
          const category = categoriesById.get(currentId);
          if (!category) break;
          expanded.add(currentId);
          currentId = category.parentId;
        }
      }
      return expanded;
    };
    const membershipByProduct = new Map(
      eligibleProducts.map((product) => [
        product.id,
        membershipCategoryIds(product),
      ]),
    );

    const categoryFacetValues = new Map<
      string,
      {
        audiences: Map<CatalogAudience, number>;
        productTypes: Map<"single" | "combo", number>;
        colors: Set<string>;
        sizes: Set<string>;
        colorProducts: Map<string, { display: string; products: Set<string> }>;
        sizeProducts: Map<string, { display: string; products: Set<string> }>;
        priceRange: CatalogPriceRange | null;
      }
    >();
    const categoryFacets = (slug: string) => {
      let values = categoryFacetValues.get(slug);
      if (!values) {
        values = {
          audiences: new Map(),
          productTypes: new Map(),
          colors: new Set(),
          sizes: new Set(),
          colorProducts: new Map(),
          sizeProducts: new Map(),
          priceRange: null,
        };
        categoryFacetValues.set(slug, values);
      }
      return values;
    };
    let priceRange: CatalogPriceRange | null = null;
    for (const row of allVariantValues) {
      if (row.priceRange) {
        priceRange = mergePriceRanges(priceRange, row.priceRange);
      }
      for (const categoryId of membershipByProduct.get(row.productId) ?? []) {
        const category = categoriesById.get(categoryId);
        if (!category) continue;
        const values = categoryFacets(category.slug);
        if (row.priceRange) {
          values.priceRange = mergePriceRanges(
            values.priceRange,
            row.priceRange,
          );
        }
        for (const color of row.colors) values.colors.add(color);
        for (const color of row.countColors) {
          addProductToFacet(values.colorProducts, color, row.productId);
        }
        for (const size of row.sizes) values.sizes.add(size);
        for (const size of row.countSizes) {
          addProductToFacet(values.sizeProducts, size, row.productId);
        }
      }
    }

    const inStockProductIds = new Set<string>([
      ...variantValues.flatMap((row) => (row.inStock ? [row.productId] : [])),
      ...[...combosByProduct].flatMap(([productId, combo]) =>
        getAvailableComboFacetValues({
          selectionMode: combo.selectionMode,
          itemCount: combo.itemCount,
          components: [...combo.components.values()],
        }).hasAvailableSet
          ? [productId]
          : [],
      ),
    ]);
    const publishedProductCounts = new Map<string, number>();
    const inStockProductCounts = new Map<string, number>();
    const audienceCounts = new Map<CatalogAudience, number>();
    const productTypeCounts = new Map<"single" | "combo", number>();
    for (const product of eligibleProducts) {
      if (product.audience) addCount(audienceCounts, product.audience, 1);
      addCount(productTypeCounts, product.productType, 1);
      for (const categoryId of membershipByProduct.get(product.id) ?? []) {
        addCount(publishedProductCounts, categoryId, 1);
        if (inStockProductIds.has(product.id)) {
          addCount(inStockProductCounts, categoryId, 1);
        }
        const category = categoriesById.get(categoryId);
        if (!category) continue;
        const facets = categoryFacets(category.slug);
        if (product.audience) {
          addCount(facets.audiences, product.audience, 1);
        }
        addCount(facets.productTypes, product.productType, 1);
      }
    }

    const options: CatalogProductFilterOptions = {
      categories: categoryOptions.categories
        .filter(({ id }) => publishedProductCounts.has(id))
        .map((category) => ({
          ...category,
          publishedProductCount: publishedProductCounts.get(category.id) ?? 0,
          inStockProductCount: inStockProductCounts.get(category.id) ?? 0,
        })),
      audiences: audienceFacets(audienceCounts),
      productTypes: productTypeFacets(productTypeCounts),
      colors: uniqueFilterValues(
        allVariantValues.flatMap(({ colors }) => colors),
      ),
      sizes: sortSizeValues(
        uniqueFilterValues(allVariantValues.flatMap(({ sizes }) => sizes)),
      ),
      colorFacets: countedFacets(allVariantValues, "colors"),
      sizeFacets: sortSizeFacets(countedFacets(allVariantValues, "sizes")),
      availability: {
        publishedProductCount: eligibleProducts.length,
        inStockProductCount: inStockProductIds.size,
      },
      priceRange,
    };
    const cache: PublishedFilterOptionsCache = {
      options,
      categories: Object.fromEntries(
        [...categoryFacetValues].map(([slug, values]) => [
          slug,
          {
            audiences: audienceFacets(values.audiences),
            productTypes: productTypeFacets(values.productTypes),
            colors: uniqueFilterValues([...values.colors]),
            sizes: sortSizeValues(uniqueFilterValues([...values.sizes])),
            colorFacets: facetsFromProductMap(
              values.colorProducts,
              values.colors,
            ),
            sizeFacets: sortSizeFacets(
              facetsFromProductMap(values.sizeProducts, values.sizes),
            ),
            availability: {
              publishedProductCount:
                publishedProductCounts.get(
                  categoryOptions.categories.find(
                    ({ slug: categorySlugValue }) => categorySlugValue === slug,
                  )?.id ?? "",
                ) ?? 0,
              inStockProductCount:
                inStockProductCounts.get(
                  categoryOptions.categories.find(
                    ({ slug: categorySlugValue }) => categorySlugValue === slug,
                  )?.id ?? "",
                ) ?? 0,
            },
            priceRange: values.priceRange,
          },
        ]),
      ),
    };
    await writePublishedFilterOptionsCache(cache);
    if (!hasScopedFilters) return filterOptionsForCategory(cache, categorySlug);
    // Scoped facets: sizes/colors/price must come only from products the
    // customer is actually browsing (audience/search/type/category), so
    // kids/search views never offer adult sizes. Computed from the same
    // eligible rows; no extra query and no hardcoded size lists.
    const categoryId = categorySlug
      ? categoryOptions.categories.find(({ slug }) => slug === categorySlug)?.id
      : undefined;
    const term = query.search?.trim().toLowerCase();
    const scopedProducts = eligibleProducts.filter((product) => {
      if (query.audience && product.audience !== query.audience) return false;
      if (query.type && product.productType !== query.type) return false;
      if (
        categorySlug &&
        (!categoryId || !membershipByProduct.get(product.id)?.has(categoryId))
      )
        return false;
      if (term) {
        const haystack = [
          product.name,
          product.description,
          product.fit,
          product.fabricComposition,
          product.careInstructions,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
    const scopedIds = new Set(scopedProducts.map(({ id }) => id));
    const scopedVariants = allVariantValues.filter(({ productId }) =>
      scopedIds.has(productId),
    );
    const scopedAudienceCounts = new Map<CatalogAudience, number>();
    const scopedTypeCounts = new Map<"single" | "combo", number>();
    for (const product of scopedProducts) {
      if (product.audience) addCount(scopedAudienceCounts, product.audience, 1);
      addCount(scopedTypeCounts, product.productType, 1);
    }
    let scopedPriceRange: CatalogPriceRange | null = null;
    for (const row of scopedVariants) {
      if (row.priceRange) {
        scopedPriceRange = mergePriceRanges(scopedPriceRange, row.priceRange);
      }
    }
    return {
      ...options,
      audiences: audienceFacets(scopedAudienceCounts),
      productTypes: productTypeFacets(scopedTypeCounts),
      colors: uniqueFilterValues(
        scopedVariants.flatMap(({ colors }) => colors),
      ),
      sizes: sortSizeValues(
        uniqueFilterValues(scopedVariants.flatMap(({ sizes }) => sizes)),
      ),
      colorFacets: countedFacets(scopedVariants, "colors"),
      sizeFacets: sortSizeFacets(countedFacets(scopedVariants, "sizes")),
      availability: {
        publishedProductCount: scopedProducts.length,
        inStockProductCount: scopedProducts.filter(({ id }) =>
          inStockProductIds.has(id),
        ).length,
      },
      priceRange: scopedPriceRange,
    };
  }

  async findPublished(slug: string): Promise<CatalogProductDetail> {
    const product = await this.database.db.transaction(async (transaction) => {
      const [product] = await transaction
        .select()
        .from(catalogProduct)
        .where(
          and(
            eq(catalogProduct.slug, slug),
            ...this.publishedProductEligibilityConditions(),
          ),
        )
        .limit(1);
      if (product) return loadPublishedProductDetail(transaction, product);
      // Renamed product: resolve the old slug so the storefront can
      // 308-redirect to the current canonical slug.
      const [redirect] = await transaction
        .select({ productId: catalogSlugRedirect.productId })
        .from(catalogSlugRedirect)
        .where(
          and(
            eq(catalogSlugRedirect.kind, "product"),
            eq(catalogSlugRedirect.oldSlug, slug),
          ),
        )
        .limit(1);
      if (!redirect?.productId) {
        throw new NotFoundException("Product not found");
      }
      const [renamed] = await transaction
        .select()
        .from(catalogProduct)
        .where(
          and(
            eq(catalogProduct.id, redirect.productId),
            ...this.publishedProductEligibilityConditions(),
          ),
        )
        .limit(1);
      if (!renamed) throw new NotFoundException("Product not found");
      return loadPublishedProductDetail(transaction, renamed);
    });
    const imagesByProduct = await this.loadReadyProductImages([product.id]);
    return {
      ...product,
      images: imagesByProduct.get(product.id) ?? [],
    };
  }

  /** Every published product as the storefront shows it, for channel feeds. */
  async listPublishedDetails(): Promise<CatalogProductDetail[]> {
    const products = await this.database.db.transaction(async (transaction) => {
      const rows = await transaction
        .select()
        .from(catalogProduct)
        .where(and(...this.publishedProductEligibilityConditions()))
        .orderBy(catalogProduct.id);
      const details = [];
      for (const row of rows) {
        details.push(await loadPublishedProductDetail(transaction, row));
      }
      return details;
    });
    const imagesByProduct = await this.loadReadyProductImages(
      products.map(({ id }) => id),
    );
    return products.map((product) => ({
      ...product,
      images: imagesByProduct.get(product.id) ?? [],
    }));
  }

  async listForManagement(
    actor: AccessPrincipal,
    query: CatalogProductListQuery,
  ): Promise<CatalogProductPage> {
    await this.authorization.authorize(CatalogPolicy, "manage", actor);
    const predicates = [];
    if (query.search) {
      const searchPattern = `%${escapeLikeWildcards(query.search)}%`;
      predicates.push(
        or(
          ilike(catalogProduct.name, searchPattern),
          ilike(catalogProduct.slug, searchPattern),
          exists(
            this.database.db
              .select({ id: catalogProductVariant.id })
              .from(catalogProductVariant)
              .where(
                and(
                  eq(catalogProductVariant.productId, catalogProduct.id),
                  ilike(catalogProductVariant.sku, searchPattern),
                ),
              ),
          ),
        ),
      );
    }
    if (query.categoryId) {
      predicates.push(
        query.categoryId === "uncategorized"
          ? isNull(catalogProduct.categoryId)
          : eq(catalogProduct.categoryId, query.categoryId),
      );
    }
    if (query.status) {
      predicates.push(
        eq(catalogProduct.isPublished, query.status === "published"),
      );
    }
    const rows = await this.database.db
      .select()
      .from(catalogProduct)
      .where(predicates.length ? and(...predicates) : undefined)
      .orderBy(
        query.sort === "updated-asc"
          ? asc(catalogProduct.updatedAt)
          : desc(catalogProduct.updatedAt),
        query.sort === "updated-asc"
          ? asc(catalogProduct.id)
          : desc(catalogProduct.id),
      )
      .limit(query.limit + 1)
      .offset(query.offset);
    const selectedRows = rows.slice(0, query.limit);
    const productIds = selectedRows.map(({ id }) => id);
    const [categoryReferences, lowestVariantPricing, imagesByProduct] =
      await Promise.all([
        loadCategoryReferences(
          this.database.db,
          selectedRows.map(({ categoryId }) => categoryId),
        ),
        loadLowestVariantPricing(this.database.db, productIds),
        this.loadReadyProductImages(productIds, { firstPerProduct: true }),
      ]);
    const page = toProductPage(
      rows,
      query,
      categoryReferences,
      lowestVariantPricing,
    );
    return {
      ...page,
      products: page.products.map((product) => {
        const thumbnail = imagesByProduct.get(product.id)?.[0];
        return {
          ...product,
          thumbnail: thumbnail ? { mediaId: thumbnail.id } : null,
        };
      }),
    };
  }

  async findForManagement(
    actor: AccessPrincipal,
    productId: string,
  ): Promise<CatalogManagedProductDetail> {
    await this.authorization.authorize(CatalogPolicy, "manage", actor);
    return this.database.db.transaction(async (transaction) => {
      const [product] = await transaction
        .select()
        .from(catalogProduct)
        .where(eq(catalogProduct.id, productId))
        .limit(1);
      if (!product) throw new NotFoundException("Product not found");
      return {
        ...(await loadProductDetail(transaction, product)),
        editRevision: product.editRevision,
      };
    });
  }

  async suggestSlug(actor: AccessPrincipal, name: string) {
    await this.authorization.authorize(CatalogPolicy, "manage", actor);
    const slug = await findAvailableCatalogSlug(name, {
      maxLength: CATALOG_PRODUCT_SLUG_MAX_LENGTH,
      fallback: "product",
      isTaken: async (candidate) => {
        const [existing] = await this.database.db
          .select({ id: catalogProduct.id })
          .from(catalogProduct)
          .where(eq(catalogProduct.slug, candidate))
          .limit(1);
        return Boolean(existing);
      },
    });
    return { slug };
  }

  async create(actor: AccessPrincipal, input: CatalogProductCreateInput) {
    const requestFingerprint = input.commandId
      ? fingerprintCatalogProductCreate(input)
      : null;
    const created = await this.database.db.transaction(async (transaction) => {
      await this.authorization.authorize(
        CatalogPolicy,
        "manage",
        actor,
        transaction,
      );
      if (input.commandId && requestFingerprint) {
        await transaction.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${input.commandId}, 0))`,
        );
        const [previouslyCreated] = await transaction
          .select()
          .from(catalogProduct)
          .where(eq(catalogProduct.createCommandId, input.commandId))
          .limit(1);
        if (previouslyCreated) {
          if (
            previouslyCreated.createRequestFingerprint !== requestFingerprint
          ) {
            throw new ConflictException(
              "This product creation command was already used with different details.",
            );
          }
          const category = previouslyCreated.categoryId
            ? await loadCategoryReference(
                transaction,
                previouslyCreated.categoryId,
              )
            : null;
          const lowestVariantPricing = await loadProductVariantPricing(
            transaction,
            previouslyCreated.id,
          );
          return toCatalogProduct(
            previouslyCreated,
            category,
            lowestVariantPricing,
          );
        }
      }
      try {
        const variants = input.variants ?? [];
        const values = toProductPersistenceValues(input);
        if (values.categoryId) {
          await requireActiveLeafCategory(transaction, values.categoryId);
        }
        if (input.productType === "combo" && variants.length > 0) {
          throw new BadRequestException(
            "Combo products use existing component products instead of their own variants.",
          );
        }
        if (input.isPublished && input.productType === "combo") {
          throw new BadRequestException(
            "Save the combo as a draft, configure its components, then publish it.",
          );
        }
        if (input.isPublished) {
          await validatePublishability(transaction, values, variants);
        } else if (values.sizeGuideId) {
          await requireSizeGuide(transaction, values.sizeGuideId, false);
        }

        const productValues = {
          ...values,
          isPublished: input.isPublished ?? false,
          ...(input.commandId && requestFingerprint
            ? {
                createCommandId: input.commandId,
                createRequestFingerprint: requestFingerprint,
              }
            : {}),
        };
        const [product] = input.slug
          ? await transaction
              .insert(catalogProduct)
              .values({ ...productValues, slug: input.slug })
              .returning()
          : [
              await insertProductWithGeneratedSlug(
                transaction,
                productValues,
                input.name,
              ),
            ];
        if (!product) throw new Error("Product insert returned no row.");
        const insertedVariants = variants.length
          ? await insertVariants(transaction, product.id, variants)
          : [];
        await this.audit.append(transaction, {
          actorType: "user",
          actorId: actor.id,
          eventType: "catalog.product_created",
          subjectType: "catalog_product",
          subjectId: product.id,
          reason: input.reason,
          metadata: {
            slug: product.slug,
            isPublished: product.isPublished,
            variantCount: variants.length,
            variantPrices: insertedVariants.flatMap((variant) =>
              variant.priceBdt === null && variant.compareAtPriceBdt === null
                ? []
                : [
                    {
                      variantId: variant.id,
                      amountBdt:
                        variant.priceBdt === null
                          ? null
                          : safeAmountBdt(variant.priceBdt),
                      compareAtAmountBdt:
                        variant.compareAtPriceBdt === null
                          ? null
                          : safeAmountBdt(variant.compareAtPriceBdt),
                    },
                  ],
            ),
          },
        });
        const category = product.categoryId
          ? await loadCategoryReference(transaction, product.categoryId)
          : null;
        const lowestVariantPricing = await loadProductVariantPricing(
          transaction,
          product.id,
        );
        return toCatalogProduct(product, category, lowestVariantPricing);
      } catch (error) {
        if (isUniqueViolation(error)) throw uniqueConflict(error);
        throw error;
      }
    });
    await invalidatePublishedFilterOptionsCache();
    return created;
  }

  async update(
    actor: AccessPrincipal,
    productId: string,
    input: CatalogProductUpdateInput,
    expectedRevision: number,
  ) {
    const updated = await this.database.db.transaction(async (transaction) => {
      await this.authorization.authorize(
        CatalogPolicy,
        "manage",
        actor,
        transaction,
      );
      const [current] = await transaction
        .select()
        .from(catalogProduct)
        .where(eq(catalogProduct.id, productId))
        .for("update")
        .limit(1);
      if (!current) throw new NotFoundException("Product not found");
      if (current.editRevision !== expectedRevision) {
        throw new PreconditionFailedException(
          "This product changed after you opened it. Reload the latest version before saving.",
        );
      }

      const currentVariants = await transaction
        .select()
        .from(catalogProductVariant)
        .where(
          and(
            eq(catalogProductVariant.productId, productId),
            eq(catalogProductVariant.isActive, true),
          ),
        );
      const descriptionChange = toDescriptionValues(input);
      const nextValues = {
        id: current.id,
        slug: input.slug ?? current.slug,
        name: input.name ?? current.name,
        description:
          descriptionChange.description !== undefined
            ? descriptionChange.description
            : current.description,
        audience:
          input.audience !== undefined ? input.audience : current.audience,
        categoryId:
          input.categoryId !== undefined
            ? input.categoryId
            : current.categoryId,
        fit: input.fit !== undefined ? input.fit : current.fit,
        fabricComposition:
          input.fabricComposition !== undefined
            ? input.fabricComposition
            : current.fabricComposition,
        fabricGsm:
          input.fabricGsm !== undefined ? input.fabricGsm : current.fabricGsm,
        careInstructions:
          input.careInstructions !== undefined
            ? input.careInstructions
            : current.careInstructions,
        sizeGuideId:
          input.sizeGuideId !== undefined
            ? input.sizeGuideId
            : current.sizeGuideId,
      };
      const nextIsPublished = input.isPublished ?? current.isPublished;
      const currentVariantsByCombination = new Map(
        currentVariants.map((variant) => [
          combinationKey(variant.color, variant.sizeLabel),
          variant,
        ]),
      );
      const currentVariantsBySku = new Map(
        currentVariants.map((variant) => [normalize(variant.sku), variant]),
      );
      const variants = input.variants
        ? input.variants.map((variant) => {
            const currentVariant =
              currentVariantsByCombination.get(
                combinationKey(variant.color, variant.sizeLabel),
              ) ?? currentVariantsBySku.get(normalize(variant.sku));
            const compareAtPrice =
              variant.compareAtPrice === undefined
                ? currentVariant?.compareAtPriceBdt == null
                  ? null
                  : toCatalogPrice(currentVariant.compareAtPriceBdt)
                : variant.compareAtPrice;
            return { ...variant, compareAtPrice };
          })
        : currentVariants.map((variant) => ({
            sku: variant.sku,
            color: variant.color,
            sizeLabel: variant.sizeLabel,
            price:
              variant.priceBdt === null
                ? null
                : toCatalogPrice(variant.priceBdt),
            compareAtPrice:
              variant.compareAtPriceBdt === null
                ? null
                : toCatalogPrice(variant.compareAtPriceBdt),
          }));
      const pricingValidation = CatalogProductUpdateSchema.safeParse({
        variants,
      });
      if (!pricingValidation.success) {
        throw new BadRequestException(
          pricingValidation.error.issues[0]?.message ??
            "The product variant prices are invalid.",
        );
      }

      try {
        // The leaf rule governs assigning a category and publishing.
        // It must not trap an existing product whose category later
        // became a group: unpublishing (or editing a draft) without a
        // category change stays possible, while a category change or
        // a publish still has to land on a leaf category.
        const categoryChanged =
          input.categoryId !== undefined &&
          input.categoryId !== current.categoryId;
        if (nextValues.categoryId && (categoryChanged || nextIsPublished)) {
          await requireActiveLeafCategory(transaction, nextValues.categoryId);
        }
        if (current.productType === "combo" && input.variants?.length) {
          throw new BadRequestException(
            "Combo products cannot have their own inventory variants.",
          );
        }
        if (nextIsPublished && current.productType === "combo") {
          await validateComboPublishability(transaction, nextValues);
        } else if (nextIsPublished) {
          await validatePublishability(transaction, nextValues, variants);
        } else if (nextValues.sizeGuideId) {
          await requireSizeGuide(transaction, nextValues.sizeGuideId, false);
        }

        const changes = {
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...descriptionChange,
          ...(input.audience !== undefined ? { audience: input.audience } : {}),
          ...(input.categoryId !== undefined
            ? { categoryId: input.categoryId }
            : {}),
          ...(input.fit !== undefined ? { fit: input.fit } : {}),
          ...(input.fabricComposition !== undefined
            ? { fabricComposition: input.fabricComposition }
            : {}),
          ...(input.fabricGsm !== undefined
            ? { fabricGsm: input.fabricGsm }
            : {}),
          ...(input.careInstructions !== undefined
            ? { careInstructions: input.careInstructions }
            : {}),
          ...(input.sizeGuideId !== undefined
            ? { sizeGuideId: input.sizeGuideId }
            : {}),
          ...(input.isPublished !== undefined
            ? { isPublished: input.isPublished }
            : {}),
          editRevision: current.editRevision + 1,
          updatedAt: new Date(),
        };
        const [product] = await transaction
          .update(catalogProduct)
          .set(changes)
          .where(eq(catalogProduct.id, productId))
          .returning();
        if (!product) throw new NotFoundException("Product not found");
        await recordSlugRedirect(
          transaction,
          "product",
          product.id,
          current.slug,
          product.slug,
        );
        const variantPricingChanges =
          input.variants !== undefined
            ? await reconcileVariants(transaction, productId, input.variants)
            : [];
        await this.audit.append(transaction, {
          actorType: "user",
          actorId: actor.id,
          eventType: "catalog.product_updated",
          subjectType: "catalog_product",
          subjectId: product.id,
          reason: input.reason,
          metadata: {
            changedFields: [
              ...Object.keys(changes).filter((key) => key !== "updatedAt"),
              ...(input.variants !== undefined ? ["variants"] : []),
            ],
            ...(variantPricingChanges.length
              ? { variantPriceChanges: variantPricingChanges }
              : {}),
          },
        });
        return {
          ...(await loadProductDetail(transaction, product)),
          editRevision: product.editRevision,
        };
      } catch (error) {
        if (isUniqueViolation(error)) throw uniqueConflict(error);
        throw error;
      }
    });
    await invalidatePublishedFilterOptionsCache();
    return updated;
  }
}

function filterOptionsForCategory(
  cache: PublishedFilterOptionsCache,
  categorySlug?: string,
): CatalogProductFilterOptions {
  if (!categorySlug) return cache.options;
  const facets = cache.categories[categorySlug];
  return {
    ...cache.options,
    audiences: facets?.audiences ?? [],
    productTypes: facets?.productTypes ?? [],
    colors: facets?.colors ?? [],
    sizes: facets?.sizes ?? [],
    colorFacets: facets?.colorFacets ?? [],
    sizeFacets: facets?.sizeFacets ?? [],
    availability: facets?.availability ?? {
      publishedProductCount: 0,
      inStockProductCount: 0,
    },
    priceRange: facets?.priceRange ?? null,
  };
}

function addCount<Key>(counts: Map<Key, number>, key: Key, amount: number) {
  counts.set(key, (counts.get(key) ?? 0) + amount);
}

function audienceFacets(
  counts: Map<CatalogAudience, number>,
): CatalogAudienceFacet[] {
  return CatalogAudienceSchema.options.flatMap((audience) => {
    const publishedProductCount = counts.get(audience) ?? 0;
    return publishedProductCount > 0
      ? [{ audience, publishedProductCount }]
      : [];
  });
}

function productTypeFacets(
  counts: Map<"single" | "combo", number>,
): CatalogProductTypeFacet[] {
  return (["single", "combo"] as const).flatMap((productType) => {
    const publishedProductCount = counts.get(productType) ?? 0;
    return publishedProductCount > 0
      ? [{ productType, publishedProductCount }]
      : [];
  });
}

function addProductToFacet(
  facets: Map<string, { display: string; products: Set<string> }>,
  value: string,
  productId: string,
) {
  const key = normalize(value);
  if (!key) return;
  const entry = facets.get(key) ?? {
    display: value.trim(),
    products: new Set<string>(),
  };
  entry.products.add(productId);
  facets.set(key, entry);
}

function facetsFromProductMap(
  facets: Map<string, { display: string; products: Set<string> }>,
  offeredValues?: Iterable<string>,
) {
  return uniqueFilterValues(
    offeredValues
      ? [...offeredValues]
      : [...facets.values()].map(({ display }) => display),
  ).flatMap((value) => {
    const productCount = facets.get(normalize(value))?.products.size ?? 0;
    return productCount > 0 ? [{ value, productCount }] : [];
  });
}

function countedFacets(
  rows: {
    productId: string;
    colors: string[];
    sizes: string[];
    countColors: string[];
    countSizes: string[];
  }[],
  key: "colors" | "sizes",
) {
  const facets = new Map<string, { display: string; products: Set<string> }>();
  const countKey = key === "colors" ? "countColors" : "countSizes";
  for (const row of rows) {
    for (const value of row[countKey]) {
      addProductToFacet(facets, value, row.productId);
    }
  }
  return facetsFromProductMap(
    facets,
    rows.flatMap((row) => row[key]),
  );
}

function sortSizeFacets<T extends { value: string }>(facets: T[]): T[] {
  const order = new Map(
    sortSizeValues(facets.map(({ value }) => value)).map((value, index) => [
      normalize(value),
      index,
    ]),
  );
  return [...facets].sort(
    (left, right) =>
      (order.get(normalize(left.value)) ?? 0) -
      (order.get(normalize(right.value)) ?? 0),
  );
}

function hasVariantFilters(query: CatalogPublishedProductListQuery): boolean {
  return Boolean(
    query.color?.length ||
    query.size?.length ||
    query.minPriceBdt !== undefined ||
    query.maxPriceBdt !== undefined,
  );
}

function publishedVariantFilterConditions(
  query: CatalogPublishedProductListQuery,
): SQL[] {
  const conditions: SQL[] = [
    eq(catalogProductVariant.isActive, true),
    isNotNull(catalogProductVariant.priceBdt),
  ];
  if (query.color?.length) {
    conditions.push(
      inArray(
        sql<string>`lower(btrim(${catalogProductVariant.color}))`,
        query.color.map(normalize),
      ),
    );
  }
  if (query.size?.length) {
    conditions.push(
      inArray(
        sql<string>`lower(btrim(${catalogProductVariant.sizeLabel}))`,
        query.size.map(normalize),
      ),
    );
  }
  if (query.minPriceBdt !== undefined) {
    conditions.push(gte(catalogProductVariant.priceBdt, query.minPriceBdt));
  }
  if (query.maxPriceBdt !== undefined) {
    conditions.push(lte(catalogProductVariant.priceBdt, query.maxPriceBdt));
  }
  return conditions;
}

function mergePriceRanges(
  current: CatalogPriceRange | null,
  next: CatalogPriceRange,
): CatalogPriceRange {
  return current
    ? {
        minPriceBdt: Math.min(current.minPriceBdt, next.minPriceBdt),
        maxPriceBdt: Math.max(current.maxPriceBdt, next.maxPriceBdt),
      }
    : next;
}

async function validatePublishability(
  transaction: AuditTransaction,
  product: {
    id?: string;
    description: string | null;
    audience: "men" | "women" | "unisex" | "kids" | null;
    categoryId: string | null;
    fit: string | null;
    sizeGuideId: string | null;
  },
  variants: CatalogProductVariantInput[],
) {
  if (!product.audience) {
    throw new BadRequestException(
      "Choose a product audience before publishing.",
    );
  }
  if (!product.categoryId) {
    throw new BadRequestException(
      "Choose a product category before publishing.",
    );
  }
  if (!variants.length) {
    throw new BadRequestException(
      "Add at least one sellable color and size variant before publishing.",
    );
  }
  if (variants.some(({ price }) => price === null)) {
    throw new BadRequestException(
      "Set a BDT price for every active variant before publishing.",
    );
  }
  // Size guide is optional: only validate it when one is assigned.
  if (product.sizeGuideId) {
    const guide = await requireSizeGuide(
      transaction,
      product.sizeGuideId,
      true,
    );
    const categoryMatches =
      product.categoryId === guide.categoryId ||
      isCategoryOrDescendant(
        product.categoryId,
        guide.categoryId,
        await loadCategoryParentMap(transaction),
      );
    if (
      !categoryMatches ||
      normalizeOptional(product.fit) !== normalizeOptional(guide.fit)
    ) {
      throw new BadRequestException(
        "Select a size guide that matches the product category and fit.",
      );
    }
    const rows = await transaction
      .select({ sizeLabel: catalogSizeGuideRow.sizeLabel })
      .from(catalogSizeGuideRow)
      .where(eq(catalogSizeGuideRow.guideId, guide.id));
    const guideSizes = new Set(
      rows.map(({ sizeLabel }) => normalize(sizeLabel)),
    );
    if (
      variants.some(({ sizeLabel }) => !guideSizes.has(normalize(sizeLabel)))
    ) {
      throw new BadRequestException(
        "Every active variant size must appear in the assigned size guide.",
      );
    }
  }

  if (!product.description?.trim()) {
    throw new BadRequestException(
      "Add a product-specific description before publishing.",
    );
  }
  if (!product.id) {
    throw new BadRequestException(
      "Save the product as a draft, add at least one ready image, then publish it.",
    );
  }
  const retainedVariantKeys = new Set(
    variants.map(({ color, sizeLabel }) => combinationKey(color, sizeLabel)),
  );
  const retainedVariantSkus = new Set(
    variants.map(({ sku }) => normalize(sku)),
  );
  const existingVariants = await transaction
    .select({
      id: catalogProductVariant.id,
      sku: catalogProductVariant.sku,
      color: catalogProductVariant.color,
      sizeLabel: catalogProductVariant.sizeLabel,
    })
    .from(catalogProductVariant)
    .where(
      and(
        eq(catalogProductVariant.productId, product.id),
        eq(catalogProductVariant.isActive, true),
      ),
    );
  const retainedVariantIds = existingVariants
    .filter(
      ({ sku, color, sizeLabel }) =>
        retainedVariantKeys.has(combinationKey(color, sizeLabel)) ||
        retainedVariantSkus.has(normalize(sku)),
    )
    .map(({ id }) => id);
  const publicMediaCondition = retainedVariantIds.length
    ? or(
        isNull(catalogProductMedia.variantId),
        inArray(catalogProductMedia.variantId, retainedVariantIds),
      )
    : isNull(catalogProductMedia.variantId);
  const [readyImage] = await transaction
    .select({ id: catalogProductMedia.id })
    .from(catalogProductMedia)
    .where(
      and(
        eq(catalogProductMedia.productId, product.id),
        eq(catalogProductMedia.status, "ready"),
        publicMediaCondition,
      ),
    )
    .limit(1);
  if (!readyImage) {
    throw new BadRequestException(
      "Add at least one ready product image before publishing.",
    );
  }
}

async function validateComboPublishability(
  transaction: AuditTransaction,
  product: {
    id: string;
    description: string | null;
    audience: "men" | "women" | "unisex" | "kids" | null;
    categoryId: string | null;
    fit: string | null;
    sizeGuideId: string | null;
  },
) {
  if (!product.audience) {
    throw new BadRequestException(
      "Choose a product audience before publishing.",
    );
  }
  if (!product.categoryId) {
    throw new BadRequestException(
      "Choose a product category before publishing.",
    );
  }
  if (!product.description?.trim()) {
    throw new BadRequestException(
      "Add a product-specific description before publishing.",
    );
  }
  await requireActiveLeafCategory(transaction, product.categoryId);
  const combo = await loadCombo(transaction, product.id);
  if (!combo) {
    throw new BadRequestException("Configure the combo before publishing it.");
  }
  await validateComboConfiguration(transaction, product.id, {
    selectionMode: combo.selectionMode,
    itemCount: combo.itemCount,
    price: combo.price,
    compareAtPrice: combo.compareAtPrice,
    components: combo.components.map(({ productId, fixedColor }) => ({
      productId,
      fixedColor,
    })),
  });
  if (product.sizeGuideId) {
    const guide = await requireSizeGuide(
      transaction,
      product.sizeGuideId,
      true,
    );
    const categoryMatches =
      product.categoryId === guide.categoryId ||
      isCategoryOrDescendant(
        product.categoryId,
        guide.categoryId,
        await loadCategoryParentMap(transaction),
      );
    const fitMatches =
      !product.fit?.trim() ||
      normalizeOptional(product.fit) === normalizeOptional(guide.fit);
    if (!categoryMatches || !fitMatches) {
      throw new BadRequestException(
        "Select a size guide that matches the combo category and fit.",
      );
    }
    const guideRows = await transaction
      .select({ sizeLabel: catalogSizeGuideRow.sizeLabel })
      .from(catalogSizeGuideRow)
      .where(eq(catalogSizeGuideRow.guideId, guide.id));
    const guideSizes = new Set(
      guideRows.map(({ sizeLabel }) => normalize(sizeLabel)),
    );
    if (
      [...getComboOfferedSizes(combo)].some((size) => !guideSizes.has(size))
    ) {
      throw new BadRequestException(
        "Every size offered by this combo must appear in its size guide.",
      );
    }
  }
  const [readyImage] = await transaction
    .select({ id: catalogProductMedia.id })
    .from(catalogProductMedia)
    .where(
      and(
        eq(catalogProductMedia.productId, product.id),
        eq(catalogProductMedia.status, "ready"),
        isNull(catalogProductMedia.variantId),
      ),
    )
    .limit(1);
  if (!readyImage) {
    throw new BadRequestException(
      "Add at least one ready combo image before publishing.",
    );
  }
}

function getComboOfferedSizes(
  combo: NonNullable<Awaited<ReturnType<typeof loadCombo>>>,
) {
  if (combo.selectionMode !== "fixed_combo") {
    return new Set(
      combo.components.flatMap((component) =>
        component.variants.map(({ sizeLabel }) => normalize(sizeLabel)),
      ),
    );
  }

  let sharedSizes: Set<string> | null = null;
  for (const component of combo.components) {
    const sizes = new Set(
      component.variants
        .filter(
          ({ color }) =>
            combo.selectionMode !== "fixed_combo" ||
            normalize(color) === normalize(component.fixedColor ?? ""),
        )
        .map(({ sizeLabel }) => normalize(sizeLabel)),
    );
    if (sharedSizes === null) {
      sharedSizes = sizes;
    } else {
      const previousSizes: string[] = [...sharedSizes];
      sharedSizes = new Set<string>(
        previousSizes.filter((size) => sizes.has(size)),
      );
    }
  }
  return sharedSizes ?? new Set<string>();
}

async function requireSizeGuide(
  transaction: AuditTransaction,
  guideId: string,
  lock: boolean,
) {
  const query = transaction
    .select()
    .from(catalogSizeGuide)
    .where(eq(catalogSizeGuide.id, guideId));
  const [guide] = lock
    ? await query.for("update").limit(1)
    : await query.limit(1);
  if (!guide) throw new NotFoundException("Size guide not found");
  return guide;
}

async function insertVariants(
  transaction: AuditTransaction,
  productId: string,
  variants: CatalogProductVariantInput[],
) {
  return transaction
    .insert(catalogProductVariant)
    .values(
      variants.map((variant) => ({
        productId,
        sku: variant.sku,
        color: variant.color,
        sizeLabel: variant.sizeLabel,
        priceBdt: variant.price === null ? null : variant.price.amountBdt,
        compareAtPriceBdt: variant.compareAtPrice?.amountBdt ?? null,
        isActive: true,
      })),
    )
    .returning({
      id: catalogProductVariant.id,
      priceBdt: catalogProductVariant.priceBdt,
      compareAtPriceBdt: catalogProductVariant.compareAtPriceBdt,
    });
}

async function reconcileVariants(
  transaction: AuditTransaction,
  productId: string,
  desired: CatalogProductVariantInput[],
): Promise<
  Array<{
    variantId: string;
    previousAmountBdt: number | null;
    nextAmountBdt: number | null;
    previousCompareAtAmountBdt: number | null;
    nextCompareAtAmountBdt: number | null;
  }>
> {
  const existing = await transaction
    .select()
    .from(catalogProductVariant)
    .where(eq(catalogProductVariant.productId, productId));
  const byCombination = new Map(
    existing.map((variant) => [
      combinationKey(variant.color, variant.sizeLabel),
      variant,
    ]),
  );
  const bySku = new Map(
    existing.map((variant) => [normalize(variant.sku), variant]),
  );
  // Variant identity is its color and size combination, so a SKU swap keeps
  // each combination's row. Fall back to the SKU when no combination matches
  // so renaming a color or size label (same SKU) updates that variant in
  // place, preserving its stock and media, instead of inserting a second
  // variant with a duplicate SKU.
  const claimedIds = new Set<string>();
  const matches = desired.map(
    () => undefined as (typeof existing)[number] | undefined,
  );
  desired.forEach((variant, index) => {
    const match = byCombination.get(
      combinationKey(variant.color, variant.sizeLabel),
    );
    if (match && !claimedIds.has(match.id)) {
      matches[index] = match;
      claimedIds.add(match.id);
    }
  });
  desired.forEach((variant, index) => {
    if (matches[index]) return;
    const match = bySku.get(normalize(variant.sku));
    if (match && !claimedIds.has(match.id)) {
      matches[index] = match;
      claimedIds.add(match.id);
    }
  });
  const desiredIds = new Set<string>();
  const matched: Array<{
    variant: CatalogProductVariantInput;
    existing: (typeof existing)[number];
    priceBdt: number | null;
    compareAtPriceBdt: number | null;
  }> = [];
  const added: Array<{
    variant: CatalogProductVariantInput;
    priceBdt: number | null;
    compareAtPriceBdt: number | null;
  }> = [];
  const pricingChanges: Array<{
    variantId: string;
    previousAmountBdt: number | null;
    nextAmountBdt: number | null;
    previousCompareAtAmountBdt: number | null;
    nextCompareAtAmountBdt: number | null;
  }> = [];

  for (const [index, variant] of desired.entries()) {
    const nextPriceBdt =
      variant.price === null ? null : variant.price.amountBdt;
    const match = matches[index];
    const nextCompareAtPriceBdt =
      variant.compareAtPrice === undefined
        ? (match?.compareAtPriceBdt ?? null)
        : (variant.compareAtPrice?.amountBdt ?? null);
    if (match) {
      desiredIds.add(match.id);
      if (
        match.priceBdt !== nextPriceBdt ||
        match.compareAtPriceBdt !== nextCompareAtPriceBdt
      ) {
        pricingChanges.push({
          variantId: match.id,
          previousAmountBdt:
            match.priceBdt === null ? null : safeAmountBdt(match.priceBdt),
          nextAmountBdt:
            nextPriceBdt === null ? null : safeAmountBdt(nextPriceBdt),
          previousCompareAtAmountBdt:
            match.compareAtPriceBdt === null
              ? null
              : safeAmountBdt(match.compareAtPriceBdt),
          nextCompareAtAmountBdt:
            nextCompareAtPriceBdt === null
              ? null
              : safeAmountBdt(nextCompareAtPriceBdt),
        });
      }
      matched.push({
        variant,
        existing: match,
        priceBdt: nextPriceBdt,
        compareAtPriceBdt: nextCompareAtPriceBdt,
      });
    } else {
      added.push({
        variant,
        priceBdt: nextPriceBdt,
        compareAtPriceBdt: nextCompareAtPriceBdt,
      });
    }
  }

  const skuChanges = matched.filter(
    ({ variant, existing }) =>
      normalize(variant.sku) !== normalize(existing.sku),
  );
  if (skuChanges.length) {
    await transaction
      .update(catalogProductVariant)
      .set({ sku: sql`'__pending_' || gen_random_uuid()::text` })
      .where(
        inArray(
          catalogProductVariant.id,
          skuChanges.map(({ existing }) => existing.id),
        ),
      );
  }

  if (matched.length) {
    const caseExpression = <T>(
      valueFor: (entry: (typeof matched)[number]) => T,
    ) =>
      sql<T>`case ${catalogProductVariant.id} ${sql.join(
        matched.map(
          (entry) => sql`when ${entry.existing.id} then ${valueFor(entry)}`,
        ),
        sql` `,
      )} end`;
    await transaction
      .update(catalogProductVariant)
      .set({
        sku: caseExpression<string>(({ variant }) => variant.sku),
        color: caseExpression<string>(({ variant }) => variant.color),
        sizeLabel: caseExpression<string>(({ variant }) => variant.sizeLabel),
        priceBdt: sql<number | null>`${caseExpression<number | null>(
          ({ priceBdt }) => priceBdt,
        )}::integer`,
        compareAtPriceBdt: sql<number | null>`${caseExpression<number | null>(
          ({ compareAtPriceBdt }) => compareAtPriceBdt,
        )}::integer`,
        isActive: true,
        updatedAt: new Date(),
      })
      .where(
        inArray(
          catalogProductVariant.id,
          matched.map(({ existing }) => existing.id),
        ),
      );
  }

  if (added.length) {
    const inserted = await transaction
      .insert(catalogProductVariant)
      .values(
        added.map(({ variant, priceBdt, compareAtPriceBdt }) => ({
          productId,
          sku: variant.sku,
          color: variant.color,
          sizeLabel: variant.sizeLabel,
          priceBdt,
          compareAtPriceBdt,
          isActive: true,
        })),
      )
      .returning({
        id: catalogProductVariant.id,
        color: catalogProductVariant.color,
        sizeLabel: catalogProductVariant.sizeLabel,
      });
    const insertedByCombination = new Map(
      inserted.map((variant) => [
        combinationKey(variant.color, variant.sizeLabel),
        variant,
      ]),
    );
    for (const { variant, priceBdt, compareAtPriceBdt } of added) {
      const insertedVariant = insertedByCombination.get(
        combinationKey(variant.color, variant.sizeLabel),
      );
      if (!insertedVariant)
        throw new Error("Product variant insert returned no row.");
      desiredIds.add(insertedVariant.id);
      if (priceBdt !== null || compareAtPriceBdt !== null) {
        pricingChanges.push({
          variantId: insertedVariant.id,
          previousAmountBdt: null,
          nextAmountBdt: priceBdt === null ? null : safeAmountBdt(priceBdt),
          previousCompareAtAmountBdt: null,
          nextCompareAtAmountBdt:
            compareAtPriceBdt === null
              ? null
              : safeAmountBdt(compareAtPriceBdt),
        });
      }
    }
  }

  const removed = existing.filter(
    (variant) => variant.isActive && !desiredIds.has(variant.id),
  );
  if (removed.length) {
    await transaction
      .update(catalogProductVariant)
      .set({ isActive: false, updatedAt: new Date() })
      .where(
        inArray(
          catalogProductVariant.id,
          removed.map(({ id }) => id),
        ),
      );
  }

  return pricingChanges;
}

async function loadPublishedProductDetail(
  transaction: AuditTransaction,
  product: typeof catalogProduct.$inferSelect,
) {
  const detail = await loadProductDetail(transaction, product);
  const stockRows = detail.variants.length
    ? await transaction
        .select({
          variantId: inventoryStockBalance.variantId,
          inStock: sql<boolean>`${inventoryStockBalance.quantityOnHand} > ${inventoryStockBalance.quantityReserved}`,
          availableQuantity: sql<number>`greatest(${inventoryStockBalance.quantityOnHand} - ${inventoryStockBalance.quantityReserved}, 0)::int`,
        })
        .from(inventoryStockBalance)
        .where(
          inArray(
            inventoryStockBalance.variantId,
            detail.variants.map(({ id }) => id),
          ),
        )
    : [];
  const inStockByVariant = new Map(
    stockRows.map(({ variantId, inStock }) => [variantId, inStock] as const),
  );
  const availableByVariant = new Map(
    stockRows.map(
      ({ variantId, availableQuantity }) =>
        [variantId, availableQuantity] as const,
    ),
  );
  const variants = detail.variants.map(
    ({ id, sku, color, sizeLabel, price, compareAtPrice }) => {
      if (!price) {
        throw new Error("Published product variant is missing its price.");
      }
      return {
        id,
        sku,
        color,
        sizeLabel,
        price,
        compareAtPrice,
        inStock: inStockByVariant.get(id) ?? false,
        availableQuantity: availableByVariant.get(id) ?? 0,
      };
    },
  );
  return {
    ...detail,
    inStock:
      detail.productType === "combo"
        ? detail.combo !== null && comboHasAvailableSet(detail.combo)
        : variants.some(({ inStock }) => inStock),
    variants,
    sizeGuide: detail.sizeGuide,
  };
}

async function loadProductDetail(
  transaction: AuditTransaction,
  product: typeof catalogProduct.$inferSelect,
): Promise<Omit<CatalogManagedProductDetail, "editRevision">> {
  const loadedVariantRows = await transaction
    .select({ variant: catalogProductVariant })
    .from(catalogProductVariant)
    .innerJoin(
      catalogProduct,
      eq(catalogProductVariant.productId, catalogProduct.id),
    )
    .leftJoin(
      catalogSizeGuideRow,
      and(
        eq(catalogSizeGuideRow.guideId, catalogProduct.sizeGuideId),
        eq(
          sql<string>`lower(btrim(${catalogSizeGuideRow.sizeLabel}))`,
          sql<string>`lower(btrim(${catalogProductVariant.sizeLabel}))`,
        ),
      ),
    )
    .where(
      and(
        eq(catalogProductVariant.productId, product.id),
        eq(catalogProductVariant.isActive, true),
      ),
    )
    .orderBy(...variantDisplayOrder());
  const loadedVariants = loadedVariantRows.map(({ variant }) => variant);
  const sizeGuide = product.sizeGuideId
    ? await loadSizeGuideDetail(transaction, product.sizeGuideId)
    : null;
  const variants = loadedVariants;
  const combo =
    product.productType === "combo"
      ? await loadCombo(transaction, product.id, true)
      : null;
  const startingPricing = combo
    ? {
        price: combo.price,
        compareAtPrice: getComboRegularPrice(combo),
      }
    : lowestActiveVariantPricing(variants);

  return {
    ...toCatalogProduct(
      product,
      product.categoryId
        ? await loadCategoryReference(transaction, product.categoryId)
        : null,
      startingPricing,
    ),
    variants: variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      color: variant.color,
      sizeLabel: variant.sizeLabel,
      price:
        variant.priceBdt === null ? null : toCatalogPrice(variant.priceBdt),
      compareAtPrice:
        variant.compareAtPriceBdt === null
          ? null
          : toCatalogPrice(variant.compareAtPriceBdt),
      isActive: variant.isActive,
    })),
    descriptionDocument: toDescriptionDocument(product),
    sizeGuide,
    combo: combo ? limitComboAvailabilityForStorefront(combo) : null,
  };
}

/**
 * A formatted description replaces the text one, which becomes its plain
 * text. A text description on its own clears any formatted one.
 */
function toDescriptionValues(input: {
  description?: string | null;
  descriptionDocument?: unknown;
}): {
  description?: string | null;
  descriptionDocument?: ProductDescriptionDocument | null;
} {
  if (input.descriptionDocument !== undefined) {
    const document =
      input.descriptionDocument === null
        ? null
        : ProductDescriptionDocumentSchema.parse(input.descriptionDocument);
    const text = document ? productDescriptionText(document) : "";
    return text
      ? { description: text, descriptionDocument: document }
      : { description: null, descriptionDocument: null };
  }
  if (input.description !== undefined) {
    return { description: input.description, descriptionDocument: null };
  }
  return {};
}

/** Descriptions saved before the editor existed are converted on read. */
function toDescriptionDocument(
  product: typeof catalogProduct.$inferSelect,
): ProductDescriptionDocument | null {
  if (product.descriptionDocument) {
    return product.descriptionDocument as ProductDescriptionDocument;
  }
  return product.description
    ? productDescriptionFromText(product.description)
    : null;
}

type CatalogProductPricing = {
  price: CatalogPrice | null;
  compareAtPrice: CatalogPrice | null;
};

async function loadLowestVariantPricing(
  database: DatabaseService["db"],
  productIds: string[],
  comboMap?: ReadonlyMap<string, CatalogCombo>,
): Promise<Map<string, CatalogProductPricing>> {
  if (!productIds.length) return new Map();

  const rows = await database
    .select({
      productId: catalogProductVariant.productId,
      priceBdt: catalogProductVariant.priceBdt,
      compareAtPriceBdt: catalogProductVariant.compareAtPriceBdt,
    })
    .from(catalogProductVariant)
    .where(
      and(
        inArray(catalogProductVariant.productId, productIds),
        eq(catalogProductVariant.isActive, true),
        isNotNull(catalogProductVariant.priceBdt),
      ),
    );
  const variantsByProduct = new Map<
    string,
    Array<{ priceBdt: number | null; compareAtPriceBdt: number | null }>
  >();
  for (const { productId, priceBdt, compareAtPriceBdt } of rows) {
    const variants = variantsByProduct.get(productId) ?? [];
    variants.push({ priceBdt, compareAtPriceBdt });
    variantsByProduct.set(productId, variants);
  }
  const pricing = new Map(
    productIds.map((productId) => [
      productId,
      lowestVariantPricing(variantsByProduct.get(productId) ?? []),
    ]),
  );
  const combos =
    comboMap ??
    (await database.transaction((transaction) =>
      loadCombos(transaction, productIds),
    ));
  for (const [productId, combo] of combos) {
    pricing.set(productId, {
      price: combo.price,
      compareAtPrice: getComboRegularPrice(combo),
    });
  }
  return pricing;
}

async function loadProductVariantPricing(
  database: AuditTransaction,
  productId: string,
): Promise<CatalogProductPricing> {
  const variants = await database
    .select({
      priceBdt: catalogProductVariant.priceBdt,
      compareAtPriceBdt: catalogProductVariant.compareAtPriceBdt,
    })
    .from(catalogProductVariant)
    .where(
      and(
        eq(catalogProductVariant.productId, productId),
        eq(catalogProductVariant.isActive, true),
        isNotNull(catalogProductVariant.priceBdt),
      ),
    );
  return lowestVariantPricing(variants);
}

function lowestActiveVariantPricing(
  variants: readonly (typeof catalogProductVariant.$inferSelect)[],
): CatalogProductPricing {
  return lowestVariantPricing(variants);
}

function lowestVariantPricing(
  variants: readonly {
    priceBdt: number | null;
    compareAtPriceBdt: number | null;
  }[],
): CatalogProductPricing {
  const priced = variants.filter(
    (
      variant,
    ): variant is { priceBdt: number; compareAtPriceBdt: number | null } =>
      variant.priceBdt !== null,
  );
  if (!priced.length) return { price: null, compareAtPrice: null };
  const amountBdt = Math.min(...priced.map(({ priceBdt }) => priceBdt));
  const lowestVariants = priced.filter(
    ({ priceBdt }) => priceBdt === amountBdt,
  );
  const compareAtAmounts = new Set(
    lowestVariants.map(({ compareAtPriceBdt }) => compareAtPriceBdt),
  );
  const firstLowestVariant = lowestVariants[0];
  const compareAtAmountBdt =
    compareAtAmounts.size === 1 && firstLowestVariant
      ? firstLowestVariant.compareAtPriceBdt
      : null;
  return {
    price: toCatalogPrice(amountBdt),
    compareAtPrice:
      compareAtAmountBdt !== null && compareAtAmountBdt > amountBdt
        ? toCatalogPrice(compareAtAmountBdt)
        : null,
  };
}

function sizeGuideOrderExpression() {
  return sql<number>`coalesce(${catalogSizeGuideRow.sortOrder}, 2147483647)`;
}

function variantDisplayOrder() {
  return [
    asc(sql<string>`lower(btrim(${catalogProductVariant.color})) collate "C"`),
    asc(sizeGuideOrderExpression()),
    asc(
      sql<string>`lower(btrim(${catalogProductVariant.sizeLabel})) collate "C"`,
    ),
    asc(catalogProductVariant.id),
  ];
}

function toCatalogPrice(amountBdt: number): CatalogPrice {
  return { amountBdt: safeAmountBdt(amountBdt) };
}

function publicDerivativePath(
  mediaId: string,
  rendition: "card" | "detail",
  sha256: string,
): string {
  return `${API_V1_BASE_PATH}/catalog/media/${mediaId}/${rendition}/${sha256}.webp`;
}

function safeAmountBdt(amountBdt: number): number {
  if (!Number.isSafeInteger(amountBdt) || amountBdt < 0) {
    throw new Error("A stored catalog price is outside the supported range.");
  }
  return amountBdt;
}

async function loadSizeGuideDetail(
  transaction: AuditTransaction,
  guideId: string,
) {
  const [guide] = await transaction
    .select()
    .from(catalogSizeGuide)
    .where(eq(catalogSizeGuide.id, guideId))
    .limit(1);
  if (!guide) return null;
  return loadCatalogSizeGuideContent(transaction, guide);
}

type CatalogProductPageData = Omit<CatalogProductPage, "products"> & {
  products: CatalogProduct[];
};

type ProductCursorValue = string | number;
type ProductSortKey = [
  expression: SQLWrapper,
  direction: "asc" | "desc",
  type: keyof typeof productCursorValueSchemas,
];

const productCursorValueSchemas = {
  integer: z.number().int(),
  timestamptz: z.iso.datetime({ offset: true }),
  uuid: CatalogProductIdSchema,
};

// The cursor carries the last product's sort values rather than its id, so a
// product edited or unpublished since then cannot move the position.
function encodeProductCursor(
  sort: CatalogPublishedProductSort,
  values: ProductCursorValue[],
) {
  return Buffer.from(JSON.stringify([sort, ...values])).toString("base64url");
}

function decodeProductCursor(
  cursor: string,
  sort: CatalogPublishedProductSort,
  keys: ProductSortKey[],
): ProductCursorValue[] {
  const schema = z.tuple([
    z.literal(sort),
    ...keys.map(([, , type]) => productCursorValueSchemas[type]),
  ]);
  try {
    const [, ...values] = schema.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
    return values as ProductCursorValue[];
  } catch {
    throw new BadRequestException("The catalog cursor is invalid.");
  }
}

/** Rows ordered after `values`, as in PostgreSQL row-wise comparison. */
function afterSortKeys(keys: ProductSortKey[], values: ProductCursorValue[]) {
  return or(
    ...keys.map(([expression, direction, type], index) =>
      and(
        ...keys
          .slice(0, index)
          .map(
            ([previous, , previousType], previousIndex) =>
              sql`${previous} = ${values[previousIndex]}::${sql.raw(previousType)}`,
          ),
        direction === "asc"
          ? sql`${expression} > ${values[index]}::${sql.raw(type)}`
          : sql`${expression} < ${values[index]}::${sql.raw(type)}`,
      ),
    ),
  )!;
}

function toProductPage(
  rows: (typeof catalogProduct.$inferSelect)[],
  query: Pick<CatalogProductListQuery, "limit" | "offset">,
  categories: Map<string, CatalogCategoryReference>,
  lowestVariantPricing: Map<string, CatalogProductPricing>,
): CatalogProductPageData {
  const hasMore = rows.length > query.limit;
  const products = rows.slice(0, query.limit).map((product) =>
    toCatalogProduct(
      product,
      product.categoryId ? (categories.get(product.categoryId) ?? null) : null,
      lowestVariantPricing.get(product.id) ?? {
        price: null,
        compareAtPrice: null,
      },
    ),
  );
  const candidateNextOffset = query.offset + products.length;
  return {
    products,
    limit: query.limit,
    offset: query.offset,
    hasMore,
    nextOffset:
      hasMore && candidateNextOffset <= MAX_LIST_OFFSET
        ? candidateNextOffset
        : null,
  };
}

function toCatalogProduct(
  product: typeof catalogProduct.$inferSelect,
  category: CatalogCategoryReference | null,
  pricing: CatalogProductPricing,
): CatalogProduct {
  return {
    id: product.id,
    productType: product.productType,
    slug: product.slug,
    name: product.name,
    description: product.description,
    audience: product.audience,
    category,
    fit: product.fit,
    fabricComposition: product.fabricComposition,
    fabricGsm: product.fabricGsm,
    careInstructions: product.careInstructions,
    sizeGuideId: product.sizeGuideId,
    ...pricing,
    isPublished: product.isPublished,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

function toProductPersistenceValues(input: CatalogProductCreateInput): {
  productType: "single" | "combo";
  name: string;
  description: string | null;
  descriptionDocument: ProductDescriptionDocument | null;
  audience: "men" | "women" | "unisex" | "kids";
  categoryId: string | null;
  fit: string | null;
  fabricComposition: string | null;
  fabricGsm: number | null;
  careInstructions: string | null;
  sizeGuideId: string | null;
} {
  return {
    productType: input.productType ?? "single",
    name: input.name,
    description: null,
    descriptionDocument: null,
    ...toDescriptionValues(input),
    audience: input.audience,
    categoryId: input.categoryId ?? null,
    fit: input.fit ?? null,
    fabricComposition: input.fabricComposition ?? null,
    fabricGsm: input.fabricGsm ?? null,
    careInstructions: input.careInstructions ?? null,
    sizeGuideId: input.sizeGuideId ?? null,
  };
}

async function insertProductWithGeneratedSlug(
  transaction: AuditTransaction,
  values: Omit<typeof catalogProduct.$inferInsert, "slug">,
  name: string,
): Promise<typeof catalogProduct.$inferSelect> {
  const base = catalogSlugBase(
    name,
    CATALOG_PRODUCT_SLUG_MAX_LENGTH,
    "product",
  );
  for (let suffix = 1; ; suffix += 1) {
    const slug = catalogSlugCandidate(
      base,
      suffix,
      CATALOG_PRODUCT_SLUG_MAX_LENGTH,
    );
    const [product] = await transaction
      .insert(catalogProduct)
      .values({ ...values, slug })
      .onConflictDoNothing({ target: catalogProduct.slug })
      .returning();
    if (product) return product;
  }
}

function combinationKey(color: string, sizeLabel: string): string {
  return `${normalize(color)}\u0000${normalize(sizeLabel)}`;
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function fingerprintCatalogProductCreate(
  input: CatalogProductCreateInput,
): string {
  const { commandId: _commandId, ...payload } = input;
  return createHash("sha256").update(stableJson(payload)).digest("hex");
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const properties = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`);
    return `{${properties.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function escapeLikeWildcards(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function uniqueFilterValues(values: (string | null)[]): string[] {
  const unique = new Map<string, string>();
  const candidates = values
    .filter((value): value is string => Boolean(value?.trim()))
    .map((value) => value.trim())
    .sort((left, right) =>
      left.localeCompare(right, "en", { sensitivity: "variant" }),
    );
  for (const displayValue of candidates) {
    const normalizedValue = normalize(displayValue);
    if (!unique.has(normalizedValue)) {
      unique.set(normalizedValue, displayValue);
    }
  }
  return [...unique.values()].sort((left, right) =>
    left.localeCompare(right, "en", { sensitivity: "base" }),
  );
}

const SIZE_ORDER = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "3XL",
  "4XL",
];

/**
 * Natural size order for filter facets: apparel ranks (S < M < L < XL)
 * and numeric/age labels (3-4 < 4-5 < ... < 10-12 Years) instead of
 * alphabetical order, which put 10-12 Years and L first.
 */
function sortSizeValues(sizes: string[]): string[] {
  const rank = (size: string) => {
    const index = SIZE_ORDER.indexOf(size.toLocaleUpperCase("en-US"));
    return index === -1 ? SIZE_ORDER.length : index;
  };
  return [...sizes].sort((left, right) => {
    if (rank(left) !== rank(right)) return rank(left) - rank(right);
    const numeric = (size: string) =>
      Number.parseFloat(size.replace(/[^\d.]/g, ""));
    const [a, b] = [numeric(left), numeric(right)];
    if (!Number.isNaN(a) && !Number.isNaN(b) && a !== b) return a - b;
    return left.localeCompare(right, "en", { numeric: true });
  });
}

function normalizeOptional(value: string | null): string | null {
  return value === null ? null : normalize(value);
}

function isUniqueViolation(error: unknown): boolean {
  return postgresError(error)?.code === "23505";
}

function uniqueConflict(error: unknown): ConflictException {
  const constraint = postgresError(error)?.constraint;
  if (constraint === "product_slug_uidx") {
    return new ConflictException("A product with this slug already exists", {
      errorCode: "CATALOG_PRODUCT_SLUG_TAKEN",
    });
  }
  if (constraint === "product_variant_sku_uidx") {
    return new ConflictException("A variant with this SKU already exists");
  }
  if (constraint === "product_variant_product_color_size_uidx") {
    return new ConflictException(
      "This product already has a variant for that color and size.",
    );
  }
  return new ConflictException("A catalog value already exists.");
}

function postgresError(
  error: unknown,
): { code?: unknown; constraint?: unknown } | null {
  let current = error;
  for (let depth = 0; depth < 3; depth += 1) {
    if (typeof current !== "object" || current === null) return null;
    if ("code" in current || "constraint" in current) {
      return current;
    }
    current = "cause" in current ? current.cause : null;
  }
  return null;
}
