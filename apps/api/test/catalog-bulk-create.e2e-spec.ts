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
  catalogProductVariant,
} from "../src/catalog/catalog-schema.js";
import { inventoryStockBalance } from "../src/inventory/inventory-schema.js";

const origin = "http://localhost:3000";
const password = "lkfashionmart-bulk-e2e-password-123";

describe("catalog bulk create", () => {
  let app: NestExpressApplication;
  let database: DatabaseService;
  let staffCookie: string;
  let categoryId: string;
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const designCode = `BULK${suffix}`;

  async function createAccount(name: string) {
    const email = `${name}-${suffix.toLowerCase()}@bulk-e2e.example`;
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

  function manifest() {
    return {
      categoryId,
      audience: "kids",
      priceBdt: 250,
      stockPerVariant: 100,
      sizes: ["3-4 Years", "4-5 Years"],
      titleTemplate: "{design} Baby Boys Set - {colour}",
      descriptionTemplate: "Boys set with {design} print in {colour}.",
      altTemplate: "LKFM {design} baby boys set {colour} Bangladesh",
      designs: [{ code: designCode, name: `Bulk Test ${suffix}` }],
      cells: [
        {
          designCode,
          colourCode: "white",
          imageFilename: "bulk-white.png",
        },
        {
          designCode,
          colourCode: "black",
          imageFilename: "bulk-black.png",
        },
      ],
    };
  }

  function post(path: string, body: unknown) {
    return request(app.getHttpServer())
      .post(path)
      .set("Cookie", staffCookie)
      .set("Origin", origin)
      .send(body as object);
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

    const owner = await createAccount("bulk-owner");
    const staff = await createAccount("bulk-staff");
    staffCookie = staff.cookie;
    const access = app.get(AccessService);
    await access.bootstrapSuperadmin(owner.id, {
      reason: "Bulk create E2E test owner",
    });
    await access.changeRole(owner, staff.id, "staff", "grant", {
      reason: "Bulk create E2E operator",
    });

    const [category] = await database.db
      .insert(catalogCategory)
      .values({
        name: `Bulk Boys ${suffix}`,
        slug: `bulk-boys-${suffix.toLowerCase()}`,
      })
      .returning();
    if (!category) throw new Error("Could not create test category.");
    categoryId = category.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it("previews, commits drafts with stock, replays idempotently and undoes", async () => {
    const preview = await post(
      "/api/v1/catalog/bulk-create/preview",
      manifest(),
    ).expect(201);
    expect(preview.body.counts).toMatchObject({
      create: 2,
      skip: 0,
      conflict: 0,
      error: 0,
      variants: 4,
      totalUnits: 400,
    });
    expect(preview.body.items[0].slug).not.toContain("-v2");

    const commit = await post("/api/v1/catalog/bulk-create/commit", {
      ...manifest(),
      inputHash: preview.body.inputHash,
    }).expect(201);
    expect(commit.body.replayed).toBe(false);
    expect(commit.body.created).toHaveLength(2);

    const productIds = commit.body.created.map(
      (entry: { productId: string }) => entry.productId,
    );
    const products = await database.db
      .select()
      .from(catalogProduct)
      .where(inArray(catalogProduct.id, productIds));
    expect(products.every((product) => !product.isPublished)).toBe(true);
    expect(products.every((product) => product.designCode === designCode)).toBe(
      true,
    );

    const variants = await database.db
      .select()
      .from(catalogProductVariant)
      .where(inArray(catalogProductVariant.productId, productIds));
    expect(variants).toHaveLength(4);
    const balances = await database.db
      .select()
      .from(inventoryStockBalance)
      .where(
        inArray(
          inventoryStockBalance.variantId,
          variants.map((variant) => variant.id),
        ),
      );
    expect(balances.every((balance) => balance.quantityOnHand === 100)).toBe(
      true,
    );

    // Exact replay: same batch, zero new products, stock untouched.
    const replay = await post("/api/v1/catalog/bulk-create/commit", {
      ...manifest(),
      inputHash: preview.body.inputHash,
    }).expect(201);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.batchId).toBe(commit.body.batchId);
    const afterReplay = await database.db
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.designCode, designCode));
    expect(afterReplay).toHaveLength(2);

    // Fresh preview now skips both; a new commit creates nothing.
    const previewAgain = await post(
      "/api/v1/catalog/bulk-create/preview",
      manifest(),
    ).expect(201);
    expect(previewAgain.body.counts).toMatchObject({ create: 0, skip: 2 });

    // Publish is blocked until a ready image exists.
    const publish = await post("/api/v1/catalog/bulk-create/publish", {
      batchId: commit.body.batchId,
    }).expect(201);
    expect(publish.body.published).toBe(0);
    expect(publish.body.failures).toHaveLength(2);

    const undo = await post("/api/v1/catalog/bulk-create/undo", {
      batchId: commit.body.batchId,
    }).expect(201);
    expect(undo.body.undone).toBe(2);
    const undoneVariants = await database.db
      .select()
      .from(catalogProductVariant)
      .where(inArray(catalogProductVariant.productId, productIds));
    expect(undoneVariants.every((variant) => !variant.isActive)).toBe(true);
  });

  it("rejects unknown colours and stale preview hashes", async () => {
    const bad = manifest();
    bad.cells = [
      { designCode, colourCode: "teal", imageFilename: "bulk-teal.png" },
    ];
    const preview = await post(
      "/api/v1/catalog/bulk-create/preview",
      bad,
    ).expect(201);
    expect(preview.body.errors.join(" ")).toContain("Unknown colour");

    await post("/api/v1/catalog/bulk-create/commit", {
      ...manifest(),
      inputHash: "0".repeat(64),
    }).expect(400);
  });
});
