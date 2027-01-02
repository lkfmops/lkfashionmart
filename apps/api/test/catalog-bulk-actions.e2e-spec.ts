import { randomUUID } from "node:crypto";
import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";
import { auth } from "../src/auth/auth.js";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";
import { deriveCartCookieSigningSecret } from "../src/cart/cart-cookie.js";
import { AccessService } from "../src/platform/authorization/access.service.js";
import { DatabaseService } from "../src/platform/database/database.service.js";
import {
  catalogCategory,
  catalogProduct,
  catalogProductMedia,
  catalogProductVariant,
} from "../src/catalog/catalog-schema.js";
import { inventoryStockBalance } from "../src/inventory/inventory-schema.js";

const origin = "http://localhost:3000";
const password = "lkfashionmart-bulk-actions-e2e-123";

describe("catalog bulk actions", () => {
  let app: NestExpressApplication;
  let database: DatabaseService;
  let staffCookie: string;
  let categoryId: string;
  let targetCategoryId: string;
  let readyProductId: string;
  let blockedProductId: string;
  let readyVariantId: string;
  const suffix = randomUUID().slice(0, 8).toLowerCase();

  async function createAccount(name: string) {
    const email = `${name}-${suffix}@bulk-actions-e2e.example`;
    const response = await auth.api.signUpEmail({
      body: { name, email, password },
      headers: new Headers({ Origin: origin }),
      asResponse: true,
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { user: { id: string } };
    return {
      id: body.user.id,
      email,
      cookie: response.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; "),
    };
  }

  function post(path: string, body: unknown, cookie = staffCookie) {
    return request(app.getHttpServer())
      .post(path)
      .set("Cookie", cookie)
      .set("Origin", origin)
      .send(body as object);
  }

  async function previewAndCommit(input: unknown, applyMode = "ready-only") {
    const preview = await post(
      "/api/v1/catalog/bulk-actions/preview",
      input,
    ).expect(201);
    const commit = await post("/api/v1/catalog/bulk-actions/commit", {
      input,
      previewHash: preview.body.previewHash,
      idempotencyKey: randomUUID(),
      applyMode,
    });
    return { preview, commit };
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
      cookies: { secret: deriveCartCookieSigningSecret() },
    });
    configureApp(app);
    await app.init();
    database = app.get(DatabaseService);

    const owner = await createAccount("bulk-actions-owner");
    const staff = await createAccount("bulk-actions-staff");
    staffCookie = staff.cookie;
    const access = app.get(AccessService);
    await access.bootstrapSuperadmin(owner.id, {
      reason: "Bulk actions E2E test owner",
    });
    await access.changeRole(owner, staff.id, "staff", "grant", {
      reason: "Bulk actions E2E operator",
    });

    const categories = await database.db
      .insert(catalogCategory)
      .values([
        { name: `Bulk Boys ${suffix}`, slug: `bulk-boys-${suffix}` },
        { name: `Bulk Girls ${suffix}`, slug: `bulk-girls-${suffix}` },
      ])
      .returning();
    categoryId = categories[0]!.id;
    targetCategoryId = categories[1]!.id;

    const products = await database.db
      .insert(catalogProduct)
      .values([
        {
          slug: `bulk-ready-${suffix}`,
          name: `Bulk Ready ${suffix}`,
          description: "Ready bulk action test product.",
          audience: "kids",
          categoryId,
          isPublished: false,
        },
        {
          slug: `bulk-blocked-${suffix}`,
          name: `Bulk Blocked ${suffix}`,
          description: "Blocked bulk action test product.",
          audience: "kids",
          categoryId,
          isPublished: false,
        },
      ])
      .returning();
    readyProductId = products[0]!.id;
    blockedProductId = products[1]!.id;

    const variants = await database.db
      .insert(catalogProductVariant)
      .values([
        {
          productId: readyProductId,
          sku: `BULKACT-${suffix.toUpperCase()}-WHT`,
          color: "White",
          sizeLabel: "3-4 Years",
          priceBdt: 250,
        },
        {
          productId: blockedProductId,
          sku: `BULKACT-${suffix.toUpperCase()}-BLK`,
          color: "Black",
          sizeLabel: "3-4 Years",
          priceBdt: 250,
        },
      ])
      .returning();
    readyVariantId = variants[0]!.id;
    await database.db.insert(inventoryStockBalance).values(
      variants.map((variant) => ({
        variantId: variant.id,
        quantityOnHand: 100,
        quantityReserved: 0,
      })),
    );

    const mediaId = randomUUID();
    await database.db.insert(catalogProductMedia).values({
      id: mediaId,
      commandId: randomUUID(),
      productId: readyProductId,
      objectKey: `quarantine/${mediaId}/source`,
      contentType: "image/png",
      sizeBytes: 1024,
      sourceSha256: "a".repeat(64),
      derivatives: [{}, {}] as never,
      altText: "Bulk ready test product",
      sortOrder: 0,
      status: "ready",
      createdBy: staff.id,
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it("requires authentication", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/catalog/bulk-actions/preview")
      .set("Origin", origin)
      .send({ action: "publish", productIds: [readyProductId] })
      .expect(401);
  });

  it("selects all matching, publishes ready only, and undoes", async () => {
    const selection = await post("/api/v1/catalog/bulk-actions/selection", {
      categoryId,
      status: "draft",
    }).expect(201);
    expect(selection.body.totalMatching).toBe(2);
    expect(selection.body.productIds).toHaveLength(2);
    expect(selection.body.truncated).toBe(false);

    const input = {
      action: "publish",
      productIds: [readyProductId, blockedProductId],
    };
    const preview = await post(
      "/api/v1/catalog/bulk-actions/preview",
      input,
    ).expect(201);
    expect(preview.body.counts).toMatchObject({
      ready: 1,
      blocked: 1,
      already: 0,
      total: 2,
    });
    expect(
      preview.body.items.find(
        (item: { productId: string }) => item.productId === blockedProductId,
      ).reason,
    ).toContain("ready product image");

    // All-or-nothing refuses while anything is blocked.
    await post("/api/v1/catalog/bulk-actions/commit", {
      input,
      previewHash: preview.body.previewHash,
      idempotencyKey: randomUUID(),
      applyMode: "all-or-nothing",
    }).expect(409);

    const idempotencyKey = randomUUID();
    const commit = await post("/api/v1/catalog/bulk-actions/commit", {
      input,
      previewHash: preview.body.previewHash,
      idempotencyKey,
      applyMode: "ready-only",
    }).expect(201);
    expect(commit.body).toMatchObject({
      applied: 1,
      blocked: 1,
      replayed: false,
    });

    const replay = await post("/api/v1/catalog/bulk-actions/commit", {
      input,
      previewHash: preview.body.previewHash,
      idempotencyKey,
      applyMode: "ready-only",
    }).expect(201);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.batchId).toBe(commit.body.batchId);

    const [published] = await database.db
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, readyProductId));
    expect(published?.isPublished).toBe(true);

    const undo = await post("/api/v1/catalog/bulk-actions/undo", {
      batchId: commit.body.batchId,
    }).expect(201);
    expect(undo.body.undone).toBe(1);
    const [undone] = await database.db
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, readyProductId));
    expect(undone?.isPublished).toBe(false);
  });

  it("stock delta is idempotent and undo reverses through the ledger", async () => {
    const input = {
      action: "stock",
      productIds: [readyProductId],
      mode: "delta",
      quantity: 20,
      reason: "E2E restock",
    };
    const preview = await post(
      "/api/v1/catalog/bulk-actions/preview",
      input,
    ).expect(201);
    expect(preview.body.items[0].diff[0]).toContain("100 → 120");

    const idempotencyKey = randomUUID();
    const commit = await post("/api/v1/catalog/bulk-actions/commit", {
      input,
      previewHash: preview.body.previewHash,
      idempotencyKey,
      applyMode: "ready-only",
    }).expect(201);
    await post("/api/v1/catalog/bulk-actions/commit", {
      input,
      previewHash: preview.body.previewHash,
      idempotencyKey,
      applyMode: "ready-only",
    }).expect(201);

    const [balance] = await database.db
      .select()
      .from(inventoryStockBalance)
      .where(eq(inventoryStockBalance.variantId, readyVariantId));
    expect(balance?.quantityOnHand).toBe(120);

    await post("/api/v1/catalog/bulk-actions/undo", {
      batchId: commit.body.batchId,
    }).expect(201);
    const [afterUndo] = await database.db
      .select()
      .from(inventoryStockBalance)
      .where(eq(inventoryStockBalance.variantId, readyVariantId));
    expect(afterUndo?.quantityOnHand).toBe(100);
  });

  it("bulk price and category edits preview diffs and undo restores", async () => {
    const price = await previewAndCommit({
      action: "price",
      productIds: [readyProductId, blockedProductId],
      priceBdt: 300,
      compareAt: { mode: "set", compareAtPriceBdt: 400 },
    });
    expect(price.preview.body.counts.ready).toBe(2);
    expect(price.commit.status).toBe(201);
    const priced = await database.db
      .select()
      .from(catalogProductVariant)
      .where(
        inArray(catalogProductVariant.productId, [
          readyProductId,
          blockedProductId,
        ]),
      );
    expect(priced.every((variant) => variant.priceBdt === 300)).toBe(true);
    await post("/api/v1/catalog/bulk-actions/undo", {
      batchId: price.commit.body.batchId,
    }).expect(201);
    const restored = await database.db
      .select()
      .from(catalogProductVariant)
      .where(
        inArray(catalogProductVariant.productId, [
          readyProductId,
          blockedProductId,
        ]),
      );
    expect(restored.every((variant) => variant.priceBdt === 250)).toBe(true);

    const move = await previewAndCommit({
      action: "category",
      productIds: [readyProductId],
      categoryId: targetCategoryId,
      clearSizeGuideIfMismatch: false,
    });
    expect(move.commit.status).toBe(201);
    const [moved] = await database.db
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, readyProductId));
    expect(moved?.categoryId).toBe(targetCategoryId);
    await post("/api/v1/catalog/bulk-actions/undo", {
      batchId: move.commit.body.batchId,
    }).expect(201);
    const [back] = await database.db
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, readyProductId));
    expect(back?.categoryId).toBe(categoryId);
  });
});
