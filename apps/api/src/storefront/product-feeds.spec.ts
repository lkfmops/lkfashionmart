import { describe, expect, it } from "vitest";
import type { CatalogCombo } from "@lkfashionmart/contracts";
import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import { buildGoogleProductFeedXml } from "./google-product-feed.js";
import { buildFeedHealth, mapProductFeed } from "./product-feed.js";
import { buildTikTokCatalogCsv } from "./tiktok-catalog-feed.js";

const origin = "https://shop.example";
const options = { origin, brand: "LK Fashion Mart" };
const productId = "00000000-0000-4000-8000-000000000101";
const variantId = "00000000-0000-4000-8000-000000000301";
const comboId = "00000000-0000-4000-8000-000000000102";

function image(id: string, variantId: string | null, width = 1200) {
  const src = `/api/v1/catalog/media/${id}/detail/${"a".repeat(64)}.webp`;
  return {
    id,
    altText: "Photo",
    card: { src, width: 480, height: 640 },
    detail: { src, width, height: 1600 },
    variantId,
  };
}

function product(
  overrides: Partial<CatalogProductDetail>,
): CatalogProductDetail {
  return {
    id: productId,
    productType: "single",
    slug: "baby-girls-set",
    name: "Pink Bow Baby Girls Set",
    description: "Two-piece set.",
    descriptionDocument: null,
    audience: "kids",
    category: {
      id: "00000000-0000-4000-8000-000000000201",
      name: "Kids",
      slug: "kids",
      parentId: null,
    },
    fit: null,
    fabricComposition: null,
    fabricGsm: null,
    careInstructions: null,
    sizeGuideId: null,
    price: { amountBdt: 500 },
    compareAtPrice: null,
    isPublished: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    images: [
      image("00000000-0000-4000-8000-000000000401", null),
      image("00000000-0000-4000-8000-000000000402", null),
    ],
    inStock: true,
    variants: [
      {
        id: variantId,
        sku: "KID-PB-45",
        color: "Pink",
        sizeLabel: "4-5 Years",
        price: { amountBdt: 500 },
        compareAtPrice: null,
        inStock: true,
      },
    ],
    sizeGuide: null,
    combo: null,
    ...overrides,
  };
}

describe("mapProductFeed", () => {
  it("maps baby girls kids products to female / age_group kids", () => {
    const { items, excluded } = mapProductFeed([product({})], options);
    expect(excluded).toEqual([]);
    expect(items[0]).toMatchObject({
      // Canonical id is the SKU, matching item_id/content_ids and PDP sku.
      id: "KID-PB-45",
      title: "Pink Bow Baby Girls Set - Pink / 4-5 Years",
      mpn: "KID-PB-45",
      gtin: null,
      gender: "female",
      ageGroup: "kids",
      googleProductCategory: "1604",
      productType: "Kids",
      material: "",
    });
    expect(items[0]?.additionalImageLinks).toHaveLength(1);
  });

  it.each([
    ["men", "male", "adult"],
    ["women", "female", "adult"],
    ["unisex", "unisex", "adult"],
    [null, "", ""],
  ] as const)(
    "maps audience %s to gender %s / age_group %s",
    (audience, gender, ageGroup) => {
      const { items } = mapProductFeed([product({ audience })], options);
      expect(items[0]).toMatchObject({ gender, ageGroup });
    },
  );

  it("reports imageless variants as exclusions instead of dropping silently", () => {
    const { items, excluded } = mapProductFeed(
      [
        product({
          images: [image("00000000-0000-4000-8000-000000000403", null, 499)],
        }),
      ],
      options,
    );
    expect(items).toEqual([]);
    expect(excluded).toEqual([
      {
        productId,
        productSlug: "baby-girls-set",
        variantId,
        sku: "KID-PB-45",
        reason: "no_eligible_image",
      },
    ]);
  });

  it("rewrites legacy AARAJ copy to LKFM, leaving SKUs untouched", () => {
    const { items } = mapProductFeed(
      [
        product({
          name: "AARAJ Half-Zip Sweatshirt",
          descriptionDocument: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "The AARAJ Half-Zip Fleece Sweatshirt. A small AARAJ emblem sits on the left chest. Branding: Signature AARAJ Chest Emblem",
                  },
                ],
              },
            ],
          },
          variants: [
            {
              id: variantId,
              sku: "AAR-HZ-PO-CRM-M",
              color: "Caramel",
              sizeLabel: "M",
              price: { amountBdt: 990 },
              compareAtPrice: { amountBdt: 1100 },
              inStock: true,
            },
          ],
        }),
      ],
      options,
    );
    expect(items[0]?.title).toBe("LKFM Half-Zip Sweatshirt - Caramel / M");
    expect(items[0]?.description).toBe(
      "The LKFM Half-Zip Fleece Sweatshirt. A small LKFM emblem sits on the left chest. Branding: Signature LKFM Chest Emblem",
    );
    expect(items[0]?.mpn).toBe("AAR-HZ-PO-CRM-M");
    expect(JSON.stringify(items)).not.toContain("AARAJ");
  });
});

