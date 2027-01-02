import {
  bulkActionIdempotencyHash,
  bulkActionPreviewHash,
  classifyBulkAction,
  productStateFingerprint,
  type BulkActionProductState,
} from "./bulk-actions.js";

const productId = "11111111-1111-4111-8111-111111111111";
const categoryId = "22222222-2222-4222-8222-222222222222";

function state(
  overrides: Partial<BulkActionProductState> = {},
): BulkActionProductState {
  return {
    productId,
    title: "Beep Beep Car Baby Boys Set - White",
    slug: "beep-beep-car-baby-boys-set-white",
    productType: "single",
    isPublished: false,
    categoryId,
    categoryName: "Boys",
    sizeGuideId: null,
    publishBlockers: [],
    variants: [
      {
        variantId: "33333333-3333-4333-8333-333333333333",
        sku: "BEEP-WHT-3-4Y",
        priceBdt: 250,
        compareAtPriceBdt: null,
        quantityOnHand: 100,
        quantityReserved: 2,
      },
    ],
    combo: null,
    ...overrides,
  };
}

describe("classifyBulkAction", () => {
  it("publishes ready drafts, skips published, blocks with reasons", () => {
    expect(
      classifyBulkAction(
        { action: "publish", productIds: [productId] },
        state(),
      ).status,
    ).toBe("ready");
    expect(
      classifyBulkAction(
        { action: "publish", productIds: [productId] },
        state({ isPublished: true }),
      ).status,
    ).toBe("already");
    const blocked = classifyBulkAction(
      { action: "publish", productIds: [productId] },
      state({ publishBlockers: ["Add at least one ready product image."] }),
    );
    expect(blocked.status).toBe("blocked");
    expect(blocked.reason).toContain("ready product image");
    expect(
      classifyBulkAction(
        { action: "unpublish", productIds: [productId] },
        state(),
      ).status,
    ).toBe("already");
  });

  it("diffs price and guards compare-at rules", () => {
    const ready = classifyBulkAction(
      {
        action: "price",
        productIds: [productId],
        priceBdt: 300,
        compareAt: { mode: "set", compareAtPriceBdt: 400 },
      },
      state(),
    );
    expect(ready.status).toBe("ready");
    expect(ready.diff.join(" ")).toContain("300");
    expect(
      classifyBulkAction(
        {
          action: "price",
          productIds: [productId],
          priceBdt: 250,
          compareAt: { mode: "clear" },
        },
        state(),
      ).status,
    ).toBe("already");
    expect(
      classifyBulkAction(
        {
          action: "price",
          productIds: [productId],
          priceBdt: 300,
          compareAt: { mode: "set", compareAtPriceBdt: 300 },
        },
        state(),
      ).status,
    ).toBe("blocked");
    const keepBlocked = classifyBulkAction(
      {
        action: "price",
        productIds: [productId],
        priceBdt: 350,
        compareAt: { mode: "keep" },
      },
      state({
        variants: [
          {
            variantId: "33333333-3333-4333-8333-333333333333",
            sku: "BEEP-WHT-3-4Y",
            priceBdt: 250,
            compareAtPriceBdt: 320,
            quantityOnHand: 100,
            quantityReserved: 0,
          },
        ],
      }),
    );
    expect(keepBlocked.status).toBe("blocked");
  });

  it("diffs stock set/delta and blocks below reserved", () => {
    const delta = classifyBulkAction(
      {
        action: "stock",
        productIds: [productId],
        mode: "delta",
        quantity: 20,
        reason: "Restock",
      },
      state(),
    );
    expect(delta.status).toBe("ready");
    expect(delta.diff[0]).toContain("100 → 120");
    expect(
      classifyBulkAction(
        {
          action: "stock",
          productIds: [productId],
          mode: "set",
          quantity: 100,
          reason: "Stocktake",
        },
        state(),
      ).status,
    ).toBe("already");
    expect(
      classifyBulkAction(
        {
          action: "stock",
          productIds: [productId],
          mode: "set",
          quantity: 1,
          reason: "Stocktake",
        },
        state(),
      ).status,
    ).toBe("blocked");
    expect(
      classifyBulkAction(
        {
          action: "stock",
          productIds: [productId],
          mode: "delta",
          quantity: 0,
          reason: "No-op",
        },
        state(),
      ).status,
    ).toBe("blocked");
    expect(
      classifyBulkAction(
        {
          action: "stock",
          productIds: [productId],
          mode: "delta",
          quantity: 5,
          reason: "Restock",
        },
        state({
          productType: "combo",
          variants: [],
          combo: { priceBdt: 600, compareAtPriceBdt: null },
        }),
      ).status,
    ).toBe("blocked");
  });

  it("moves category only to leaf targets and handles size-guide mismatch", () => {
    const target = {
      id: "44444444-4444-4444-8444-444444444444",
      name: "Girls",
      blocker: null,
    };
    const ready = classifyBulkAction(
      {
        action: "category",
        productIds: [productId],
        categoryId: target.id,
        clearSizeGuideIfMismatch: false,
      },
      state(),
      { targetCategory: target },
    );
    expect(ready.status).toBe("ready");
    expect(ready.diff[0]).toContain("Boys → Girls");

    const mismatchState = state({
      sizeGuideId: "55555555-5555-4555-8555-555555555555",
    });
    const blocked = classifyBulkAction(
      {
        action: "category",
        productIds: [productId],
        categoryId: target.id,
        clearSizeGuideIfMismatch: false,
      },
      mismatchState,
      {
        targetCategory: target,
        sizeGuideMismatchProductIds: new Set([productId]),
      },
    );
    expect(blocked.status).toBe("blocked");
    const cleared = classifyBulkAction(
      {
        action: "category",
        productIds: [productId],
        categoryId: target.id,
        clearSizeGuideIfMismatch: true,
      },
      mismatchState,
      {
        targetCategory: target,
        sizeGuideMismatchProductIds: new Set([productId]),
      },
    );
    expect(cleared.status).toBe("ready");
    expect(cleared.diff.join(" ")).toContain("Size guide cleared");

    expect(
      classifyBulkAction(
        {
          action: "category",
          productIds: [productId],
          categoryId: target.id,
          clearSizeGuideIfMismatch: false,
        },
        state(),
        {
          targetCategory: {
            ...target,
            blocker: "Products must use a leaf category.",
          },
        },
      ).status,
    ).toBe("blocked");
  });

  it("preview hash changes with state; idempotency hash is stable", () => {
    const input = { action: "publish" as const, productIds: [productId] };
    const item = (fingerprint: string) => ({
      productId,
      status: "ready" as const,
      reason: null,
      diff: ["Draft → Published"],
      stateFingerprint: fingerprint,
    });
    expect(bulkActionPreviewHash(input, [item("a")])).not.toBe(
      bulkActionPreviewHash(input, [item("b")]),
    );
    expect(productStateFingerprint(state())).not.toBe(
      productStateFingerprint(state({ isPublished: true })),
    );
    expect(bulkActionIdempotencyHash("key-1")).toBe(
      bulkActionIdempotencyHash("key-1"),
    );
    expect(bulkActionIdempotencyHash("key-1")).not.toBe(
      bulkActionIdempotencyHash("key-2"),
    );
  });
});
