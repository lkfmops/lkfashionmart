import { describe, it, expect } from "vitest";
import {
  AccessUserIdSchema,
  CustomerDirectoryIdSchema,
  CustomerOrdersQuerySchema,
  AuditEventQuerySchema,
  CatalogProductSchema,
  CatalogProductListQuerySchema,
  CatalogPublishedProductListQuerySchema,
  CatalogComboConfigurationInputSchema,
  CatalogCategoryCreateSchema,
  CatalogSizeGuideCreateSchema,
  DEFAULT_LIST_PAGE_SIZE,
  DEFAULT_PUBLIC_CATALOG_PAGE_SIZE,
  HealthCheckResponseSchema,
  ManagedCustomerSchema,
  OrderStatusUpdateInputSchema,
  MAX_LIST_PAGE_SIZE,
  MAX_PUBLIC_CATALOG_PAGE_SIZE,
  RoleSchema,
  DEFAULT_STOREFRONT_HEADER_NAVIGATION_CONFIG,
  PublicStorefrontSettingsSchema,
  StorefrontSettingsUpdateSchema,
  PermissionSchema,
  ReviewSubmitInputSchema,
} from "./index.js";
import {
  CatalogProductCreateSchema,
  CatalogProductUpdateSchema,
} from "./catalog/product-details.js";

