import { describe, expect, it } from "vitest";
import type { CatalogCombo } from "@lkfashionmart/contracts";
import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import { buildMetaCatalogCsv } from "./meta-catalog-feed.js";

const origin = "https://shop.example";
const productId = "00000000-0000-4000-8000-000000000101";
const comboId = "00000000-0000-4000-8000-000000000102";
const saleVariantId = "00000000-0000-4000-8000-000000000301";
const soldOutVariantId = "00000000-0000-4000-8000-000000000302";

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
    slug: "linen-shirt",
    name: "Linen Shirt",
    description: "Soft linen.",
    descriptionDocument: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Soft linen." }] },
      ],
    },
    audience: null,
    category: null,
    fit: null,
    fabricComposition: null,
    fabricGsm: null,
    careInstructions: null,
    sizeGuideId: null,
    price: { amountBdt: 1200 },
    compareAtPrice: null,
    isPublished: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    images: [],
    inStock: true,
    variants: [],
    sizeGuide: null,
    combo: null,
    ...overrides,
  };
}

function rows(csv: string): string[] {
  expect(csv.endsWith("\n")).toBe(true);
  return csv.trimEnd().split("\n");
}

describe("buildMetaCatalogCsv", () => {
  it("writes one row per variant keyed by the variant SKU", () => {
    const csv = buildMetaCatalogCsv(
      [
        product({
          name: 'Shirt, "Classic"',
          audience: "men",
          category: {
            id: "00000000-0000-4000-8000-000000000201",
            name: "Shirts",
            slug: "shirts",
            parentId: null,
          },
          fabricComposition: "100% linen",
          fabricGsm: 180,
          descriptionDocument: {
            type: "doc",
            content: [
              {
                type: "heading",
                attrs: { level: 3 },
                content: [{ type: "text", text: "Soft" }],
              },
              {
                type: "bulletList",
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [
                          {
                            type: "text",
                            text: "linen.",
                            marks: [{ type: "bold" }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          images: [
            image("00000000-0000-4000-8000-000000000401", null),
            image("00000000-0000-4000-8000-000000000402", saleVariantId),
          ],
          variants: [
            {
              id: saleVariantId,
              sku: "SH-W-M",
              color: "White",
              sizeLabel: "Free Size",
              price: { amountBdt: 1200 },
              compareAtPrice: { amountBdt: 1500 },
              inStock: true,
            },
            {
              id: soldOutVariantId,
              sku: "SH-B-L",
              color: "Navy Blue",
              sizeLabel: "L",
              price: { amountBdt: 1200 },
              compareAtPrice: { amountBdt: 1200 },
              inStock: false,
            },
          ],
        }),
      ],
      { origin, brand: "LK Fashion Mart" },
    );

    expect(rows(csv)).toEqual([
      "id,item_group_id,title,description,availability,condition,price,sale_price,link,image_link,brand,color,size,mpn,additional_image_link,gender,age_group,product_type,material",
      `"SH-W-M","${productId}","Shirt, ""Classic"" - White / Free","Soft linen.","in stock","new","1500.00 BDT","1200.00 BDT","${origin}/shop/products/linen-shirt?color=White&size=Free+Size","${origin}/api/v1/catalog/media/00000000-0000-4000-8000-000000000402/detail/${"a".repeat(64)}.jpg","LK Fashion Mart","White","Free","SH-W-M","${origin}/api/v1/catalog/media/00000000-0000-4000-8000-000000000401/detail/${"a".repeat(64)}.jpg","male","adult","Shirts","100% linen"`,
      `"SH-B-L","${productId}","Shirt, ""Classic"" - Navy Blue / L","Soft linen.","out of stock","new","1200.00 BDT","","${origin}/shop/products/linen-shirt?color=Navy+Blue&size=L","${origin}/api/v1/catalog/media/00000000-0000-4000-8000-000000000401/detail/${"a".repeat(64)}.jpg","LK Fashion Mart","Navy Blue","L","SH-B-L","","male","adult","Shirts","100% linen"`,
    ]);
  });

  it("writes a combo as one item grouped under its product id", () => {
    const csv = buildMetaCatalogCsv(
      [
        product({
          id: comboId,
          productType: "combo",
          slug: "shirt-pair",
          name: "Shirt Pair",
          price: { amountBdt: 2000 },
          compareAtPrice: { amountBdt: 2400 },
          inStock: false,
          images: [image("00000000-0000-4000-8000-000000000403", null)],
          combo: { price: { amountBdt: 2000 } } as CatalogCombo,
        }),
      ],
      { origin, brand: "LK Fashion Mart" },
    );

    // Feed id is the combo product id events send as content_id, and
    // item_group_id is present (the combo groups under itself).
    expect(rows(csv)[0]?.split(",").slice(0, 2)).toEqual([
      "id",
      "item_group_id",
    ]);
    expect(rows(csv)[1]).toBe(
      `"${comboId}","${comboId}","Shirt Pair","Soft linen.","out of stock","new","2400.00 BDT","2000.00 BDT","${origin}/shop/products/shirt-pair","${origin}/api/v1/catalog/media/00000000-0000-4000-8000-000000000403/detail/${"a".repeat(64)}.jpg","LK Fashion Mart","","","","","","","",""`,
    );
  });

  it("skips items whose images are below Meta's 500 x 500 minimum", () => {
    const csv = buildMetaCatalogCsv(
      [
        product({
          images: [image("00000000-0000-4000-8000-000000000404", null, 499)],
          variants: [
            {
              id: saleVariantId,
              sku: "SH-W-M",
              color: "White",
              sizeLabel: "M",
              price: { amountBdt: 1200 },
              compareAtPrice: null,
              inStock: true,
            },
          ],
        }),
      ],
      { origin, brand: "LK Fashion Mart" },
    );

    expect(rows(csv)).toHaveLength(1);
  });
});
