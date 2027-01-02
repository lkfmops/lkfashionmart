import { describe, expect, it } from "vitest";
import type { CatalogBulkCreateInput } from "@lkfashionmart/contracts";
import {
  bulkCreateInputHash,
  bulkSizeSkuCode,
  expandBulkCreate,
} from "./bulk-create.js";

const base: CatalogBulkCreateInput = {
  categoryId: "00000000-0000-4000-8000-000000000001",
  audience: "kids",
  priceBdt: 250,
  stockPerVariant: 100,
  sizes: ["3-4 Years", "10-12 Years"],
  titleTemplate: "{design} Baby Boys Set - {colour}",
  descriptionTemplate: "Boys set with {design} print in {colour}.",
  altTemplate: "LKFM {design} baby boys set {colour} Bangladesh",
  designs: [{ code: "BEEP", name: "Beep Beep Car" }],
  cells: [
    {
      designCode: "BEEP",
      colourCode: "white",
      imageFilename: "beep-white.png",
    },
    {
      designCode: "BEEP",
      colourCode: "black",
      imageFilename: "beep-black.png",
    },
  ],
};

describe("expandBulkCreate", () => {
  it("expands colour-wise products with deterministic slug and SKU", () => {
    const { products, errors } = expandBulkCreate(base);
    expect(errors).toEqual([]);
    expect(products.map((p) => p.slug)).toEqual([
      "beep-beep-car-baby-boys-set-white",
      "beep-beep-car-baby-boys-set-black",
    ]);
    expect(products[0]?.variants.map((v) => v.sku)).toEqual([
      "BEEP-WHT-3-4Y",
      "BEEP-WHT-10-12Y",
    ]);
    expect(products[0]?.title).toBe("Beep Beep Car Baby Boys Set - White");
  });

  it("never auto-suffixes: duplicate slug inside manifest is an error", () => {
    const { errors } = expandBulkCreate({
      ...base,
      designs: [
        { code: "BEEP", name: "Beep Beep Car" },
        { code: "BEEP2", name: "Beep Beep Car" },
      ],
      cells: [
        { designCode: "BEEP", colourCode: "white", imageFilename: "a.png" },
        { designCode: "BEEP2", colourCode: "white", imageFilename: "b.png" },
      ],
    });
    expect(errors.join(" ")).toContain("beep-beep-car-baby-boys-set-white");
    expect(errors.join(" ")).not.toContain("-v2");
  });

  it("rejects unknown colours instead of auto-creating them", () => {
    const { products, errors } = expandBulkCreate({
      ...base,
      cells: [
        { designCode: "BEEP", colourCode: "teal", imageFilename: "a.png" },
      ],
    });
    expect(products).toEqual([]);
    expect(errors.join(" ")).toContain('Unknown colour code "teal"');
  });

  it("requires design and colour placeholders in the title template", () => {
    const { errors } = expandBulkCreate({
      ...base,
      titleTemplate: "Baby Boys Set",
    });
    expect(errors.join(" ")).toContain("{design}");
    expect(errors.join(" ")).toContain("{colour}");
  });

  it("warns on very large initial stock", () => {
    const { warnings } = expandBulkCreate({
      ...base,
      stockPerVariant: 100_000,
    });
    expect(warnings.join(" ")).toContain("units of initial stock");
  });

  it("hash is stable regardless of design/cell order", () => {
    const reordered = { ...base, cells: [...base.cells].reverse() };
    expect(bulkCreateInputHash(reordered)).toBe(bulkCreateInputHash(base));
  });

  it("alt text never carries dimensions or file extensions", () => {
    const { products } = expandBulkCreate({
      ...base,
      altTemplate: "LKFM {design} set {colour} Bangladesh 4000x4000.png",
    });
    expect(products[0]?.altText).toBe(
      "LKFM Beep Beep Car set White Bangladesh",
    );
  });

  it("size SKU codes are compact and stable", () => {
    expect(bulkSizeSkuCode("3-4 Years")).toBe("3-4Y");
    expect(bulkSizeSkuCode("10-12 Years")).toBe("10-12Y");
    expect(bulkSizeSkuCode("XL")).toBe("XL");
  });
});
