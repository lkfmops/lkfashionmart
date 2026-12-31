import { describe, expect, it } from "vitest";
import {
  CatalogProductFilterOptionsSchema,
  CatalogPublishedProductListQuerySchema,
} from "./products.js";

describe("CatalogPublishedProductListQuerySchema type filter", () => {
  it("accepts single and combo, and treats empty as absent", () => {
    expect(
      CatalogPublishedProductListQuerySchema.parse({ type: "combo" }).type,
    ).toBe("combo");
    expect(
      CatalogPublishedProductListQuerySchema.parse({ type: "single" }).type,
    ).toBe("single");
    expect(
      CatalogPublishedProductListQuerySchema.parse({ type: "" }).type,
    ).toBeUndefined();
    expect(
      CatalogPublishedProductListQuerySchema.parse({}).type,
    ).toBeUndefined();
  });

  it("rejects unknown product types", () => {
    expect(
      CatalogPublishedProductListQuerySchema.safeParse({ type: "bundle" })
        .success,
    ).toBe(false);
  });
});

describe("CatalogProductFilterOptionsSchema productTypes", () => {
  it("carries distinct Singles/Combos counts and virtual membership", () => {
    const options = CatalogProductFilterOptionsSchema.parse({
      categories: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          name: "Combo",
          slug: "combo",
          parentId: null,
          membershipRule: "combo_products",
          path: "Combo",
          isLeaf: true,
          publishedProductCount: 3,
          inStockProductCount: 2,
        },
      ],
      audiences: [],
      productTypes: [
        { productType: "single", publishedProductCount: 5 },
        { productType: "combo", publishedProductCount: 3 },
      ],
      colors: [],
      sizes: [],
      priceRange: null,
    });
    expect(options.categories[0]?.membershipRule).toBe("combo_products");
    expect(options.categories[0]?.inStockProductCount).toBe(2);
    expect(options.productTypes).toHaveLength(2);
  });
});

describe("inStockOnly and counted facets", () => {
  it("parses only explicit true values", () => {
    expect(
      CatalogPublishedProductListQuerySchema.parse({ inStockOnly: "true" })
        .inStockOnly,
    ).toBe(true);
    expect(
      CatalogPublishedProductListQuerySchema.parse({ inStockOnly: "1" })
        .inStockOnly,
    ).toBe(true);
    expect(
      CatalogPublishedProductListQuerySchema.parse({ inStockOnly: "false" })
        .inStockOnly,
    ).toBeUndefined();
    expect(
      CatalogPublishedProductListQuerySchema.parse({}).inStockOnly,
    ).toBeUndefined();
  });

  it("defaults counted facets for older cached payloads", () => {
    const options = CatalogProductFilterOptionsSchema.parse({
      categories: [],
      colors: ["Black"],
      sizes: ["M"],
      priceRange: null,
    });
    expect(options.colorFacets).toEqual([]);
    expect(options.sizeFacets).toEqual([]);
    expect(options.availability).toEqual({
      publishedProductCount: 0,
      inStockProductCount: 0,
    });
  });
});
