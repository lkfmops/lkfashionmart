import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import {
  CatalogPublishedProductListQuerySchema,
  CatalogMediaAltTextUpdateInputSchema,
  CatalogMediaUploadInputSchema,
  MAX_CATALOG_MEDIA_UPLOAD_BYTES,
  CatalogSizeGuideCreateSchema,
  CatalogCategoryCreateSchema,
  CatalogCategoryManagementListQuerySchema,
  CatalogCategorySlugSuggestionQuerySchema,
  CatalogCategoryUpdateSchema,
  CATALOG_CATEGORY_SLUG_MAX_LENGTH,
  CATALOG_PRODUCT_SLUG_MAX_LENGTH,
  InventoryListQuerySchema,
  OrderListQuerySchema,
  CustomerDirectoryQuerySchema,
  CustomerOrdersQuerySchema,
  PathaoManagementBookingSummariesQuerySchema,
  PathaoManagementIssuesQuerySchema,
  CodCollectionEventInputSchema,
  CodCollectionEventListQuerySchema,
  CodCollectionStateSchema,
  AccessUserListQuerySchema,
  StorefrontBannerListQuerySchema,
  DEFAULT_LIST_PAGE_SIZE,
  DEFAULT_PUBLIC_STOREFRONT_HEADER_LINKS,
  MAX_LIST_OFFSET,
  MAX_LIST_PAGE_SIZE,
  getComboRegularPrice,
  summarizeCatalogCombo,
} from "@lkfashionmart/contracts";
import {
  productDescriptionFromText,
  productDescriptionText,
} from "@lkfashionmart/contracts/product-description";
import {
  CatalogProductCreateSchema,
  CatalogProductSlugSuggestionQuerySchema,
  CatalogProductUpdateSchema,
} from "@lkfashionmart/contracts/product-details";

/** As the API: a formatted description replaces the text, which becomes its plain text. */
function descriptionFields(body, current) {
  if (body.descriptionDocument !== undefined) {
    const text = body.descriptionDocument
      ? productDescriptionText(body.descriptionDocument)
      : "";
    return text
      ? { description: text, descriptionDocument: body.descriptionDocument }
      : { description: null, descriptionDocument: null };
  }
  if (body.description !== undefined) {
    return { description: body.description, descriptionDocument: null };
  }
  return {
    description: current?.description ?? null,
    descriptionDocument: current?.descriptionDocument ?? null,
  };
}

/** As the API: descriptions saved as text are converted on read. */
function withDescriptionDocument(product) {
  return {
    ...product,
    descriptionDocument:
      product.descriptionDocument ??
      (product.description
        ? productDescriptionFromText(product.description)
        : null),
  };
}

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 3181);
const products = [];
let gridProducts = null;
const productMedia = new Map();
const publicStorefrontSettings = {
  siteName: "LK Fashion Mart",
  brandShortName: "LKFM",
  brandTagline: "Your Style, Our Passion",
  openingHours: [
    {
      dayOfWeek: [
        "Saturday",
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
      ],
      opens: "10:00",
      closes: "21:00",
    },
  ],
  brandColor: "#9472b4",
  backgroundColor: "#ffffff",
  seoTitle: null,
  seoDescription: null,
  announcementEnabled: false,
  announcementText: null,
  announcementCtaLabel: null,
  announcementCtaUrl: null,
  announcementTheme: "black",
  announcementMode: "static",
  announcementStartsAt: null,
  announcementEndsAt: null,
  supportPhone: "+8801894948009",
  supportEmail: "lkfashionmart.official@gmail.com",
  businessAddress:
    "Zamzam Tower, Rupayan Town 2nd Gate, Bhuighar, Narayanganj 1421, Bangladesh",
  logo: null,
  brandIcon: null,
  favicon: null,
  socialImage: null,
  socialImageAlt: null,
  socialLinks: {
    instagram: "https://www.instagram.com/lkfashionmart",
    facebook: "https://www.facebook.com/lkfashionmart.official",
    tiktok: "https://www.tiktok.com/@lkfashionmart.official",
    youtube: "https://www.youtube.com/@lkfashionmart.official",
    x: null,
    linkedin: null,
  },
  headerNavigation: [...DEFAULT_PUBLIC_STOREFRONT_HEADER_LINKS],
  footerDescription:
    "Everyday clothing for Bangladesh, with cash on delivery nationwide.",
  footerLinks: [],
  footerLinkGroups: { about: [], policies: [] },
  footerCategoryIds: [],
  homepageCategoriesEnabled: false,
  homepageCategoryIds: [],
};
const clothingCategory = makeCategory("Clothing", "clothing");
const tshirtCategory = makeCategory(
  "T-shirts",
  "t-shirts",
  clothingCategory.id,
);
const sweatwearCategory = makeCategory("Sweatwear", "sweatwear");
const kidsCategory = makeCategory("Kids", "kids");
const categories = [
  clothingCategory,
  tshirtCategory,
  sweatwearCategory,
  kidsCategory,
];
const sizeGuides = Array.from({ length: 100 }, (_, index) =>
  makeGuide(
    {
      name:
        index === 0
          ? "Legacy guide beyond the first page"
          : `Historical guide ${index + 1}`,
      category: tshirtCategory,
      fit: index === 0 ? "Regular" : null,
      measurementBasis: "garment",
      rows: [
        {
          sizeLabel: index === 0 ? "S" : "M",
          measurements: [{ key: "chest_width", value: "19.7" }],
        },
      ],
    },
    new Date(Date.UTC(2020, 0, index + 1)).toISOString(),
  ),
);
const managedOrderCount = 73;
const managedOrderRecords = Array.from(
  { length: managedOrderCount },
  (_, index) => {
    const sequence = index + 1;
    const status = ["pending", "no_answer", "confirmed", "cancelled"][
      index % 4
    ];
    return {
      id: `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`,
      reference: `ORD-026-${String(sequence).padStart(5, "0")}`,
      customerName: "E2E Order Customer",
      customerPhone: "+8801712345678",
      deliveryZone: ["inside_dhaka", "suburban", "outside_dhaka"][index % 3],
      items: [
        {
          productName: "E2E Order Item",
          color: "Black",
          sizeLabel: "M",
          quantity: (index % 3) + 1,
        },
      ],
      status,
      fulfillmentStatus:
        status === "confirmed"
          ? "delivered"
          : status === "cancelled"
            ? "cancelled"
            : "not_started",
      collectionStatus: status === "confirmed" ? "collected" : "uncollected",
      codAmountDueBdt: 1000 + sequence,
      deliveryProvider: null,
      createdAt: new Date(
        Date.UTC(2026, 9, 1, 12, 0, 0) - index * 60_000,
      ).toISOString(),
    };
  },
);
const managedOrders = managedOrderRecords.map((order, index) => ({
  ...order,
  customerCompletedOrderCount: managedOrderRecords
    .slice(index)
    .filter(
      (candidate) =>
        candidate.status === "confirmed" &&
        candidate.fulfillmentStatus === "delivered" &&
        candidate.collectionStatus === "collected",
    ).length,
}));
const deliveredOrder = {
  id: "00000000-0000-4000-8000-000000009001",
  reference: "ORD-026-09001",
  currency: "BDT",
  status: "confirmed",
  paymentMethod: "cod",
  collectionStatus: "uncollected",
  collectedAmountBdt: null,
  fulfillmentStatus: "delivered",
  courierHandoff: null,
  lines: [
    {
      variantId: "00000000-0000-4000-8000-000000009002",
      comboGroupId: null,
      acceptedQuantity: 1,
      productName: "E2E Delivered Shirt",
      color: "Black",
      sizeLabel: "M",
      quantity: 1,
      unitPriceBdt: 1500,
      compareAtPriceBdt: null,
      grossAmountBdt: 1500,
    },
  ],
  merchandiseGrossBdt: 1500,
  manualDiscountBdt: 0,
  delivery: {
    tariffVersion: "E2E_TARIFF",
    effectiveFrom: "2026-01-01",
    zone: "inside_dhaka",
    grossAmountBdt: 120,
  },
  totalBdt: 1620,
  advancePaidBdt: 500,
  amountPayableBdt: 1620,
  codAmountDueBdt: 1120,
  comboGroups: [],
  channel: "website",
  utmSource: null,
  utmMedium: null,
  utmCampaign: null,
  cancellationReason: null,
  holdReasonCode: null,
  confirmedAt: null,
  cancelledAt: null,
  address: {
    recipientName: "E2E Delivered Customer",
    phone: "+8801712345678",
    geographyVersion: "E2E_GEOGRAPHY_V1",
    divisionId: "00000000-0000-4000-8000-000000000101",
    divisionName: "Dhaka",
    districtId: "00000000-0000-4000-8000-000000000102",
    districtName: "Dhaka District",
    upazilaId: null,
    upazilaName: null,
    doorstepDetails: "House 12, Road 5",
    street: null,
    house: null,
    postalCode: null,
    instructions: null,
  },
  createdAt: "2026-10-01T12:00:00.000Z",
  guestAccessExpiresAt: null,
  availableStatusActions: [],
  refundableBdt: 1620,
  exchangeableBdt: 1620,
  payments: [
    {
      id: "00000000-0000-4000-8000-000000009003",
      kind: "advance",
      amountBdt: 500,
      method: "bkash",
      reference: "9A7BCDE123",
      createdAt: "2026-10-01T12:00:00.000Z",
    },
  ],
  updatedAt: "2026-10-03T12:00:00.000Z",
};
const managedUsers = [
  {
    id: "e2e-staff-user",
    name: "E2E Staff User",
    email: "staff@example.test",
    emailVerified: true,
    createdAt: "2026-09-01T12:00:00.000Z",
    roles: ["staff"],
  },
];
const managedCustomers = [
  {
    id: "account_e2e-customer",
    identityType: "account",
    name: "E2E Returning Customer",
    email: "customer@example.test",
    latestRecipientName: "E2E Recipient",
    latestRecipientPhone: "+8801712345678",
    orderCount: 2,
    lastOrderAt: "2026-10-01T12:00:00.000Z",
    latestOrder: {
      id: managedOrders[0].id,
      reference: managedOrders[0].reference,
      status: managedOrders[0].status,
      createdAt: managedOrders[0].createdAt,
    },
  },
  {
    id: "guest_00000000-0000-4000-8000-000000000073",
    identityType: "guest_order",
    name: "E2E Guest Customer",
    email: null,
    latestRecipientName: "E2E Guest Customer",
    latestRecipientPhone: "+8801712345679",
    orderCount: 1,
    lastOrderAt: "2026-10-01T11:00:00.000Z",
    latestOrder: {
      id: managedOrders[1].id,
      reference: managedOrders[1].reference,
      status: managedOrders[1].status,
      createdAt: managedOrders[1].createdAt,
    },
  },
];
const managedStorefrontBanners = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    name: "E2E homepage banner",
    placement: "home_hero",
    active: false,
    desktop: null,
    mobile: null,
    altText: "",
    href: null,
    version: 1,
    createdAt: "2026-10-01T12:00:00.000Z",
    updatedAt: null,
  },
];
const codCollectionEvents = [];
const managedDeliveryIssues = [
  {
    id: "00000000-0000-4000-8000-000000000201",
    orderId: null,
    orderReference: null,
    consignmentId: null,
    merchantOrderId: null,
    storeId: null,
    event: "shipment_created",
    providerStatus: null,
    status: "unmatched",
    errorCode: null,
    occurredAt: "2026-10-01T12:00:00.000Z",
  },
];
const managedRoleCatalog = [
  {
    role: "admin",
    permissions: [
      "access.read_self",
      "access.read",
      "access.manage",
      "audit.read",
      "catalog.manage",
      "catalog.categories.manage",
      "inventory.manage",
      "orders.manage",
      "delivery.tariff.manage",
      "storefront.settings.manage",
    ],
  },
  {
    role: "staff",
    permissions: [
      "access.read_self",
      "catalog.manage",
      "inventory.manage",
      "orders.manage",
    ],
  },
  { role: "moderator", permissions: ["access.read_self", "audit.read"] },
  {
    role: "superadmin",
    permissions: [
      "access.read_self",
      "access.read",
      "access.manage",
      "audit.read",
      "catalog.manage",
      "catalog.categories.manage",
      "inventory.manage",
      "orders.manage",
      "delivery.tariff.manage",
      "storefront.settings.manage",
    ],
  },
];
const managedInventory = [
  {
    id: "6bc2deaf-5b52-4c6d-8a15-000000000001",
    sku: "AA-TEE-BLK-S",
    productName: "LK Fashion Mart Classic Tee",
    color: "Black",
    sizeLabel: "S",
    isActive: true,
    quantityOnHand: 24,
    quantityReserved: 3,
    quantityAvailable: 21,
    stockUpdatedAt: "2026-10-01T12:00:00.000Z",
  },
  {
    id: "6bc2deaf-5b52-4c6d-8a15-000000000002",
    sku: "AA-TEE-BLK-M",
    productName: "LK Fashion Mart Classic Tee",
    color: "Black",
    sizeLabel: "M",
    isActive: true,
    quantityOnHand: 18,
    quantityReserved: 2,
    quantityAvailable: 16,
    stockUpdatedAt: "2026-10-02T12:00:00.000Z",
  },
  {
    id: "6bc2deaf-5b52-4c6d-8a15-000000000003",
    sku: "AA-HOODIE-GRY-M",
    productName: "LK Fashion Mart Essential Hoodie",
    color: "Grey",
    sizeLabel: "M",
    isActive: true,
    quantityOnHand: 0,
    quantityReserved: 0,
    quantityAvailable: 0,
    stockUpdatedAt: null,
  },
];
const mediaFixtureId = "a2c3f2f8-1a15-4c64-a1cb-902b30443dc2";
const mediaFixtureBytes = Buffer.from(
  "UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAdQjyIXpf+BiOh/AAA=",
  "base64",
);
const mediaFixtureSha256 = createHash("sha256")
  .update(mediaFixtureBytes)
  .digest("hex");