describe("buildGoogleProductFeedXml", () => {
  it("emits identifier_exists no when there is no GTIN, with mpn from SKU", () => {
    const xml = buildGoogleProductFeedXml([product({})], options);
    expect(xml).toContain(
      '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    );
    expect(xml).toContain("<g:id>KID-PB-45</g:id>");
    expect(xml).toContain("<g:mpn>KID-PB-45</g:mpn>");
    expect(xml).toContain("<g:identifier_exists>no</g:identifier_exists>");
    expect(xml).not.toContain("<g:gtin>");
    expect(xml).toContain("<g:availability>in_stock</g:availability>");
    expect(xml).toContain("<g:price>500.00 BDT</g:price>");
    expect(xml).toContain("<g:age_group>kids</g:age_group>");
    expect(xml).toContain("<g:gender>female</g:gender>");
    expect(xml).toContain(
      "<g:google_product_category>1604</g:google_product_category>",
    );
    expect(xml).toContain("<g:product_type>Kids</g:product_type>");
    expect(xml.match(/<g:additional_image_link>/g)).toHaveLength(1);
  });

  it("emits every tariff zone fee, transit only where confirmed", () => {
    const xml = buildGoogleProductFeedXml([product({})], {
      ...options,
      shipping: {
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
      },
    });
    expect(xml.match(/<g:shipping>/g)).toHaveLength(3);
    expect(xml).toContain("<g:country>BD</g:country>");
    expect(xml).toContain("<g:service>Inside Dhaka</g:service>");
    expect(xml).toContain("<g:price>80.00 BDT</g:price>");
    expect(xml).toContain("<g:min_transit_time>1</g:min_transit_time>");
    expect(xml).toContain("<g:max_transit_time>2</g:max_transit_time>");
    expect(xml).toContain("<g:service>Outside Dhaka</g:service>");
    expect(xml).toContain("<g:price>120.00 BDT</g:price>");
    expect(xml).toContain("<g:service>Suburban</g:service>");
    expect(xml).toContain("<g:price>100.00 BDT</g:price>");
  });

  it("escapes XML in titles", () => {
    const xml = buildGoogleProductFeedXml(
      [product({ name: "Set & <Co>" })],
      options,
    );
    expect(xml).toContain("Set &amp; &lt;Co&gt; - Pink / 4-5 Years");
  });
});

describe("buildTikTokCatalogCsv", () => {
  it("uses the SKU as sku_id and carries it as mpn", () => {
    const rows = buildTikTokCatalogCsv([product({})], options)
      .trimEnd()
      .split("\n");
    expect(rows[0]).toBe(
      "sku_id,item_group_id,title,description,availability,condition,price,sale_price,link,image_link,additional_image_link,brand,color,size,mpn,gender,age_group,product_type,material",
    );
    expect(rows[1]).toContain(`"KID-PB-45","${productId}"`);
    expect(rows[1]).toContain('"in stock"');
    expect(rows[1]).toContain('"KID-PB-45","female","kids","Kids",""');
    expect(rows[1]).not.toContain("identifier_exists");
  });
});

describe("buildFeedHealth", () => {
  it("is ok only when items, exclusions and zone estimates are complete", () => {
    const feed = mapProductFeed([product({})], options);
    const complete = buildFeedHealth(feed, {
      brand: options.brand,
      shippingZones: [
        {
          zone: "inside_dhaka",
          feeBdt: 80,
          estimate: { minDays: 1, maxDays: 2 },
        },
      ],
    });
    expect(complete).toMatchObject({
      ok: true,
      itemCount: 1,
      excludedCount: 0,
    });
    const unconfirmed = buildFeedHealth(feed, {
      brand: options.brand,
      shippingZones: [{ zone: "suburban", feeBdt: 110, estimate: null }],
    });
    expect(unconfirmed.ok).toBe(false);
    expect(unconfirmed.shippingZones[0]?.estimateConfirmed).toBe(false);
  });
});

describe("tracking id contract", () => {
  // Feed id must equal the content_id/item_id events send: the variant SKU
  // for singles, the product id for combos (combos have no SKU). No rename.
  function comboProduct(): CatalogProductDetail {
    return product({
      id: comboId,
      productType: "combo",
      slug: "baby-girls-set-pair",
      name: "Baby Girls Set Pair",
      price: { amountBdt: 990 },
      variants: [],
      combo: { price: { amountBdt: 990 } } as CatalogCombo,
    });
  }

  it("keys a single by variant SKU and groups it under the product id", () => {
    const { items } = mapProductFeed([product({})], options);
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe("KID-PB-45");
    expect(items[0]?.itemGroupId).toBe(productId);

    const xml = buildGoogleProductFeedXml([product({})], options);
    expect(xml).toContain("<g:id>KID-PB-45</g:id>");
    expect(xml).toContain(`<g:item_group_id>${productId}</g:item_group_id>`);

    const tiktokRow = buildTikTokCatalogCsv([product({})], options)
      .trimEnd()
      .split("\n")[1];
    expect(tiktokRow).toContain(`"KID-PB-45","${productId}"`);
  });

  it("keys a combo by its product id and groups it under itself", () => {
    const { items } = mapProductFeed([comboProduct()], options);
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe(comboId);
    expect(items[0]?.itemGroupId).toBe(comboId);

    const xml = buildGoogleProductFeedXml([comboProduct()], options);
    expect(xml).toContain(`<g:id>${comboId}</g:id>`);
    expect(xml).toContain(`<g:item_group_id>${comboId}</g:item_group_id>`);

    const tiktokRow = buildTikTokCatalogCsv([comboProduct()], options)
      .trimEnd()
      .split("\n")[1];
    expect(tiktokRow).toContain(`"${comboId}","${comboId}"`);
  });

  it("gives every row a non-empty id and item_group_id", () => {
    const { items, excluded } = mapProductFeed(
      [product({}), comboProduct()],
      options,
    );
    expect(excluded).toEqual([]);
    expect(items.map(({ id }) => id)).toEqual(["KID-PB-45", comboId]);
    for (const item of items) {
      expect(item.id).not.toBe("");
      expect(item.itemGroupId).not.toBe("");
    }
  });

  it("keeps feed material as fabric composition only, GSM or not", () => {
    const withBoth = mapProductFeed(
      [product({ fabricComposition: "100% cotton", fabricGsm: 180 })],
      options,
    );
    expect(withBoth.items[0]?.material).toBe("100% cotton");

    // GSM alone is not a material; never invent one from it.
    const gsmOnly = mapProductFeed([product({ fabricGsm: 180 })], options);
    expect(gsmOnly.items[0]?.material).toBe("");
  });
});