describe("Contracts Schema Validation", () => {
  it("allows repeated fixed pieces and one-source flexible combos without duplicate flexible sources", () => {
    const productId = "00000000-0000-4000-8000-000000000101";
    const fixed = CatalogComboConfigurationInputSchema.safeParse({
      selectionMode: "fixed_combo",
      price: { amountBdt: 1500 },
      components: [
        { productId, fixedColor: "Black" },
        { productId, fixedColor: "White" },
      ],
    });
    expect(fixed.success).toBe(true);

    const oneSourceFlexible = CatalogComboConfigurationInputSchema.safeParse({
      selectionMode: "mix_sizes_and_colors",
      itemCount: 3,
      price: { amountBdt: 2100 },
      components: [{ productId, fixedColor: null }],
    });
    expect(oneSourceFlexible.success).toBe(true);

    const duplicateFlexibleSource =
      CatalogComboConfigurationInputSchema.safeParse({
        selectionMode: "mix_sizes_and_colors",
        itemCount: 3,
        price: { amountBdt: 2100 },
        components: [
          { productId, fixedColor: null },
          { productId, fixedColor: null },
        ],
      });
    expect(duplicateFlexibleSource.success).toBe(false);
  });

  it("accepts an optional reason when returning an Order to pending", () => {
    expect(
      OrderStatusUpdateInputSchema.safeParse({
        status: "pending",
        reason: "Customer asked for a callback",
      }).success,
    ).toBe(true);
    expect(
      OrderStatusUpdateInputSchema.safeParse({ status: "pending" }).success,
    ).toBe(true);
  });

  it("validates customer directory identities without treating contact data as identity", () => {
    const guestOrderId = "8e7dc350-bab6-4c36-8c77-42d2424b483f";
    expect(
      CustomerDirectoryIdSchema.safeParse(`guest_${guestOrderId}`).success,
    ).toBe(true);
    expect(
      CustomerDirectoryIdSchema.safeParse("guest_01712345678").success,
    ).toBe(false);
    expect(
      CustomerOrdersQuerySchema.safeParse({ limit: 20, offset: 0, search: "x" })
        .success,
    ).toBe(false);
    expect(
      ManagedCustomerSchema.safeParse({
        id: `guest_${guestOrderId}`,
        identityType: "guest_order",
        name: "Guest recipient",
        email: null,
        latestRecipientName: "Guest recipient",
        latestRecipientPhone: "+8801712345678",
        orderCount: 1,
        lastOrderAt: "2026-11-07T10:00:00.000Z",
        latestOrder: {
          id: guestOrderId,
          reference: "ORD-026-00001",
          status: "pending",
          createdAt: "2026-11-07T10:00:00.000Z",
        },
      }).success,
    ).toBe(true);
  });

  it("keeps public storefront settings safe and validates managed updates", () => {
    const publicSettings = {
      siteName: "LK Fashion Mart",
      brandColor: "#7b2220",
      backgroundColor: "#ffffff",
      seoTitle: "LK Fashion Mart | Everyday style",
      seoDescription: "Thoughtfully selected clothing for every day.",
      socialImageAlt: "LK Fashion Mart latest collection",
      announcementEnabled: true,
      announcementText: "A new season starts here",
      supportPhone: "+8801712345678",
      supportEmail: "support@example.com",
      businessAddress: "Dhaka, Bangladesh",
      logo: null,
      brandIcon: null,
      favicon: null,
      socialImage: null,
      socialLinks: {
        instagram: "https://instagram.com/lkfashionmart",
        facebook: null,
        tiktok: null,
        youtube: null,
        x: null,
        linkedin: null,
      },
      headerNavigation: [{ label: "Products", href: "/" }],
      footerDescription: "Thoughtful everyday clothing.",
      footerLinks: [{ label: "About", href: "/about" }],
      footerLinkGroups: {
        about: [{ label: "About", href: "/about" }],
        policies: [],
      },
      footerCategoryIds: [],
    };
    const editableSettings = {
      ...Object.fromEntries(
        Object.entries(publicSettings).filter(
          ([key]) =>
            key !== "logo" &&
            key !== "brandIcon" &&
            key !== "favicon" &&
            key !== "socialImage",
        ),
      ),
      headerNavigation: [...DEFAULT_STOREFRONT_HEADER_NAVIGATION_CONFIG],
    };
    expect(
      PublicStorefrontSettingsSchema.safeParse(publicSettings).success,
    ).toBe(true);
    expect(
      PublicStorefrontSettingsSchema.safeParse({
        ...publicSettings,
        updatedBy: "internal-user-id",
      }).success,
    ).toBe(false);
    expect(
      PublicStorefrontSettingsSchema.safeParse({
        ...publicSettings,
        backgroundColor: "var(--background)",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        backgroundColor: "fafafafa",
        expectedVersion: 1,
        reason: "Update the storefront appearance",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        expectedVersion: 1,
        reason: "Update the storefront announcement",
      }).success,
    ).toBe(true);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        announcementEnabled: true,
        announcementText: null,
        expectedVersion: 1,
        reason: "Update the storefront announcement",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        announcementCtaLabel: "Shop now",
        announcementCtaUrl: "/shop/categories/kids",
        announcementTheme: "burgundy",
        announcementMode: "marquee",
        announcementStartsAt: "2026-12-24T04:00:00.000Z",
        announcementEndsAt: "2026-12-31T18:00:00.000Z",
        expectedVersion: 1,
        reason: "Update the storefront announcement",
      }).success,
    ).toBe(true);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        announcementCtaLabel: "Shop now",
        announcementCtaUrl: null,
        expectedVersion: 1,
        reason: "Update the storefront announcement",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        announcementStartsAt: "2026-12-31T18:00:00.000Z",
        announcementEndsAt: "2026-12-24T04:00:00.000Z",
        expectedVersion: 1,
        reason: "Update the storefront announcement",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        seoTitle: "x".repeat(161),
        expectedVersion: 1,
        reason: "Update the storefront SEO defaults",
      }).success,
    ).toBe(false);
    expect(
      PublicStorefrontSettingsSchema.safeParse({
        ...publicSettings,
        brandIcon: {
          id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
          src: "/api/v1/storefront/assets/a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png",
          contentType: "image/png",
          width: 1024,
          height: 1024,
        },
      }).success,
    ).toBe(true);
    expect(
      PublicStorefrontSettingsSchema.safeParse({
        ...publicSettings,
        brandIcon: {
          id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
          src: "/api/v1/storefront/assets/a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png",
          contentType: "image/png",
          width: 1024,
          height: 1025,
        },
      }).success,
    ).toBe(false);
    expect(
      PublicStorefrontSettingsSchema.safeParse({
        ...publicSettings,
        socialImage: {
          id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
          src: "/api/v1/storefront/assets/a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.jpg",
          contentType: "image/jpeg",
          width: 1200,
          height: 630,
        },
      }).success,
    ).toBe(true);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        socialLinks: {
          ...publicSettings.socialLinks,
          instagram: "https://instagram.com.attacker.example/lkfashionmart",
        },
        expectedVersion: 1,
        reason: "Update the storefront profile",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        socialLinks: {
          ...publicSettings.socialLinks,
          instagram: "https://user:password@instagram.com/lkfashionmart",
        },
        expectedVersion: 1,
        reason: "Update the storefront profile",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        footerLinks: [
          { label: "Shipping", href: "https://shipping.example.com" },
        ],
        expectedVersion: 1,
        reason: "Update the storefront profile",
      }).success,
    ).toBe(true);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        footerLinks: [{ label: "External", href: "//attacker.example" }],
        expectedVersion: 1,
        reason: "Update the storefront profile",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        footerLinks: [{ label: "External", href: "javascript:alert(1)" }],
        expectedVersion: 1,
        reason: "Update the storefront profile",
      }).success,
    ).toBe(false);
    expect(
      StorefrontSettingsUpdateSchema.safeParse({
        ...editableSettings,
        supportPhone: "01712345678",
        expectedVersion: 1,
        reason: "Update the storefront announcement",
      }).success,
    ).toBe(false);
  });

  it("validates health check schema correctly", () => {
    const validHealth = {
      status: "ok",
      service: "lkfashionmart-api",
      timestamp: new Date().toISOString(),
      version: "0.0.1",
    };
    expect(HealthCheckResponseSchema.safeParse(validHealth).success).toBe(true);

    const invalidHealth = {
      status: "unknown",
    };
    expect(HealthCheckResponseSchema.safeParse(invalidHealth).success).toBe(
      false,
    );
  });

  it("validates public access contracts correctly", () => {
    expect(RoleSchema.safeParse("customer").success).toBe(true);
    expect(RoleSchema.safeParse("unknown").success).toBe(false);
    expect(AccessUserIdSchema.safeParse("user_123").success).toBe(true);
    expect(AccessUserIdSchema.safeParse("user/123").success).toBe(false);
  });

  it("validates the implemented catalog product contract", () => {
    const validProduct = {
      id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
      slug: "premium-leather-wallet",
      name: "Premium Leather Wallet",
      description: null,
      audience: "unisex",
      category: {
        id: "0cc175b9-c0f1-36a8-b1c3-99e269772661",
        name: "Accessories",
        slug: "accessories",
        parentId: null,
      },
      fit: null,
      fabricComposition: null,
      careInstructions: null,
      sizeGuideId: null,
      price: null,
      isPublished: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const parsed = CatalogProductSchema.safeParse(validProduct);
    expect(parsed.success).toBe(true);
    // Products recorded before GSM existed read back as unknown, not a guess.
    if (parsed.success) expect(parsed.data.fabricGsm).toBeNull();
  });

  it("accepts a measured fabric GSM and rejects empty or invalid values", () => {
    const base = {
      name: "LK Fashion Mart Cotton Tee",
      audience: "unisex",
      reason: "Add the product",
    };
    expect(
      CatalogProductCreateSchema.safeParse({ ...base, fabricGsm: 180 }).success,
    ).toBe(true);
    // Blank in admin is sent as null, which stays null.
    expect(
      CatalogProductCreateSchema.safeParse({ ...base, fabricGsm: null })
        .success,
    ).toBe(true);
    expect(
      CatalogProductUpdateSchema.safeParse({ fabricGsm: null }).success,
    ).toBe(true);
    for (const fabricGsm of [0, -180, 180.5]) {
      expect(
        CatalogProductCreateSchema.safeParse({ ...base, fabricGsm }).success,
      ).toBe(false);
    }
  });

  it("rejects duplicate variants and accepts SKU-only variants", () => {
    const product = {
      slug: "lkfashionmart-cotton-tee",
      name: "LK Fashion Mart Cotton Tee",
      audience: "unisex",
      categoryId: "0cc175b9-c0f1-36a8-b1c3-99e269772661",
      reason: "Add the product",
      variants: [
        {
          sku: "TEE-BLK-M",
          color: "Black",
          sizeLabel: "M",
          price: null,
        },
        {
          sku: "tee-blk-m",
          color: "black",
          sizeLabel: "m",
          price: null,
        },
      ],
    };
    expect(CatalogProductCreateSchema.safeParse(product).success).toBe(false);
    expect(
      CatalogProductCreateSchema.safeParse({
        ...product,
        variants: [
          {
            ...product.variants[0],
            price: { amountBdt: 1999 },
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("requires a whole-BDT price when a variant is priced", () => {
    const input = {
      slug: "lkfashionmart-priced-tee",
      name: "LK Fashion Mart Priced Tee",
      audience: "unisex",
      reason: "Add a priced variant",
      variants: [
        {
          sku: "AA-TEE-BLK-M",
          color: "Black",
          sizeLabel: "M",
          price: { amountBdt: 1999 },
        },
      ],
    };
    expect(CatalogProductCreateSchema.safeParse(input).success).toBe(true);
    expect(
      CatalogProductCreateSchema.safeParse({
        ...input,
        variants: [{ ...input.variants[0], price: { amountBdt: -1 } }],
      }).success,
    ).toBe(false);
    expect(
      CatalogProductCreateSchema.safeParse({
        ...input,
        variants: [{ ...input.variants[0], price: { amountBdt: 0 } }],
      }).success,
    ).toBe(true);
    expect(
      CatalogProductCreateSchema.safeParse({
        ...input,
        variants: [{ ...input.variants[0], price: { amountBdt: 1999.5 } }],
      }).success,
    ).toBe(false);
    expect(
      CatalogProductCreateSchema.safeParse({
        ...input,
        variants: [
          { ...input.variants[0], price: { amountBdt: 2_147_483_648 } },
        ],
      }).success,
    ).toBe(false);
  });

  it("allows staff to clear legacy apparel fields while unpublishing", () => {
    expect(
      CatalogProductUpdateSchema.safeParse({
        audience: null,
        categoryId: null,
        isPublished: false,
        reason: "Unpublish legacy item",
      }).success,
    ).toBe(true);
  });

  it("requires consistent, unique size guide rows", () => {
    const guide = {
      name: "Classic T-shirt",
      categoryId: "0cc175b9-c0f1-36a8-b1c3-99e269772661",
      fit: "Regular",
      measurementBasis: "garment",
      reason: "Create reusable guide",
      rows: [
        {
          sizeLabel: "M",
          measurements: [
            { key: "chest_width", value: "20.0" },
            { key: "body_length", value: "28.0" },
          ],
        },
        {
          sizeLabel: "L",
          measurements: [
            { key: "chest_width", value: "21.0" },
            { key: "body_length", value: "29.0" },
          ],
        },
      ],
    };
    expect(CatalogSizeGuideCreateSchema.safeParse(guide).success).toBe(true);
    expect(
      CatalogSizeGuideCreateSchema.safeParse({
        ...guide,
        rows: guide.rows.map((row) => ({
          ...row,
          measurements: row.measurements.map((measurement) => ({
            ...measurement,
            value: `${measurement.value}0`,
          })),
        })),
      }).success,
    ).toBe(false);
    expect(
      CatalogSizeGuideCreateSchema.safeParse({
        ...guide,
        rows: [guide.rows[0], { ...guide.rows[1], sizeLabel: " m " }],
      }).success,
    ).toBe(false);
    expect(
      CatalogSizeGuideCreateSchema.safeParse({
        ...guide,
        rows: [
          guide.rows[0],
          { ...guide.rows[1], measurements: [{ key: "waist", value: "30" }] },
        ],
      }).success,
    ).toBe(false);
  });

  it("uses one bounded page-size policy across list contracts", () => {
    expect(CatalogProductListQuerySchema.parse({})).toEqual({
      limit: DEFAULT_LIST_PAGE_SIZE,
      offset: 0,
    });
    expect(AuditEventQuerySchema.parse({}).limit).toBe(DEFAULT_LIST_PAGE_SIZE);
    expect(MAX_LIST_PAGE_SIZE).toBe(100);
    expect(
      CatalogProductListQuerySchema.safeParse({ limit: 101 }).success,
    ).toBe(false);
    expect(AuditEventQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
  });

  it("validates public catalog filters with a storefront-specific page size", () => {
    expect(CatalogPublishedProductListQuerySchema.parse({})).toEqual({
      limit: DEFAULT_PUBLIC_CATALOG_PAGE_SIZE,
      offset: 0,
    });
    expect(DEFAULT_PUBLIC_CATALOG_PAGE_SIZE).toBe(24);
    expect(MAX_PUBLIC_CATALOG_PAGE_SIZE).toBe(48);
    expect(
      CatalogPublishedProductListQuerySchema.parse({
        limit: "48",
        offset: "24",
        audience: "unisex",
        category: " t-shirts ",
        color: " Black ",
        size: " M ",
      }),
    ).toEqual({
      limit: 48,
      offset: 24,
      audience: "unisex",
      category: "t-shirts",
      color: ["Black"],
      size: ["M"],
    });
    expect(
      CatalogPublishedProductListQuerySchema.parse({ category: "" }),
    ).toMatchObject({ limit: 24, offset: 0 });
    expect(
      CatalogPublishedProductListQuerySchema.safeParse({ limit: 49 }).success,
    ).toBe(false);
    expect(
      CatalogPublishedProductListQuerySchema.safeParse({ audience: "all" })
        .success,
    ).toBe(false);
    expect(
      CatalogPublishedProductListQuerySchema.safeParse({ category: "   " })
        .success,
    ).toBe(false);
    expect(
      CatalogPublishedProductListQuerySchema.safeParse({
        category: "x".repeat(101),
      }).success,
    ).toBe(false);
    expect(
      CatalogPublishedProductListQuerySchema.safeParse({
        color: ["Black", "White"],
      }).success,
    ).toBe(true);
    expect(
      CatalogPublishedProductListQuerySchema.safeParse({ unexpected: "value" })
        .success,
    ).toBe(false);
  });

  it("validates managed category identities and slugs", () => {
    expect(
      CatalogCategoryCreateSchema.safeParse({
        name: "T-shirts",
        slug: "t-shirts",
        reason: "Create clothing category",
      }).success,
    ).toBe(true);
    expect(
      CatalogCategoryCreateSchema.safeParse({
        name: "T-shirts",
        slug: "T-shirts",
        reason: "Create clothing category",
      }).success,
    ).toBe(false);
    expect(
      CatalogCategoryCreateSchema.safeParse({
        name: "T-shirts",
        slug: "t-shirts",
        sortOrder: 10,
      }).success,
    ).toBe(false);
  });
  it("validates review submissions and the reviews permission", () => {
    expect(
      ReviewSubmitInputSchema.safeParse({
        rating: 5,
        comment: "Great fit",
        authorName: "Rahim",
      }).success,
    ).toBe(true);
    expect(
      ReviewSubmitInputSchema.safeParse({
        rating: 6,
        comment: "Great fit",
        authorName: "Rahim",
      }).success,
    ).toBe(false);
    expect(PermissionSchema.safeParse("reviews.manage").success).toBe(true);
  });
});