const mediaFixturePath = `/api/v1/catalog/media/${mediaFixtureId}/detail/${mediaFixtureSha256}.webp`;
const mediaFixtureCardPath = mediaFixturePath.replace("/detail/", "/card/");
const mediaFixtureProduct = {
  id: "6bdb0de0-08da-497d-8c95-173875a9eaa5",
  slug: "media-e2e-fixture",
  name: "Media E2E fixture",
  description: "A storefront image delivery fixture.",
  audience: "unisex",
  category: null,
  fit: null,
  fabricComposition: null,
  fabricGsm: null,
  careInstructions: null,
  sizeGuideId: null,
  price: null,
  inStock: false,
  isPublished: true,
  createdAt: "2026-10-07T00:00:00.000Z",
  updatedAt: "2026-10-07T00:00:00.000Z",
  images: [
    {
      id: mediaFixtureId,
      variantId: null,
      altText: "A one-pixel product image used to verify media delivery.",
      card: {
        src: mediaFixtureCardPath,
        width: 1,
        height: 1,
      },
      detail: { src: mediaFixturePath, width: 1, height: 1 },
    },
    {
      id: "b3d4f309-2b26-5d75-b2c3-a2d9db5e4ed3",
      variantId: null,
      altText: "Secondary media fixture",
      card: {
        src: mediaFixtureCardPath,
        width: 1,
        height: 1,
      },
      detail: { src: mediaFixturePath, width: 1, height: 1 },
    },
  ],
  variants: [],
  sizeGuide: null,
};

const singleFixtureProduct = {
  id: "00000000-0000-4000-8000-0000000003a1",
  productType: "single",
  slug: "e2e-single-tee",
  name: "E2E Single Tee",
  description: "A single product fixture with a measured fabric weight.",
  audience: "unisex",
  category: null,
  fit: null,
  fabricComposition: "100% cotton",
  fabricGsm: 180,
  careInstructions: null,
  sizeGuideId: null,
  price: { amountBdt: 500 },
  compareAtPrice: null,
  inStock: true,
  isPublished: true,
  createdAt: "2026-11-18T00:00:00.000Z",
  updatedAt: "2026-11-18T00:00:00.000Z",
  images: mediaFixtureProduct.images,
  variants: [
    {
      id: "00000000-0000-4000-8000-0000000003a2",
      sku: "E2E-TEE-BLK-M",
      color: "Black",
      sizeLabel: "M",
      price: { amountBdt: 500 },
      compareAtPrice: null,
      inStock: true,
      availableQuantity: 5,
    },
  ],
  sizeGuide: null,
  combo: null,
};

const comboFixtureProduct = {
  id: "00000000-0000-4000-8000-000000000303",
  productType: "combo",
  slug: "e2e-combo",
  name: "E2E Color and Size Combo",
  description:
    "A combo fixture for storefront option preservation.\n\n**Product Details**\n- Fabric: **Cotton**\n- Sizes: M, L\n\n<b>Shown as text</b>",
  audience: "unisex",
  category: null,
  fit: null,
  fabricComposition: null,
  fabricGsm: null,
  careInstructions: null,
  sizeGuideId: null,
  price: { amountBdt: 2000 },
  compareAtPrice: null,
  inStock: true,
  isPublished: true,
  createdAt: "2026-11-18T00:00:00.000Z",
  updatedAt: "2026-11-18T00:00:00.000Z",
  images: [],
  variants: [],
  sizeGuide: null,
  combo: {
    selectionMode: "mix_sizes_and_colors",
    price: { amountBdt: 2000 },
    compareAtPrice: null,
    itemCount: 2,
    revision: 1,
    // Like the live catalog, each color is stored as its own product.
    components: [
      {
        id: "00000000-0000-4000-8000-000000000301",
        productId: "00000000-0000-4000-8000-000000000311",
        productName: "Full Zip Jacket - Navy",
        fixedColor: null,
        thumbnails: [
          {
            color: null,
            altText: "Full Zip Jacket - Navy product image",
            card: {
              src: `/api/v1/catalog/media/00000000-0000-4000-8000-000000000301/card/${mediaFixtureSha256}.webp`,
              width: 1,
              height: 1,
            },
          },
        ],
        variants: [
          {
            variantId: "00000000-0000-4000-8000-000000000311",
            color: "Navy",
            sizeLabel: "M",
            price: { amountBdt: 1400 },
            compareAtPrice: { amountBdt: 2200 },
            inStock: true,
            availableQuantity: 3,
          },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000305",
        productId: "00000000-0000-4000-8000-000000000312",
        productName: "Full Zip Jacket - Red",
        fixedColor: null,
        thumbnails: [
          {
            color: null,
            altText: "Full Zip Jacket - Red product image",
            card: {
              src: `/api/v1/catalog/media/00000000-0000-4000-8000-000000000305/card/${mediaFixtureSha256}.webp`,
              width: 1,
              height: 1,
            },
          },
        ],
        variants: [
          {
            variantId: "00000000-0000-4000-8000-000000000312",
            color: "Red",
            sizeLabel: "L",
            price: { amountBdt: 1400 },
            compareAtPrice: { amountBdt: 2200 },
            inStock: true,
            availableQuantity: 3,
          },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000306",
        productId: "00000000-0000-4000-8000-000000000321",
        productName: "Half Zip Jacket - Black",
        fixedColor: null,
        thumbnails: [
          {
            color: null,
            altText: "Half Zip Jacket - Black product image",
            card: {
              src: `/api/v1/catalog/media/00000000-0000-4000-8000-000000000306/card/${mediaFixtureSha256}.webp`,
              width: 1,
              height: 1,
            },
          },
        ],
        variants: [
          {
            variantId: "00000000-0000-4000-8000-000000000321",
            color: "Black",
            sizeLabel: "M",
            price: { amountBdt: 1300 },
            compareAtPrice: { amountBdt: 2100 },
            inStock: true,
            availableQuantity: 3,
          },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000302",
        productId: "00000000-0000-4000-8000-000000000322",
        productName: "Half Zip Jacket - Olive",
        fixedColor: null,
        thumbnails: [
          {
            color: null,
            altText: "Half Zip Jacket - Olive product image",
            card: {
              src: `/api/v1/catalog/media/00000000-0000-4000-8000-000000000302/card/${mediaFixtureSha256}.webp`,
              width: 1,
              height: 1,
            },
          },
        ],
        variants: [
          {
            variantId: "00000000-0000-4000-8000-000000000322",
            color: "Olive",
            sizeLabel: "L",
            price: { amountBdt: 1300 },
            compareAtPrice: { amountBdt: 2100 },
            inStock: true,
            availableQuantity: 3,
          },
        ],
      },
    ],
  },
};
comboFixtureProduct.compareAtPrice = getComboRegularPrice(
  comboFixtureProduct.combo,
);

// Production-cache regression fixture: a real managed product row (unlike
// the read-only PDP fixtures above) so the admin UI can unpublish it while
// the production server's 60s public data cache is warm. Seeded on demand
// via /__e2e/cache-product so other suites keep their expected catalog.
function seedCacheProduct() {
  if (products.some(({ slug }) => slug === "cache-e2e-tee")) return;
  products.push({
    ...singleFixtureProduct,
    id: "00000000-0000-4000-8000-0000000003b1",
    slug: "cache-e2e-tee",
    name: "Cache E2E Tee",
    editRevision: 1,
    images: [],
    variants: singleFixtureProduct.variants.map((variant) => ({
      id: "00000000-0000-4000-8000-0000000003b2",
      color: variant.color,
      sizeLabel: variant.sizeLabel,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice,
      sku: "CACHE-TEE-BLK-M",
      isActive: true,
    })),
  });
}

/** Three similarly named combos that differ only in their configuration. */
function gridComboFixtures() {
  let nextId = 0;
  const id = () =>
    `00000000-0000-4000-a000-${String(++nextId).padStart(12, "0")}`;
  const option = (color, inStock = true, sizeLabel = "M") => ({
    variantId: id(),
    color,
    sizeLabel,
    price: { amountBdt: 700 },
    compareAtPrice: null,
    inStock,
    availableQuantity: inStock ? 5 : 0,
  });
  const component = (productName, fixedColor, variants) => ({
    id: id(),
    productId: id(),
    productName,
    fixedColor,
    variants,
  });
  const combos = [
    {
      selectionMode: "fixed_combo",
      itemCount: 3,
      components: [
        // XXL exists on every component but is sold out, so no complete
        // fixed set is buyable at XXL; only M is.
        component("Classic Polo", "Navy", [
          option("Navy"),
          option("Navy", false, "XXL"),
        ]),
        component("Classic Polo", "Black", [
          option("Black"),
          option("Black", false, "XXL"),
        ]),
        component("Classic Polo", "White", [
          option("White"),
          option("White", false, "XXL"),
        ]),
      ],
    },
    {
      selectionMode: "mix_colors_one_size",
      itemCount: 2,
      components: [
        component("Classic Polo", null, [
          option("White"),
          option("Maroon"),
          option("Olive", false),
        ]),
      ],
    },
    {
      selectionMode: "mix_sizes_and_colors",
      itemCount: 4,
      components: [
        component("Classic Polo", null, [
          option("Navy"),
          option("Black", true, "L"),
          option("White"),
          option("Maroon"),
          option("Grey", true, "XL"),
        ]),
      ],
    },
  ];
  return combos.map((combo, index) => ({
    ...comboFixtureProduct,
    id: id(),
    slug: `classic-polo-combo-${index + 1}`,
    name: `Classic Polo Combo ${index + 1}`,
    category: categoryReference(tshirtCategory),
    createdAt: `2026-11-0${index + 1}T00:00:00.000Z`,
    combo: {
      price: { amountBdt: 1800 },
      compareAtPrice: null,
      revision: 1,
      ...combo,
    },
  }));
}
let storefrontCart = {
  schemaVersion: 1,
  currency: "BDT",
  revision: 0,
  lines: [],
  combos: [],
};

function send(response, status, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json",
    ...headers,
  });
  response.end(JSON.stringify(body));
}

function productEditEtag(product) {
  return `"catalog-product:${product.id}:r${product.editRevision}"`;
}

function categoryEditEtag(category) {
  return `"catalog-category:${category.id}:r${category.editRevision}"`;
}

function sizeGuideEditEtag(guide) {
  return `"catalog-size-guide:${guide.id}:r${guide.editRevision}"`;
}

function roleFromCookie(cookie = "") {
  const token = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("lkfashionmart-e2e-role="));
  return token?.slice("lkfashionmart-e2e-role=".length) ?? null;
}

function requireStaff(request, response) {
  const role = roleFromCookie(request.headers.cookie);
  if (["staff", "admin", "superadmin"].includes(role)) return true;
  send(response, role ? 403 : 401, {
    statusCode: role ? 403 : 401,
    message: role ? "Forbidden" : "Unauthorized",
  });
  return false;
}

function requireCategoryAdmin(request, response) {
  const role = roleFromCookie(request.headers.cookie);
  if (role === "admin" || role === "superadmin") return true;
  send(response, role ? 403 : 401, {
    statusCode: role ? 403 : 401,
    message: role ? "Forbidden" : "Unauthorized",
  });
  return false;
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

async function readRawBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function parseMultipartBody(request, body) {
  const contentType = request.headers["content-type"] ?? "";
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2]?.trim();
  if (!boundary) return null;

  const fields = {};
  let file = null;
  for (const part of body.toString("latin1").split(`--${boundary}`)) {
    const separator = part.indexOf("\r\n\r\n");
    if (separator < 0) continue;
    const headers = part.slice(0, separator);
    let value = part.slice(separator + 4);
    if (value.endsWith("\r\n")) value = value.slice(0, -2);
    const name = /(?:^|;)\s*name="([^"]+)"/i.exec(headers)?.[1];
    if (!name) continue;
    const filename = /(?:^|;)\s*filename="([^"]*)"/i.exec(headers)?.[1];
    if (filename !== undefined) {
      file = {
        name: filename,
        contentType:
          /\r\ncontent-type:\s*([^\r\n]+)/i.exec(headers)?.[1]?.trim() ??
          "application/octet-stream",
        sizeBytes: Buffer.byteLength(value, "latin1"),
      };
    } else {
      fields[name] = Buffer.from(value, "latin1").toString("utf8");
    }
  }
  return { fields, file };
}

const heldApiPaths = new Set();
const heldApiWaiters = new Map();

function holdApiResponse(path) {
  if (!heldApiPaths.has(path)) return Promise.resolve();
  return new Promise((resolve) => {
    const waiters = heldApiWaiters.get(path) ?? [];
    waiters.push(resolve);
    heldApiWaiters.set(path, waiters);
  });
}

function releaseApiResponse(path) {
  heldApiPaths.delete(path);
  for (const resolve of heldApiWaiters.get(path) ?? []) resolve();
  heldApiWaiters.delete(path);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${host}:${port}`);
  const method = request.method ?? "GET";
  if (url.pathname === "/__e2e/cache-product" && method === "POST") {
    seedCacheProduct();
    send(response, 200, { slug: "cache-e2e-tee" });
    return;
  }
  if (url.pathname === "/__e2e/product-grid" && method === "PATCH") {
    // Unpublishes one product between page requests.
    const slug = url.searchParams.get("remove");
    gridProducts = gridProducts.filter((product) => product.slug !== slug);
    send(response, 200, { count: gridProducts.length });
    return;
  }
  if (url.pathname === "/__e2e/product-grid") {
    gridProducts =
      method === "PUT"
        ? Array.from({ length: 23 }, (_, index) => {
            const product = { ...mediaFixtureProduct };
            delete product.sizeGuide;
            // ?images=2 gives every card a main and a hover image with its own
            // media id, so a test can fail either one by URL.
            const imageCount = Number(url.searchParams.get("images") ?? 0);
            const images = Array.from({ length: imageCount }, (_, image) => {
              const mediaId = `00000000-0000-4000-9000-${String(index * 10 + image + 1).padStart(12, "0")}`;
              return {
                id: mediaId,
                variantId: null,
                altText: `Grid Tee ${index + 1} image ${image + 1}`,
                card: {
                  src: `/api/v1/catalog/media/${mediaId}/card/${mediaFixtureSha256}.webp`,
                  width: 1,
                  height: 1,
                },
                detail: {
                  src: `/api/v1/catalog/media/${mediaId}/detail/${mediaFixtureSha256}.webp`,
                  width: 1,
                  height: 1,
                },
              };
            });
            return {
              ...product,
              id: randomUUID(),
              images,
              // ?kids=1 makes every third tee a kids product.
              audience:
                url.searchParams.get("kids") === "1" && index % 3 === 0
                  ? "kids"
                  : product.audience,
              name: `Grid Tee ${index + 1}`,
              slug: `grid-tee-${index + 1}`,
              category: categoryReference(tshirtCategory),
              variants: [
                {
                  isActive: true,
                  sku: `GRID-TEE-${index + 1}-M`,
                  color: "Blue",
                  sizeLabel: "M",
                  price: { amountBdt: 500 },
                  // ?soldoutKids=1 sells out every kids tee.
                  inStock: !(
                    url.searchParams.get("soldoutKids") === "1" &&
                    url.searchParams.get("kids") === "1" &&
                    index % 3 === 0
                  ),
                },
              ],
            };
          })
        : null;
    // ?combos=1 adds three similar combos, one per selection mode.
    if (gridProducts && url.searchParams.get("combos") === "1") {
      gridProducts.push(...gridComboFixtures());
    }
    send(response, 200, { count: gridProducts?.length ?? 0 });
    return;
  }
  if (url.pathname === "/__e2e/response-gate" && method === "POST") {
    const body = await readBody(request);
    if (
      !body ||
      typeof body.path !== "string" ||
      !body.path.startsWith("/api/") ||
      !["hold", "release"].includes(body.action)
    ) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid response gate",
      });
      return;
    }
    if (body.action === "hold") heldApiPaths.add(body.path);
    else releaseApiResponse(body.path);
    send(response, 200, { status: body.action });
    return;
  }
  await holdApiResponse(url.pathname);
  if (url.pathname === "/api/health/ready") {
    send(response, 200, { status: "ok", database: "ok", redis: "ok" });
    return;
  }
  if (url.pathname === "/api/v1/delivery" && method === "GET") {
    send(response, 200, {
      zones: [
        {
          zone: "inside_dhaka",
          feeBdt: 80,
          estimate: { minDays: 1, maxDays: 2 },
        },
        { zone: "suburban", feeBdt: 100, estimate: null },
        {
          zone: "outside_dhaka",
          feeBdt: 120,
          estimate: { minDays: 2, maxDays: 3 },
        },
      ],
    });
    return;
  }
  if (url.pathname === "/api/v1/storefront/settings" && method === "GET") {
    send(response, 200, publicStorefrontSettings);
    return;
  }
  if (url.pathname === "/api/auth/get-session") {
    send(response, 200, null);
    return;
  }
  if (url.pathname === "/api/v1/cart" && method === "GET") {
    send(response, 200, storefrontCart);
    return;
  }
  if (url.pathname === "/api/v1/cart" && method === "DELETE") {
    storefrontCart = {
      schemaVersion: 1,
      currency: "BDT",
      revision: storefrontCart.revision + 1,
      lines: [],
      combos: [],
    };
    send(response, 200, storefrontCart);
    return;
  }
  if (url.pathname === "/api/v1/cart/combos" && method === "POST") {
    const body = await readBody(request);
    const requested = Array.isArray(body?.selections) ? body.selections : [];
    const selections = requested.map((selection) => {
      const component = comboFixtureProduct.combo.components.find(
        (candidate) => candidate.id === selection.componentId,
      );
      const variant = component?.variants.find(
        (candidate) => candidate.variantId === selection.variantId,
      );
      return variant
        ? {
            componentId: component.id,
            variantId: variant.variantId,
            productName: component.productName,
            color: variant.color,
            sizeLabel: variant.sizeLabel,
            unitPriceBdt: variant.price.amountBdt,
            compareAtPriceBdt: variant.compareAtPrice.amountBdt,
          }
        : null;
    });
    if (
      body?.productId !== comboFixtureProduct.id ||
      body?.revision !== storefrontCart.revision ||
      body?.comboRevision !== comboFixtureProduct.combo.revision ||
      selections.length !== comboFixtureProduct.combo.itemCount ||
      selections.some((selection) => selection === null)
    ) {
      send(response, 409, {
        statusCode: 409,
        message: "The combo selection changed.",
        errorCode: "CART_REVISION_CONFLICT",
      });
      return;
    }
    storefrontCart = {
      ...storefrontCart,
      revision: storefrontCart.revision + 1,
      combos: [
        {
          lineId: "00000000-0000-4000-8000-000000000304",
          productId: comboFixtureProduct.id,
          comboRevision: comboFixtureProduct.combo.revision,
          quantity: body.quantity,
          slug: comboFixtureProduct.slug,
          name: comboFixtureProduct.name,
          unitPriceBdt: comboFixtureProduct.combo.price.amountBdt,
          selections,
          availability: "available",
        },
      ],
    };
    send(response, 201, storefrontCart);
    return;
  }
  if (url.pathname === "/api/v1/access/me" && method === "GET") {
    const requestedRole = roleFromCookie(request.headers.cookie);
    if (!requestedRole) {
      send(response, 401, { statusCode: 401, message: "Unauthorized" });
      return;
    }

    const role = requestedRole;
    const permissions = ["access.read_self"];
    if (["staff", "admin", "superadmin"].includes(role)) {
      permissions.push("catalog.manage");
      permissions.push("orders.manage", "inventory.manage");
    }
    if (["admin", "superadmin"].includes(role)) {
      permissions.push("access.read", "access.manage", "audit.read");
      permissions.push("catalog.categories.manage");
      permissions.push("storefront.settings.manage");
    }
    send(response, 200, {
      userId: "lkfashionmart-e2e-user",
      roles: [role],
      permissions,
    });
    return;
  }

  if (url.pathname === "/api/v1/access/users" && method === "GET") {
    if (!requireCategoryAdmin(request, response)) return;
    const parsed = AccessUserListQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid user pagination query",
      });
      return;
    }
    const matchingUsers = parsed.data.search
      ? managedUsers.filter((user) =>
          [user.name, user.email]
            .join(" ")
            .toLowerCase()
            .includes(parsed.data.search.toLowerCase()),
        )
      : managedUsers;
    const users = matchingUsers.slice(
      parsed.data.offset,
      parsed.data.offset + parsed.data.limit,
    );
    const hasMore = parsed.data.offset + users.length < matchingUsers.length;
    send(response, 200, {
      users,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      hasMore,
      nextOffset: hasMore ? parsed.data.offset + users.length : null,
    });
    return;
  }

  if (url.pathname === "/api/v1/access/roles" && method === "GET") {
    if (!requireCategoryAdmin(request, response)) return;
    send(response, 200, managedRoleCatalog);
    return;
  }

  if (
    url.pathname === "/api/v1/customers/manage/accounts" &&
    method === "GET"
  ) {
    if (!requireStaff(request, response)) return;
    const search = url.searchParams.get("search")?.trim() ?? "";
    if (search.length < 2) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid manual order customer search",
      });
      return;
    }
    const rows = managedCustomers
      .filter(
        (customer) =>
          customer.identityType === "account" &&
          [customer.name, customer.email]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .startsWith(search.toLowerCase()),
      )
      .slice(0, 8)
      .map((customer) => ({
        id: customer.id.replace(/^account_/, ""),
        name: customer.name,
        email: customer.email,
      }));
    send(response, 200, { rows });
    return;
  }

  if (url.pathname === "/api/v1/customers/manage" && method === "GET") {
    if (!requireStaff(request, response)) return;
    const searches = url.searchParams.getAll("search");
    const parsed = CustomerDirectoryQuerySchema.safeParse({
      limit: url.searchParams.get("limit") ?? undefined,
      offset: url.searchParams.get("offset") ?? undefined,
      search: searches.length > 1 ? searches : searches[0],
    });
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid customer directory query",
      });
      return;
    }
    const matching = parsed.data.search
      ? managedCustomers.filter((customer) =>
          [
            customer.name,
            customer.email,
            customer.latestRecipientName,
            customer.latestRecipientPhone,
            customer.latestOrder.reference,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(parsed.data.search.toLowerCase()),
        )
      : managedCustomers;
    const rows = matching.slice(
      parsed.data.offset,
      parsed.data.offset + parsed.data.limit + 1,
    );
    const hasMore = rows.length > parsed.data.limit;
    const pageRows = rows.slice(0, parsed.data.limit);
    send(response, 200, {
      rows: pageRows,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      hasMore,
      nextOffset:
        hasMore && parsed.data.offset + parsed.data.limit <= MAX_LIST_OFFSET
          ? parsed.data.offset + parsed.data.limit
          : null,
    });
    return;
  }

  const customerOrdersMatch =
    /^\/api\/v1\/customers\/manage\/([^/]+)\/orders$/.exec(url.pathname);
  if (customerOrdersMatch && method === "GET") {
    if (!requireStaff(request, response)) return;
    const customerId = decodeURIComponent(customerOrdersMatch[1]);
    const parsed = CustomerOrdersQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid customer order history query",
      });
      return;
    }
    const customer = managedCustomers.find((row) => row.id === customerId);
    if (!customer) {
      send(response, 404, { statusCode: 404, message: "Not found" });
      return;
    }
    const matchingOrders = managedOrders
      .filter((order) =>
        customer.identityType === "account"
          ? order.id === managedOrders[0].id || order.id === managedOrders[2].id
          : order.id === customer.latestOrder.id,
      )
      .map((order) => ({
        id: order.id,
        reference: order.reference,
        status: order.status,
        fulfillmentStatus: order.fulfillmentStatus,
        totalBdt: order.codAmountDueBdt,
        createdAt: order.createdAt,
      }));
    const rows = matchingOrders.slice(
      parsed.data.offset,
      parsed.data.offset + parsed.data.limit + 1,
    );
    const hasMore = rows.length > parsed.data.limit;
    const pageRows = rows.slice(0, parsed.data.limit);
    send(response, 200, {
      rows: pageRows,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      hasMore,
      nextOffset:
        hasMore && parsed.data.offset + parsed.data.limit <= MAX_LIST_OFFSET
          ? parsed.data.offset + parsed.data.limit
          : null,
    });
    return;
  }

  if (
    url.pathname === "/api/v1/storefront/manage/banners" &&
    method === "GET"
  ) {
    if (!requireCategoryAdmin(request, response)) return;
    const parsed = StorefrontBannerListQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid banner pagination query",
      });
      return;
    }
    const matchingBanners = managedStorefrontBanners.filter((banner) => {
      if (
        parsed.data.status &&
        banner.active !== (parsed.data.status === "active")
      ) {
        return false;
      }
      return (
        !parsed.data.search ||
        [banner.name, banner.altText]
          .join(" ")
          .toLowerCase()
          .includes(parsed.data.search.toLowerCase())
      );
    });
    const banners = matchingBanners.slice(
      parsed.data.offset,
      parsed.data.offset + parsed.data.limit,
    );
    const hasMore =
      parsed.data.offset + banners.length < matchingBanners.length;
    send(response, 200, {
      banners,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      hasMore,
      nextOffset: hasMore ? parsed.data.offset + banners.length : null,
    });
    return;
  }

  if (
    url.pathname === "/api/v1/storefront/manage/banner-assets" &&
    method === "GET"
  ) {
    if (!requireCategoryAdmin(request, response)) return;
    send(response, 200, { assets: [], nextCursor: null });
    return;
  }

  if (url.pathname === "/api/v1/inventory/manage" && method === "GET") {
    if (!requireStaff(request, response)) return;
    const searches = url.searchParams.getAll("search");
    const parsed = InventoryListQuerySchema.safeParse({
      limit: url.searchParams.get("limit") ?? undefined,
      offset: url.searchParams.get("offset") ?? undefined,
      search: searches.length > 1 ? searches : searches[0],
    });
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid Inventory list query",
      });
      return;
    }
    const matching = parsed.data.search
      ? managedInventory.filter((variant) =>
          [variant.productName, variant.sku, variant.color, variant.sizeLabel]
            .join(" ")
            .toLowerCase()
            .includes(parsed.data.search.toLowerCase()),
        )
      : managedInventory;
    const rows = matching.slice(
      parsed.data.offset,
      parsed.data.offset + parsed.data.limit + 1,
    );
    const hasMore = rows.length > parsed.data.limit;
    const pageRows = rows.slice(0, parsed.data.limit);
    const candidateNextOffset = parsed.data.offset + pageRows.length;
    send(response, 200, {
      variants: pageRows,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      hasMore,
      nextOffset:
        hasMore && candidateNextOffset <= MAX_LIST_OFFSET
          ? candidateNextOffset
          : null,
    });
    return;
  }

  if (
    url.pathname === `/api/v1/orders/manage/${deliveredOrder.id}` &&
    method === "GET"
  ) {
    if (!requireStaff(request, response)) return;
    send(response, 200, deliveredOrder);
    return;
  }

  if (url.pathname === "/api/v1/orders/manage" && method === "GET") {
    if (!requireStaff(request, response)) return;
    const searches = url.searchParams.getAll("search");
    const parsed = OrderListQuerySchema.safeParse({
      limit: url.searchParams.get("limit") ?? undefined,
      offset: url.searchParams.get("offset") ?? undefined,
      search: searches.length > 1 ? searches : searches[0],
    });
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid Order list query",
      });
      return;
    }
    if (parsed.data.search === "ORD-026-99999") {
      send(response, 503, {
        statusCode: 503,
        message: "Synthetic Order list outage",
      });
      return;
    }
    const matching = parsed.data.search
      ? managedOrders.filter(({ reference }) =>
          reference.toLowerCase().includes(parsed.data.search.toLowerCase()),
        )
      : managedOrders;
    const rows = matching.slice(
      parsed.data.offset,
      parsed.data.offset + parsed.data.limit + 1,
    );
    const hasMore = rows.length > parsed.data.limit;
    const pageRows = rows.slice(0, parsed.data.limit);
    const candidateNextOffset = parsed.data.offset + pageRows.length;
    send(response, 200, {
      rows: pageRows,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      hasMore,
      nextOffset:
        hasMore && candidateNextOffset <= MAX_LIST_OFFSET
          ? candidateNextOffset
          : null,
    });
    return;
  }

  if (
    url.pathname === "/api/v1/delivery/pathao/manage/orders" &&
    method === "GET"
  ) {
    if (!requireStaff(request, response)) return;
    const parsed = PathaoManagementBookingSummariesQuerySchema.safeParse({
      orderIds: url.searchParams.get("orderIds") ?? undefined,
    });
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid Pathao order summary query",
      });
      return;
    }
    send(
      response,
      200,
      parsed.data.orderIds.map((orderId) => ({
        orderId,
        status: orderId.endsWith("000000000003") ? "booked" : null,
        trackingProgress: orderId.endsWith("000000000003") ? "delivered" : null,
        consignmentId: orderId.endsWith("000000000003")
          ? "E2E-PATHAO-DELIVERED"
          : null,
      })),
    );
    return;
  }

  if (
    url.pathname === "/api/v1/delivery/pathao/manage/issues" &&
    method === "GET"
  ) {
    if (!requireStaff(request, response)) return;
    const parsed = PathaoManagementIssuesQuerySchema.safeParse({
      limit: url.searchParams.get("limit") ?? undefined,
      offset: url.searchParams.get("offset") ?? undefined,
    });
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid Pathao issue pagination query",
      });
      return;
    }
    send(response, 200, {
      issues: managedDeliveryIssues.slice(
        parsed.data.offset,
        parsed.data.offset + parsed.data.limit,
      ),
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      hasMore:
        parsed.data.offset + parsed.data.limit < managedDeliveryIssues.length,
      nextOffset:
        parsed.data.offset + parsed.data.limit < managedDeliveryIssues.length
          ? parsed.data.offset + parsed.data.limit
          : null,
    });
    return;
  }

  if (
    url.pathname === "/api/v1/orders/manage/cod-collection/events" &&
    method === "GET"
  ) {
    if (!requireStaff(request, response)) return;
    const parsed = CodCollectionEventListQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid COD collection event query",
      });
      return;
    }
    const anchored = codCollectionEvents.filter(
      (event) =>
        (parsed.data.orderId === undefined ||
          event.orderId === parsed.data.orderId) &&
        (parsed.data.consignmentRef === undefined ||
          event.consignmentRef === parsed.data.consignmentRef),
    );
    const filtered = anchored.filter(
      (event) =>
        parsed.data.state === undefined || event.state === parsed.data.state,
    );
    const page = filtered.slice(
      parsed.data.offset,
      parsed.data.offset + parsed.data.limit + 1,
    );
    const hasMore = page.length > parsed.data.limit;
    send(response, 200, {
      events: hasMore ? page.slice(0, parsed.data.limit) : page,
      totals: CodCollectionStateSchema.options.map((state) => {
        const rows = anchored.filter((event) => event.state === state);
        return {
          state,
          eventCount: rows.length,
          totalAmountBdt: rows.reduce(
            (total, event) => total + event.amountBdt,
            0,
          ),
        };
      }),
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      hasMore,
      nextOffset: hasMore ? parsed.data.offset + parsed.data.limit : null,
    });
    return;
  }

  if (
    url.pathname === "/api/v1/orders/manage/cod-collection/events" &&
    method === "POST"
  ) {
    if (!requireStaff(request, response)) return;
    const parsed = CodCollectionEventInputSchema.safeParse(
      await readBody(request),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid COD collection event",
      });
      return;
    }
    const existing = codCollectionEvents.find(
      (event) => event.idempotencyKey === parsed.data.idempotencyKey,
    );
    if (existing) {
      const samePayload =
        existing.state === parsed.data.state &&
        existing.amountBdt === parsed.data.amountBdt &&
        existing.orderId === parsed.data.orderId &&
        existing.consignmentRef === parsed.data.consignmentRef &&
        Date.parse(existing.occurredAt) ===
          Date.parse(parsed.data.occurredAt) &&
        existing.note === parsed.data.note;
      if (!samePayload) {
        send(response, 409, {
          statusCode: 409,
          message:
            "This idempotency key was already used for a different COD collection event.",
          errorCode: "COD_COLLECTION_IDEMPOTENCY_CONFLICT",
        });
        return;
      }
      send(response, 201, { ...existing, replayed: true });
      return;
    }
    const recorded = {
      id: randomUUID(),
      state: parsed.data.state,
      amountBdt: parsed.data.amountBdt,
      orderId: parsed.data.orderId,
      orderReference: null,
      consignmentRef: parsed.data.consignmentRef,
      idempotencyKey: parsed.data.idempotencyKey,
      actorId: "e2e-staff",
      actorName: "E2E Staff",
      occurredAt: new Date(parsed.data.occurredAt).toISOString(),
      note: parsed.data.note,
      createdAt: new Date().toISOString(),
    };
    codCollectionEvents.unshift(recorded);
    send(response, 201, { ...recorded, replayed: false });
    return;
  }

  if (url.pathname === "/api/v1/catalog/categories" && method === "GET") {
    send(response, 200, {
      categories: refreshCategoryTree()
        .filter(({ isActive }) => isActive)
        .map(categoryOption),
    });
    return;
  }

  if (
    url.pathname === "/api/v1/catalog/categories/slug-suggestion" &&
    method === "GET"
  ) {
    if (!requireCategoryAdmin(request, response)) return;
    const parsed = CatalogCategorySlugSuggestionQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid category name",
      });
      return;
    }
    send(response, 200, {
      slug: availableSlug(
        parsed.data.name,
        categories.map(({ slug }) => slug),
        CATALOG_CATEGORY_SLUG_MAX_LENGTH,
        "category",
      ),
    });
    return;
  }

  if (
    url.pathname === "/api/v1/catalog/categories/manage" &&
    method === "GET"
  ) {
    if (!requireCategoryAdmin(request, response)) return;
    send(response, 200, { categories: refreshCategoryTree() });
    return;
  }

  if (
    url.pathname === "/api/v1/catalog/categories/manage/page" &&
    method === "GET"
  ) {
    if (!requireCategoryAdmin(request, response)) return;
    const parsed = CatalogCategoryManagementListQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid category pagination query",
      });
      return;
    }

    const { limit, offset, search, status, kind } = parsed.data;
    const normalizedSearch = search?.toLocaleLowerCase("en-US");
    const matchingCategories = refreshCategoryTree()
      .filter((category) => {
        if (status && category.isActive !== (status === "active")) {
          return false;
        }
        if (kind && category.isLeaf !== (kind === "leaf")) return false;
        return (
          !normalizedSearch ||
          [category.path, category.name, category.slug].some((value) =>
            value.toLocaleLowerCase("en-US").includes(normalizedSearch),
          )
        );
      })
      .sort(
        (left, right) =>
          left.path.localeCompare(right.path, "en-US") ||
          left.id.localeCompare(right.id),
      );
    const rows = matchingCategories.slice(offset, offset + limit + 1);
    const hasMore = rows.length > limit;
    const categoriesPage = rows.slice(0, limit);
    const candidateNextOffset = offset + categoriesPage.length;

    send(response, 200, {
      categories: categoriesPage,
      limit,
      offset,
      hasMore,
      nextOffset:
        hasMore && candidateNextOffset <= MAX_LIST_OFFSET
          ? candidateNextOffset
          : null,
    });
    return;
  }

  if (
    url.pathname === "/api/v1/catalog/categories/options/manage" &&
    method === "GET"
  ) {
    if (!requireStaff(request, response)) return;
    send(response, 200, { categories: refreshCategoryTree() });
    return;
  }

  if (url.pathname === "/api/v1/catalog/categories" && method === "POST") {
    if (!requireCategoryAdmin(request, response)) return;
    const parsed = CatalogCategoryCreateSchema.safeParse(
      await readBody(request),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid category input",
      });
      return;
    }
    const input = parsed.data;
    const slug =
      input.slug ??
      availableSlug(
        input.name,
        categories.map(({ slug: existingSlug }) => existingSlug),
        CATALOG_CATEGORY_SLUG_MAX_LENGTH,
        "category",
      );
    if (categories.some(({ slug: existingSlug }) => existingSlug === slug)) {
      send(response, 409, {
        statusCode: 409,
        message: "Category slug already in use.",
        errorCode: "CATALOG_CATEGORY_SLUG_TAKEN",
      });
      return;
    }
    if (
      input.parentId &&
      !categories.some(({ id, isActive }) => id === input.parentId && isActive)
    ) {
      send(response, 400, {
        statusCode: 400,
        message: "Parent category must be active.",
      });
      return;
    }
    const category = makeCategory(input.name, slug, input.parentId ?? null);
    categories.push(category);
    const managedCategory = refreshCategoryTree().find(
      ({ id }) => id === category.id,
    );
    send(
      response,
      201,
      managedCategory,
      managedCategory ? { ETag: categoryEditEtag(managedCategory) } : {},
    );
    return;
  }

  const categoryPath = url.pathname.match(
    /^\/api\/v1\/catalog\/categories\/([^/]+)$/,
  );
  if (categoryPath && method === "PATCH") {
    if (!requireCategoryAdmin(request, response)) return;
    const category = categories.find(({ id }) => id === categoryPath[1]);
    if (!category) {
      send(response, 404, { statusCode: 404, message: "Category not found" });
      return;
    }
    if (!request.headers["if-match"]) {
      send(response, 428, {
        statusCode: 428,
        message: "If-Match is required. Reload the category before saving.",
      });
      return;
    }
    if (request.headers["if-match"] !== categoryEditEtag(category)) {
      send(response, 412, {
        statusCode: 412,
        message:
          "This category changed after you opened it. Reload the latest version before saving.",
      });
      return;
    }
    const parsed = CatalogCategoryUpdateSchema.safeParse(
      await readBody(request),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid category input",
      });
      return;
    }
    const input = parsed.data;
    if (
      input.slug &&
      categories.some(
        ({ id, slug }) => id !== category.id && slug === input.slug,
      )
    ) {
      send(response, 409, {
        statusCode: 409,
        message: "Category slug already in use.",
        errorCode: "CATALOG_CATEGORY_SLUG_TAKEN",
      });
      return;
    }
    const parentId =
      input.parentId === undefined ? category.parentId : input.parentId;
    if (parentId) {
      const initialParent = categories.find(({ id }) => id === parentId);
      if (
        !initialParent ||
        (input.isActive !== false && !initialParent.isActive)
      ) {
        send(response, 400, {
          statusCode: 400,
          message: "Parent category must be active.",
        });
        return;
      }
      let parent = categories.find(({ id }) => id === parentId);
      const visited = new Set();
      while (parent) {
        if (parent.id === category.id || visited.has(parent.id)) {
          send(response, 400, {
            statusCode: 400,
            message: "A category cannot be its own ancestor.",
          });
          return;
        }
        visited.add(parent.id);
        parent = parent.parentId
          ? categories.find(({ id }) => id === parent.parentId)
          : null;
      }
    }
    if (category.isActive && input.isActive === false) {
      const referenced =
        products.some(
          ({ category: itemCategory }) => itemCategory?.id === category.id,
        ) ||
        sizeGuides.some(
          ({ category: guideCategory }) => guideCategory.id === category.id,
        ) ||
        categories.some(
          ({ parentId: childParentId, isActive }) =>
            childParentId === category.id && isActive,
        );
      if (referenced) {
        send(response, 409, {
          statusCode: 409,
          message:
            "Move its products, size guides, and active child categories before deactivating this category.",
        });
        return;
      }
    }
    const next = {
      name: input.name ?? category.name,
      slug: input.slug ?? category.slug,
      parentId,
      isActive: input.isActive ?? category.isActive,
    };
    const changed = Object.entries(next).some(
      ([key, value]) => category[key] !== value,
    );
    Object.assign(category, next, {
      ...(changed ? { editRevision: category.editRevision + 1 } : {}),
      updatedAt: changed ? new Date().toISOString() : category.updatedAt,
    });
    const managedCategory = refreshCategoryTree().find(
      ({ id }) => id === category.id,
    );
    send(
      response,
      200,
      managedCategory,
      managedCategory ? { ETag: categoryEditEtag(managedCategory) } : {},
    );
    return;
  }

  if (
    url.pathname === "/api/v1/catalog/size-guides/manage" &&
    method === "GET"
  ) {
    if (!requireStaff(request, response)) return;
    const matching = sizeGuides.filter((guide) => {
      const categoryId = url.searchParams.get("categoryId");
      const fit = url.searchParams.get("fit");
      return (
        (!categoryId || guide.category.id === categoryId) &&
        (!fit || normalize(guide.fit ?? "") === normalize(fit))
      );
    });
    sendPage(response, matching.map(sizeGuideSummary), url, "guides");
    return;
  }

  const managedGuidePath = url.pathname.match(
    /^\/api\/v1\/catalog\/size-guides\/manage\/([^/]+)$/,
  );
  if (managedGuidePath && method === "GET") {
    if (!requireStaff(request, response)) return;
    const guide = sizeGuides.find(({ id }) => id === managedGuidePath[1]);
    if (!guide) {
      send(response, 404, { statusCode: 404, message: "Size guide not found" });
      return;
    }
    send(response, 200, guide, { ETag: sizeGuideEditEtag(guide) });
    return;
  }

  if (url.pathname === "/api/v1/catalog/size-guides" && method === "POST") {
    if (!requireStaff(request, response)) return;
    const parsed = CatalogSizeGuideCreateSchema.safeParse(
      await readBody(request),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid size guide input",
      });
      return;
    }
    if (!isActiveCategory(parsed.data.categoryId)) {
      send(response, 400, {
        statusCode: 400,
        message: "Choose an active category.",
      });
      return;
    }
    const now = new Date().toISOString();
    const guide = makeGuide(parsed.data, now);
    sizeGuides.unshift(guide);
    send(response, 201, guide, { ETag: sizeGuideEditEtag(guide) });
    return;
  }

  const guidePath = url.pathname.match(
    /^\/api\/v1\/catalog\/size-guides\/([^/]+)$/,
  );
  if (guidePath && method === "PATCH") {
    if (!requireStaff(request, response)) return;
    const guide = sizeGuides.find(({ id }) => id === guidePath[1]);
    if (!guide) {
      send(response, 404, { statusCode: 404, message: "Size guide not found" });
      return;
    }
    if (!request.headers["if-match"]) {
      send(response, 428, {
        statusCode: 428,
        message: "If-Match is required. Reload the size guide before saving.",
      });
      return;
    }
    if (request.headers["if-match"] !== sizeGuideEditEtag(guide)) {
      send(response, 412, {
        statusCode: 412,
        message:
          "This size guide changed after you opened it. Reload the latest version before saving.",
      });
      return;
    }
    const parsed = CatalogSizeGuideCreateSchema.safeParse(
      await readBody(request),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid size guide input",
      });
      return;
    }
    const candidate = makeGuide(parsed.data, guide.createdAt);
    candidate.id = guide.id;
    candidate.updatedAt = new Date().toISOString();
    if (!isActiveCategory(parsed.data.categoryId)) {
      send(response, 400, {
        statusCode: 400,
        message: "Choose an active category.",
      });
      return;
    }
    if (
      products.some(
        (product) =>
          product.sizeGuideId === guide.id &&
          product.isPublished &&
          !isPublishable(
            product,
            product.variants,
            candidate,
            productMedia.get(product.id) ?? [],
          ),
      )
    ) {
      send(response, 400, {
        statusCode: 400,
        message: "Updated guide would invalidate a published product.",
      });
      return;
    }
    candidate.editRevision = guide.editRevision + 1;
    Object.assign(guide, candidate);
    send(response, 200, guide, { ETag: sizeGuideEditEtag(guide) });
    return;
  }

  if (url.pathname === "/api/v1/catalog/products/manage" && method === "GET") {
    if (!requireStaff(request, response)) return;
    sendProductPage(response, products, url);
    return;
  }

  if (url.pathname === "/api/v1/catalog/products/filters" && method === "GET") {
    const publishedProducts =
      gridProducts ?? products.filter(({ isPublished }) => isPublished);
    const purchasableVariants = publishedProducts.flatMap((product) =>
      product.variants.filter(
        ({ isActive, price }) => isActive && price !== null,
      ),
    );
    send(response, 200, {
      categories: publicCategoryFilters(publishedProducts),
      audiences: publicAudienceFilters(publishedProducts),
      productTypes: publicProductTypeFilters(publishedProducts),
      colors: uniqueFilterValues(purchasableVariants.map(({ color }) => color)),
      sizes: sortSizeValues(
        uniqueFilterValues(
          purchasableVariants.map(({ sizeLabel }) => sizeLabel),
        ),
      ),
      colorFacets: countedValueFacets(
        publishedProducts,
        (variant) => variant.color,
      ),
      sizeFacets: countedValueFacets(
        publishedProducts,
        (variant) => variant.sizeLabel,
      ),
      availability: availabilityFacet(publishedProducts),
      priceRange: getPublishedPriceRange(publishedProducts),
    });
    return;
  }

  if (
    url.pathname === "/api/v1/catalog/products/slug-suggestion" &&
    method === "GET"
  ) {
    if (!requireStaff(request, response)) return;
    const parsed = CatalogProductSlugSuggestionQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid product name",
      });
      return;
    }
    send(response, 200, {
      slug: availableSlug(
        parsed.data.name,
        products.map(({ slug }) => slug),
        CATALOG_PRODUCT_SLUG_MAX_LENGTH,
        "product",
      ),
    });
    return;
  }

  const managedProductPath = url.pathname.match(
    /^\/api\/v1\/catalog\/products\/manage\/([^/]+)$/,
  );
  if (managedProductPath && method === "GET") {
    if (!requireStaff(request, response)) return;
    const product = products.find(({ id }) => id === managedProductPath[1]);
    if (!product) {
      send(response, 404, { statusCode: 404, message: "Product not found" });
      return;
    }
    send(response, 200, productDetail(product, true), {
      ETag: productEditEtag(product),
      "Cache-Control": "no-store",
    });
    return;
  }

  const productMediaPath = url.pathname.match(
    /^\/api\/v1\/catalog\/products\/manage\/([^/]+)\/media(?:\/([^/]+)(\/preview)?)?$/,
  );
  if (productMediaPath) {
    if (!requireStaff(request, response)) return;
    const product = products.find(({ id }) => id === productMediaPath[1]);
    if (!product) {
      send(response, 404, { statusCode: 404, message: "Product not found." });
      return;
    }
    const media = productMedia.get(product.id) ?? [];
    const mediaId = productMediaPath[2];
    const preview = Boolean(productMediaPath[3]);

    if (method === "GET" && !mediaId) {
      send(response, 200, {
        media: media.filter(({ status }) => status !== "deleted"),
      });
      return;
    }
    if (method === "GET" && preview) {
      const item = media.find(({ id }) => id === mediaId);
      if (!item || item.status !== "ready") {
        send(response, 404, {
          statusCode: 404,
          message: "Catalog media preview not found.",
        });
        return;
      }
      response.writeHead(200, {
        "Content-Type": "image/webp",
        "Content-Length": String(mediaFixtureBytes.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(mediaFixtureBytes);
      return;
    }
    if (method === "PATCH" && mediaId && !preview) {
      const parsed = CatalogMediaAltTextUpdateInputSchema.safeParse(
        await readBody(request),
      );
      const item = media.find(({ id }) => id === mediaId);
      if (!item || item.status === "deleted") {
        send(response, 404, {
          statusCode: 404,
          message: "Catalog media not found.",
        });
        return;
      }
      if (!parsed.success) {
        send(response, 400, {
          statusCode: 400,
          message: "Invalid alt text update.",
        });
        return;
      }
      if (item.status !== "ready") {
        send(response, 409, {
          statusCode: 409,
          message: "Only processed images can have their alt text updated.",
        });
        return;
      }
      const updated = {
        ...item,
        altText: parsed.data.altText,
        updatedAt: new Date().toISOString(),
      };
      productMedia.set(
        product.id,
        media.map((candidate) =>
          candidate.id === mediaId ? updated : candidate,
        ),
      );
      send(response, 200, updated);
      return;
    }
    if (method === "POST" && !mediaId) {
      const multipart = parseMultipartBody(request, await readRawBody(request));
      const parsed = multipart
        ? CatalogMediaUploadInputSchema.safeParse(multipart.fields)
        : null;
      if (
        !multipart ||
        !parsed?.success ||
        !multipart.file ||
        !["image/jpeg", "image/png", "image/webp"].includes(
          multipart.file.contentType,
        ) ||
        multipart.file.sizeBytes < 1 ||
        multipart.file.sizeBytes > MAX_CATALOG_MEDIA_UPLOAD_BYTES
      ) {
        send(response, 400, {
          statusCode: 400,
          message: "Invalid product image upload.",
        });
        return;
      }
      const input = parsed.data;
      const now = new Date().toISOString();
      const created = {
        id: randomUUID(),
        commandId: input.commandId,
        productId: product.id,
        variantId: input.variantId ?? null,
        altText: input.altText,
        reason: input.reason ?? null,
        deletionReason: null,
        contentType: multipart.file.contentType,
        sizeBytes: multipart.file.sizeBytes,
        sortOrder: media.length,
        status: "ready",
        createdAt: now,
        updatedAt: now,
      };
      productMedia.set(product.id, [...media, created]);
      send(response, 201, created);
      return;
    }
    send(response, 405, { statusCode: 405, message: "Method not allowed." });
    return;
  }

  if (url.pathname === "/api/v1/catalog/products" && method === "GET") {
    sendPublishedProductPage(
      response,
      gridProducts ?? products.filter((product) => product.isPublished),
      url,
    );
    return;
  }

  if (
    url.pathname === "/api/v1/catalog/products/media-e2e-fixture" &&
    method === "GET"
  ) {
    send(response, 200, withDescriptionDocument(mediaFixtureProduct));
    return;
  }

  if (
    // Any media id serves the fixture image, so combo swatches get distinct URLs.
    new RegExp(
      `^/api/v1/catalog/media/[0-9a-f-]{36}/(card|detail)/${mediaFixtureSha256}\\.webp$`,
    ).test(url.pathname) &&
    method === "GET"
  ) {
    response.writeHead(200, {
      "Content-Type": "image/webp",
      "Content-Length": String(mediaFixtureBytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(mediaFixtureBytes);
    return;
  }

  if (url.pathname === "/api/v1/catalog/products" && method === "POST") {
    if (!requireStaff(request, response)) return;
    const parsed = CatalogProductCreateSchema.safeParse(
      await readBody(request),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid product input",
      });
      return;
    }
    const body = parsed.data;
    const slug =
      body.slug ??
      availableSlug(
        body.name,
        products.map((product) => product.slug),
        CATALOG_PRODUCT_SLUG_MAX_LENGTH,
        "product",
      );
    if (products.some((product) => product.slug === slug)) {
      send(response, 409, {
        statusCode: 409,
        message: "A product with this slug already exists",
        errorCode: "CATALOG_PRODUCT_SLUG_TAKEN",
      });
      return;
    }
    if (hasVariantConflict(body.variants ?? [])) {
      send(response, 409, {
        statusCode: 409,
        message: "A variant SKU or color and size combination already exists.",
      });
      return;
    }
    if (body.categoryId && !isActiveLeafCategory(body.categoryId)) {
      send(response, 400, {
        statusCode: 400,
        message: "Choose an active leaf product category.",
      });
      return;
    }
    const now = new Date().toISOString();
    const product = {
      id: randomUUID(),
      slug,
      name: body.name,
      ...descriptionFields(body),
      audience: body.audience,
      category: body.categoryId
        ? categoryReference(categories.find(({ id }) => id === body.categoryId))
        : null,
      fit: body.fit ?? null,
      fabricComposition: body.fabricComposition ?? null,
      fabricGsm: body.fabricGsm ?? null,
      careInstructions: body.careInstructions ?? null,
      sizeGuideId: body.sizeGuideId ?? null,
      isPublished: body.isPublished ?? false,
      editRevision: 1,
      createdAt: now,
      updatedAt: now,
      variants: (body.variants ?? []).map((variant) => ({
        ...variant,
        id: randomUUID(),
        isActive: true,
      })),
    };
    if (product.isPublished) {
      send(response, 400, {
        statusCode: 400,
        message:
          "Save the product as a draft, add at least one ready image, then publish it.",
      });
      return;
    }
    products.unshift(product);
    send(response, 201, summary(product));
    return;
  }

  const productPath = url.pathname.match(
    /^\/api\/v1\/catalog\/products\/([^/]+)$/,
  );
  if (productPath && method === "GET") {
    if (decodeURIComponent(productPath[1]) === comboFixtureProduct.slug) {
      send(response, 200, withDescriptionDocument(comboFixtureProduct));
      return;
    }
    if (decodeURIComponent(productPath[1]) === singleFixtureProduct.slug) {
      send(response, 200, withDescriptionDocument(singleFixtureProduct));
      return;
    }
    const gridProduct = gridProducts?.find(
      (candidate) => candidate.slug === decodeURIComponent(productPath[1]),
    );
    if (gridProduct) {
      send(
        response,
        200,
        withDescriptionDocument({
          ...gridProduct,
          price: { amountBdt: 500 },
          inStock: true,
          variants: gridProduct.variants.map((variant, index) => ({
            id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
            sku: `GRID-${gridProduct.slug.toUpperCase()}-${variant.sizeLabel}`,
            color: variant.color,
            sizeLabel: variant.sizeLabel,
            price: variant.price,
            compareAtPrice: null,
            inStock: true,
            availableQuantity: 5,
          })),
          sizeGuide: null,
        }),
      );
      return;
    }
    const product = products.find(
      (candidate) =>
        candidate.slug === decodeURIComponent(productPath[1]) &&
        candidate.isPublished,
    );
    if (!product) {
      send(response, 404, { statusCode: 404, message: "Product not found" });
      return;
    }
    send(response, 200, productDetail(product));
    return;
  }

  if (productPath && method === "PATCH") {
    if (!requireStaff(request, response)) return;
    const product = products.find(({ id }) => id === productPath[1]);
    if (!product) {
      send(response, 404, { statusCode: 404, message: "Product not found" });
      return;
    }
    if (!request.headers["if-match"]) {
      send(response, 428, {
        statusCode: 428,
        message: "If-Match is required. Reload the product before saving.",
      });
      return;
    }
    if (request.headers["if-match"] !== productEditEtag(product)) {
      send(response, 412, {
        statusCode: 412,
        message:
          "This product changed after you opened it. Reload the latest version before saving.",
      });
      return;
    }
    const parsed = CatalogProductUpdateSchema.safeParse(
      await readBody(request),
    );
    if (!parsed.success) {
      send(response, 400, {
        statusCode: 400,
        message: "Invalid product input",
      });
      return;
    }
    const body = parsed.data;
    if (
      body.slug &&
      products.some(
        (candidate) =>
          candidate.id !== product.id && candidate.slug === body.slug,
      )
    ) {
      send(response, 409, {
        statusCode: 409,
        message: "A product with this slug already exists",
        errorCode: "CATALOG_PRODUCT_SLUG_TAKEN",
      });
      return;
    }
    const variants = body.variants
      ? body.variants.map((variant) => ({
          ...variant,
          id: randomUUID(),
          isActive: true,
        }))
      : product.variants;
    if (body.variants && hasVariantConflict(body.variants, product.id)) {
      send(response, 409, {
        statusCode: 409,
        message: "A variant SKU or color and size combination already exists.",
      });
      return;
    }
    const categoryId =
      body.categoryId !== undefined ? body.categoryId : product.category?.id;
    if (categoryId && !isActiveLeafCategory(categoryId)) {
      send(response, 400, {
        statusCode: 400,
        message: "Choose an active leaf product category.",
      });
      return;
    }
    const candidate = {
      ...product,
      slug: body.slug ?? product.slug,
      name: body.name ?? product.name,
      ...descriptionFields(body, product),
      audience: body.audience ?? product.audience,
      category: categoryId
        ? categoryReference(categories.find(({ id }) => id === categoryId))
        : null,
      fit: body.fit !== undefined ? body.fit : product.fit,
      fabricComposition:
        body.fabricComposition !== undefined
          ? body.fabricComposition
          : product.fabricComposition,
      fabricGsm:
        body.fabricGsm !== undefined ? body.fabricGsm : product.fabricGsm,
      careInstructions:
        body.careInstructions !== undefined
          ? body.careInstructions
          : product.careInstructions,
      sizeGuideId:
        body.sizeGuideId !== undefined ? body.sizeGuideId : product.sizeGuideId,
      isPublished: body.isPublished ?? product.isPublished,
      editRevision: product.editRevision + 1,
      variants,
      updatedAt: new Date().toISOString(),
    };
    if (candidate.isPublished) {
      const media = productMedia.get(product.id) ?? [];
      if (!media.some(({ status }) => status === "ready")) {
        send(response, 400, {
          statusCode: 400,
          message: "Add at least one ready product image before publishing.",
        });
        return;
      }
      if (
        !isPublishable(
          candidate,
          variants,
          sizeGuides.find(({ id }) => id === candidate.sizeGuideId),
          media,
        )
      ) {
        send(response, 400, {
          statusCode: 400,
          message:
            "Product needs matching variants and a size guide before publishing.",
        });
        return;
      }
    }
    Object.assign(product, candidate);
    send(response, 200, productDetail(product, true), {
      ETag: productEditEtag(product),
    });
    return;
  }

  send(response, 404, { statusCode: 404, message: "Not found" });
});

function makeGuide(input, createdAt) {
  const now = createdAt ?? new Date().toISOString();
  return {
    id: randomUUID(),
    editRevision: 1,
    name: input.name,
    category: categoryReference(
      input.category ?? categories.find(({ id }) => id === input.categoryId),
    ),
    fit: input.fit ?? null,
    measurementBasis: input.measurementBasis,
    rows: input.rows.map((row, sortOrder) => ({
      id: randomUUID(),
      sizeLabel: row.sizeLabel,
      sortOrder,
      measurements: row.measurements.map((measurement) => ({
        key: measurement.key,
        valueIn: Number(measurement.value).toFixed(1),
      })),
    })),
    createdAt: createdAt ?? now,
    updatedAt: now,
  };
}

function sizeGuideSummary(guide) {
  return {
    id: guide.id,
    name: guide.name,
    category: guide.category,
    fit: guide.fit,
    measurementBasis: guide.measurementBasis,
    sizeLabels: guide.rows.map(({ sizeLabel }) => sizeLabel),
    updatedAt: guide.updatedAt,
  };
}

function availableSlug(name, existingSlugs, maxLength, fallback) {
  const normalized = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  const base =
    normalized
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, maxLength)
      .replace(/-+$/g, "") || fallback;
  const used = new Set(existingSlugs);
  for (let suffix = 1; ; suffix += 1) {
    const ending = suffix === 1 ? "" : `-${suffix}`;
    const prefix = base.slice(0, maxLength - ending.length).replace(/-+$/g, "");
    const slug = `${prefix}${ending}`;
    if (!used.has(slug)) return slug;
  }
}

function makeCategory(name, slug, parentId = null) {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    name,
    slug,
    parentId,
    isActive: true,
    membershipRule: "manual",
    editRevision: 1,
    createdAt: now,
    updatedAt: now,
    path: name,
    isLeaf: true,
  };
}

function refreshCategoryTree() {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const hasChildren = new Set(
    categories.flatMap(({ parentId }) => (parentId ? [parentId] : [])),
  );
  const pathFor = (category, seen = new Set()) => {
    if (seen.has(category.id)) return category.name;
    seen.add(category.id);
    const parent = category.parentId ? byId.get(category.parentId) : null;
    return parent
      ? `${pathFor(parent, seen)} / ${category.name}`
      : category.name;
  };
  for (const category of categories) {
    category.path = pathFor(category);
    category.isLeaf = !hasChildren.has(category.id);
  }
  return [...categories].sort(
    (left, right) =>
      left.path.localeCompare(right.path) || left.id.localeCompare(right.id),
  );
}

function categoryOption(category) {
  const { id, name, slug, parentId, path, isLeaf, membershipRule } = category;
  return { id, name, slug, parentId, path, isLeaf, membershipRule };
}

function categoryReference(category) {
  if (!category) return null;
  const { id, name, slug, parentId, membershipRule } = category;
  return { id, name, slug, parentId, membershipRule };
}

function isActiveCategory(categoryId) {
  const category = categories.find(({ id }) => id === categoryId);
  return Boolean(category?.isActive);
}

function isActiveLeafCategory(categoryId) {
  return (
    isActiveCategory(categoryId) &&
    !categories.some(({ parentId }) => parentId === categoryId)
  );
}

function isCategoryOrDescendant(categoryId, ancestorId) {
  const visited = new Set();
  let current = categories.find(({ id }) => id === categoryId);
  while (current && !visited.has(current.id)) {
    if (current.id === ancestorId) return true;
    visited.add(current.id);
    current = current.parentId
      ? categories.find(({ id }) => id === current.parentId)
      : null;
  }
  return false;
}

function categoryMatches(categoryId, slug) {
  const root = categories.find(
    (category) => category.slug === slug && category.isActive,
  );
  const productCategory = categories.find(({ id }) => id === categoryId);
  if (!root || !productCategory) return false;
  let current = productCategory;
  const visited = new Set();
  while (current && !visited.has(current.id)) {
    if (current.id === root.id) return true;
    visited.add(current.id);
    current = current.parentId
      ? categories.find(({ id }) => id === current.parentId)
      : null;
  }
  return false;
}

// As the API: primary category, component categories (combos) and virtual
// combo collections, distinct per product.
function productMembershipCategoryIds(product, source) {
  const seeds = [product.category?.id];
  if (product.productType === "combo" && product.combo) {
    for (const component of product.combo.components) {
      seeds.push(
        component.category?.id ??
          source.find(({ id }) => id === component.productId)?.category?.id,
      );
    }
    for (const category of categories) {
      if (category.membershipRule === "combo_products" && category.isActive) {
        seeds.push(category.id);
      }
    }
  }
  const expanded = new Set();
  for (const seed of seeds) {
    let current = categories.find(({ id }) => id === seed);
    const visited = new Set();
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      expanded.add(current.id);
      current = current.parentId
        ? categories.find(({ id }) => id === current.parentId)
        : null;
    }
  }
  return expanded;
}

function productMatchesCategory(product, slug, source) {
  const root = categories.find(
    (category) => category.slug === slug && category.isActive,
  );
  return Boolean(
    root && productMembershipCategoryIds(product, source).has(root.id),
  );
}

function publicProductTypeFilters(source) {
  return ["single", "combo"].flatMap((productType) => {
    const publishedProductCount = source.filter(
      (product) => (product.productType ?? "single") === productType,
    ).length;
    return publishedProductCount > 0
      ? [{ productType, publishedProductCount }]
      : [];
  });
}

function productDetail(product, management = false) {
  const guide = sizeGuides.find(({ id }) => id === product.sizeGuideId);
  const publicGuide = guide
    ? Object.fromEntries(
        Object.entries(guide).filter(([key]) => key !== "editRevision"),
      )
    : null;
  return {
    ...summary(product),
    descriptionDocument: withDescriptionDocument(product).descriptionDocument,
    ...(management ? { editRevision: product.editRevision } : {}),
    ...(management
      ? {}
      : {
          inStock: product.variants.some(
            ({ isActive, price, inStock }) =>
              isActive && price !== null && inStock !== false,
          ),
          images: (product.images ?? [])
            .map((image) => ({
              ...image,
              variantId: image.variantId ?? null,
            }))
            .concat(
              (productMedia.get(product.id) ?? [])
                .filter(
                  ({ status, variantId }) =>
                    status === "ready" &&
                    (variantId === null ||
                      product.variants.some(
                        ({ id, isActive }) => id === variantId && isActive,
                      )),
                )
                .map((image) => ({
                  id: image.id,
                  variantId: image.variantId,
                  altText: image.altText,
                  card: {
                    src: mediaFixtureCardPath,
                    width: 1,
                    height: 1,
                  },
                  detail: {
                    src: mediaFixturePath,
                    width: 1,
                    height: 1,
                  },
                })),
            ),
        }),
    variants: product.variants
      .filter(({ isActive }) => isActive)
      .map((variant) =>
        management
          ? variant
          : {
              id: variant.id,
              sku: variant.sku,
              color: variant.color,
              sizeLabel: variant.sizeLabel,
              price: variant.price,
              inStock: variant.inStock !== false,
            },
      ),
    sizeGuide: publicGuide,
  };
}

function summary(product) {
  const fields = { ...product };
  delete fields.variants;
  delete fields.editRevision;
  delete fields.descriptionDocument;
  // CatalogProductSchema is strict: images/combo/sizeGuide/inStock belong
  // to the published/detail shapes, not the managed summary. Callers that
  // need them add them back explicitly.
  delete fields.images;
  delete fields.combo;
  delete fields.sizeGuide;
  delete fields.inStock;
  const price =
    product.productType === "combo" && product.combo
      ? product.combo.price.amountBdt
      : startingPrice(product);
  return {
    ...fields,
    price: price === null ? null : { amountBdt: price },
  };
}

function startingPrice(product) {
  const prices = product.variants.flatMap((variant) =>
    variant.isActive && variant.price !== null ? [variant.price.amountBdt] : [],
  );
  return prices.length ? Math.min(...prices) : null;
}

function isPublishable(product, variants, guide, media = []) {
  return Boolean(
    product.description?.trim() &&
    product.audience &&
    product.category?.id &&
    guide &&
    media.some(
      ({ status, variantId }) =>
        status === "ready" &&
        (variantId === null ||
          variants.some(({ id, isActive }) => id === variantId && isActive)),
    ) &&
    variants.length > 0 &&
    variants.every((variant) => variant.price !== null) &&
    isCategoryOrDescendant(product.category.id, guide.category.id) &&
    normalize(product.fit ?? "") === normalize(guide.fit ?? "") &&
    variants.every((variant) =>
      guide.rows.some(
        (row) => normalize(row.sizeLabel) === normalize(variant.sizeLabel),
      ),
    ),
  );
}

function hasVariantConflict(variants, currentProductId = null) {
  const skus = new Set();
  const combinations = new Set();
  for (const variant of variants) {
    const sku = normalize(variant.sku);
    const combination = `${normalize(variant.color)}\u0000${normalize(variant.sizeLabel)}`;
    if (skus.has(sku) || combinations.has(combination)) return true;
    skus.add(sku);
    combinations.add(combination);
  }
  return products.some(
    (product) =>
      product.id !== currentProductId &&
      product.variants.some((existing) => skus.has(normalize(existing.sku))),
  );
}

function sendProductPage(response, source, url) {
  sendPage(
    response,
    source.map((product) => {
      const thumbnail = [...(productMedia.get(product.id) ?? [])]
        .filter(
          ({ status, variantId }) =>
            status === "ready" &&
            (variantId === null ||
              product.variants.some(
                ({ id, isActive }) => id === variantId && isActive,
              )),
        )
        .sort(
          (left, right) =>
            left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
        )[0];
      return {
        ...summary(product),
        thumbnail: thumbnail ? { mediaId: thumbnail.id } : null,
      };
    }),
    url,
    "products",
  );
}

function sendPublishedProductPage(response, source, url) {
  const input = Object.create(null);
  for (const [key, value] of url.searchParams) {
    if (Object.hasOwn(input, key)) {
      const previous = input[key];
      input[key] = Array.isArray(previous)
        ? [...previous, value]
        : [previous, value];
    } else {
      input[key] = value;
    }
  }
  const parsed = CatalogPublishedProductListQuerySchema.safeParse(input);
  if (!parsed.success) {
    send(response, 400, {
      statusCode: 400,
      message: "Invalid public catalog query",
    });
    return;
  }

  const query = parsed.data;
  const facetSource = query.category
    ? source.filter((product) =>
        productMatchesCategory(product, query.category, source),
      )
    : source;
  const matching = source.filter((product) => {
    if (
      query.search &&
      ![
        product.name,
        product.description,
        product.fit,
        product.fabricComposition,
        product.careInstructions,
      ].some((value) =>
        normalize(value ?? "").includes(normalize(query.search)),
      )
    ) {
      return false;
    }
    if (query.audience && product.audience !== query.audience) return false;
    if (
      query.category &&
      !productMatchesCategory(product, query.category, source)
    ) {
      return false;
    }
    if (query.type && (product.productType ?? "single") !== query.type) {
      return false;
    }
    if (
      query.inStockOnly &&
      !product.variants.some(
        (variant) =>
          variant.isActive &&
          variant.price !== null &&
          variant.inStock !== false,
      )
    ) {
      return false;
    }
    const colors = (query.color ?? []).map(normalize);
    const sizes = (query.size ?? []).map(normalize);
    if (
      colors.length ||
      sizes.length ||
      query.minPriceBdt !== undefined ||
      query.maxPriceBdt !== undefined
    ) {
      return product.variants.some(
        (variant) =>
          variant.isActive &&
          (!colors.length || colors.includes(normalize(variant.color))) &&
          (!sizes.length || sizes.includes(normalize(variant.sizeLabel))) &&
          variant.price !== null &&
          (query.minPriceBdt === undefined ||
            variant.price.amountBdt >= query.minPriceBdt) &&
          (query.maxPriceBdt === undefined ||
            variant.price.amountBdt <= query.maxPriceBdt),
      );
    }
    return true;
  });
  // Like the API: price (when sorted by price), then newest, then id.
  const sortKey = (product) => [
    ...(query.sort?.startsWith("price-") ? [startingPrice(product)] : []),
    product.createdAt,
    product.id,
  ];
  const compareKeys = (left, right) => {
    for (const [index, value] of left.entries()) {
      if (value === right[index]) continue;
      const ascending = index === 0 && query.sort === "price-ascending";
      return value < right[index] === ascending ? -1 : 1;
    }
    return 0;
  };
  const ordered = [...matching].sort((left, right) =>
    compareKeys(sortKey(left), sortKey(right)),
  );
  const after = query.cursor
    ? JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8"))
    : null;
  const rows = (
    after
      ? ordered.filter((product) => compareKeys(sortKey(product), after) > 0)
      : ordered.slice(query.offset)
  ).slice(0, query.limit + 1);
  const hasMore = rows.length > query.limit;
  const pageRows = rows.slice(0, query.limit);
  const candidateNextOffset = query.offset + pageRows.length;
  send(response, 200, {
    products: pageRows.map((product) => {
      const combo = product.productType === "combo" ? product.combo : null;
      const purchasableVariants = product.variants.filter((variant) =>
        matchesPublishedVariant(variant, query),
      );
      const matchedPrices = purchasableVariants.map(
        ({ price }) => price.amountBdt,
      );
      const matchedSourcePrice = matchedPrices.length
        ? Math.min(...matchedPrices)
        : null;
      const lowestVariants = purchasableVariants.filter(
        ({ price }) => price.amountBdt === matchedSourcePrice,
      );
      const matchedCompareAtPrices = new Set(
        lowestVariants.map(
          ({ compareAtPrice }) => compareAtPrice?.amountBdt ?? null,
        ),
      );
      const matchedCompareAtPrice =
        matchedCompareAtPrices.size === 1
          ? [...matchedCompareAtPrices][0]
          : null;
      const matchedPrice = combo?.price.amountBdt ?? matchedSourcePrice;
      const matchedRegularPrice = combo
        ? getComboRegularPrice(combo)
        : matchedCompareAtPrice === null
          ? null
          : { amountBdt: matchedCompareAtPrice };
      // As the API: a list item carries a combo summary, not the combo.
      const listFields = summary(product);
      return {
        ...listFields,
        // List images omit variantId; only the detail schema carries it.
        images: (product.images ?? []).map((image) => {
          const { variantId: _variantId, ...listImage } = image;
          return listImage;
        }),
        inStock: combo
          ? product.inStock
          : purchasableVariants.some(({ inStock }) => inStock !== false),
        priceVaries: combo ? false : new Set(matchedPrices).size > 1,
        matchedVariantPrice:
          matchedPrice === null ? null : { amountBdt: matchedPrice },
        matchedVariantSku: combo
          ? null
          : (lowestVariants.map(({ sku }) => sku).sort()[0] ?? null),
        matchedVariantCompareAtPrice:
          matchedRegularPrice === null ||
          matchedPrice === null ||
          matchedRegularPrice.amountBdt <= matchedPrice
            ? null
            : matchedRegularPrice,
        comboSummary: combo ? summarizeCatalogCombo(combo) : null,
      };
    }),
    limit: query.limit,
    offset: query.offset,
    hasMore,
    nextOffset:
      hasMore && candidateNextOffset <= MAX_LIST_OFFSET
        ? candidateNextOffset
        : null,
    nextCursor: hasMore
      ? Buffer.from(JSON.stringify(sortKey(pageRows.at(-1)))).toString(
          "base64url",
        )
      : null,
    filters: query.cursor
      ? null
      : {
          categories: publicCategoryFilters(source),
          audiences: publicAudienceFilters(facetSource),
          productTypes: publicProductTypeFilters(facetSource),
          colors: uniqueFilterValues(
            facetSource.flatMap((product) =>
              product.variants
                .filter(({ isActive }) => isActive)
                .map(({ color }) => color),
            ),
          ),
          sizes: sortSizeValues(
            uniqueFilterValues(
              facetSource.flatMap((product) =>
                product.variants
                  .filter(({ isActive }) => isActive)
                  .map(({ sizeLabel }) => sizeLabel),
              ),
            ),
          ),
          colorFacets: countedValueFacets(
            facetSource,
            (variant) => variant.color,
          ),
          sizeFacets: countedValueFacets(
            facetSource,
            (variant) => variant.sizeLabel,
          ),
          availability: availabilityFacet(facetSource),
          priceRange: getPublishedPriceRange(facetSource),
        },
    totalCount: ordered.length,
  });
}

function countedValueFacets(products, pick) {
  const counts = new Map();
  const offered = new Set();
  for (const product of products) {
    for (const variant of product.variants) {
      if (
        variant.isActive &&
        variant.price !== null &&
        variant.inStock !== false
      ) {
        offered.add(normalize(pick(variant)));
      }
    }
    // Counts mirror selecting the value, including sold-out matches;
    // only buyable values are offered below.
    const values = new Set(
      product.variants
        .filter((variant) => variant.isActive && variant.price !== null)
        .map(pick)
        .map(normalize),
    );
    for (const value of values) {
      const display = product.variants.find(
        (variant) => normalize(pick(variant)) === value,
      );
      const entry = counts.get(value) ?? {
        value: pick(display),
        productCount: 0,
      };
      entry.productCount += 1;
      counts.set(value, entry);
    }
  }
  return [...counts.entries()]
    .filter(([value]) => offered.has(value))
    .map(([, entry]) => entry)
    .sort((a, b) =>
      a.value.localeCompare(b.value, "en", { sensitivity: "base" }),
    );
}

function availabilityFacet(products) {
  return {
    publishedProductCount: products.length,
    inStockProductCount: products.filter((product) =>
      product.variants.some(
        (variant) =>
          variant.isActive &&
          variant.price !== null &&
          variant.inStock !== false,
      ),
    ).length,
  };
}

function matchesPublishedVariant(variant, query) {
  if (!variant.isActive || variant.price === null) return false;
  const colors = (query.color ?? []).map(normalize);
  const sizes = (query.size ?? []).map(normalize);
  return (
    (!colors.length || colors.includes(normalize(variant.color))) &&
    (!sizes.length || sizes.includes(normalize(variant.sizeLabel))) &&
    (query.minPriceBdt === undefined ||
      variant.price.amountBdt >= query.minPriceBdt) &&
    (query.maxPriceBdt === undefined ||
      variant.price.amountBdt <= query.maxPriceBdt)
  );
}

// As the API: only audiences that have a published product.
function publicAudienceFilters(source) {
  return ["men", "women", "unisex", "kids"].flatMap((audience) => {
    const publishedProductCount = source.filter(
      (product) => product.audience === audience,
    ).length;
    return publishedProductCount > 0
      ? [{ audience, publishedProductCount }]
      : [];
  });
}

function publicCategoryFilters(source) {
  const visible = new Set();
  const publishedProductCounts = new Map();
  const inStockProductCounts = new Map();
  for (const product of source) {
    const inStock =
      product.productType === "combo"
        ? product.inStock !== false
        : product.variants.some(
            ({ isActive, price, inStock }) =>
              isActive && price !== null && inStock !== false,
          );
    for (const categoryId of productMembershipCategoryIds(product, source)) {
      visible.add(categoryId);
      publishedProductCounts.set(
        categoryId,
        (publishedProductCounts.get(categoryId) ?? 0) + 1,
      );
      if (inStock) {
        inStockProductCounts.set(
          categoryId,
          (inStockProductCounts.get(categoryId) ?? 0) + 1,
        );
      }
    }
  }
  return refreshCategoryTree()
    .filter(({ id, isActive }) => isActive && visible.has(id))
    .map((category) => ({
      ...categoryOption(category),
      publishedProductCount: publishedProductCounts.get(category.id) ?? 0,
      inStockProductCount: inStockProductCounts.get(category.id) ?? 0,
    }));
}

function sendPage(response, source, url, key) {
  const rawLimit = url.searchParams.get("limit");
  const rawOffset = url.searchParams.get("offset");
  const limit = Number(rawLimit ?? DEFAULT_LIST_PAGE_SIZE);
  const offset = Number(rawOffset ?? 0);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_LIST_PAGE_SIZE ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > MAX_LIST_OFFSET
  ) {
    send(response, 400, {
      statusCode: 400,
      message: "Invalid catalog pagination parameters",
    });
    return;
  }
  const ordered = [...source].sort((left, right) => {
    const byUpdatedAt = right.updatedAt.localeCompare(left.updatedAt);
    return byUpdatedAt || right.id.localeCompare(left.id);
  });
  const rows = ordered.slice(offset, offset + limit + 1);
  const hasMore = rows.length > limit;
  const pageRows = rows.slice(0, limit);
  const candidateNextOffset = offset + pageRows.length;
  send(response, 200, {
    [key]: pageRows,
    limit,
    offset,
    hasMore,
    nextOffset:
      hasMore && candidateNextOffset <= MAX_LIST_OFFSET
        ? candidateNextOffset
        : null,
  });
}

function normalize(value) {
  return value.trim().toLowerCase();
}

function uniqueFilterValues(values) {
  const unique = new Map();
  const candidates = values
    .filter((value) => Boolean(value?.trim()))
    .map((value) => value.trim())
    .sort((left, right) =>
      left.localeCompare(right, "en", { sensitivity: "variant" }),
    );
  for (const displayValue of candidates) {
    const normalizedValue = normalize(displayValue);
    if (!unique.has(normalizedValue)) unique.set(normalizedValue, displayValue);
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

function sortSizeValues(sizes) {
  const rank = (size) => {
    const index = SIZE_ORDER.indexOf(size.toLocaleUpperCase("en-US"));
    return index === -1 ? SIZE_ORDER.length : index;
  };
  return [...sizes].sort((left, right) => {
    if (rank(left) !== rank(right)) return rank(left) - rank(right);
    const numeric = (size) => Number.parseFloat(size.replace(/[^\d.]/g, ""));
    const [a, b] = [numeric(left), numeric(right)];
    if (!Number.isNaN(a) && !Number.isNaN(b) && a !== b) return a - b;
    return left.localeCompare(right, "en", { numeric: true });
  });
}

function getPublishedPriceRange(products) {
  let priceRange = null;
  for (const product of products) {
    for (const variant of product.variants) {
      if (!variant.isActive || !variant.price) continue;
      const amountBdt = variant.price.amountBdt;
      priceRange = priceRange
        ? {
            minPriceBdt: Math.min(priceRange.minPriceBdt, amountBdt),
            maxPriceBdt: Math.max(priceRange.maxPriceBdt, amountBdt),
          }
        : { minPriceBdt: amountBdt, maxPriceBdt: amountBdt };
    }
  }
  return priceRange;
}

server.listen(port, host);
