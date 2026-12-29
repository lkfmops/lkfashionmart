import { describe, expect, it } from "vitest";
import {
  getAvailableComboFacetValues,
  type CatalogCombo,
} from "@lkfashionmart/contracts";
import {
  assertComboSelections,
  comboHasAvailableSet,
} from "./catalog-combo.helpers.js";

const productId = "00000000-0000-4000-8000-000000000101";
const firstComponentId = "00000000-0000-4000-8000-000000000201";
const secondComponentId = "00000000-0000-4000-8000-000000000202";
const variantId = "00000000-0000-4000-8000-000000000301";

function fixedCombo(availableQuantity: number): CatalogCombo {
  const variant = {
    variantId,
    color: "Black",
    sizeLabel: "M",
    price: { amountBdt: 900 },
    compareAtPrice: null,
    inStock: availableQuantity > 0,
    availableQuantity,
  };
  return {
    selectionMode: "fixed_combo",
    price: { amountBdt: 1500 },
    compareAtPrice: null,
    itemCount: 2,
    revision: 1,
    components: [
      {
        id: firstComponentId,
        productId,
        productName: "Basic Tee",
        fixedColor: "Black",
        variants: [variant],
      },
      {
        id: secondComponentId,
        productId,
        productName: "Basic Tee",
        fixedColor: "Black",
        variants: [variant],
      },
    ],
  };
}

describe("combo selection policies", () => {
  it("counts repeated fixed pieces against the same variant's stock", () => {
    const combo = fixedCombo(1);
    const selections = [
      { componentId: firstComponentId, variantId },
      { componentId: secondComponentId, variantId },
    ];

    expect(comboHasAvailableSet(combo)).toBe(false);
    expect(() => assertComboSelections(combo, selections)).toThrow(
      "The selected quantities exceed available stock.",
    );
  });

  it("allows a repeated fixed variant only when the full set is in stock", () => {
    const combo = fixedCombo(2);
    const selections = [
      { componentId: firstComponentId, variantId },
      { componentId: secondComponentId, variantId },
    ];

    expect(comboHasAvailableSet(combo)).toBe(true);
    expect(assertComboSelections(combo, selections)).toEqual([
      { componentId: firstComponentId, selectionIndex: 0, variantId },
      { componentId: secondComponentId, selectionIndex: 1, variantId },
    ]);
    expect(() => assertComboSelections(combo, selections, 2)).toThrow(
      "The selected quantities exceed available stock.",
    );
  });
});

describe("available combo facet values", () => {
  const variant = (
    id: string,
    color: string,
    sizeLabel: string,
    availableQuantity: number,
  ) => ({
    variantId: id,
    color,
    sizeLabel,
    price: { amountBdt: 900 },
    compareAtPrice: null,
    inStock: availableQuantity > 0,
    availableQuantity,
  });
  const component = (
    id: string,
    fixedColor: string | null,
    variants: ReturnType<typeof variant>[],
  ) => ({
    id,
    productId,
    productName: "Source",
    fixedColor,
    variants,
  });
  const base = {
    price: { amountBdt: 1500 },
    compareAtPrice: null,
    revision: 1,
  };

  it("lists only fixed sizes with a complete set in stock (Navy-like)", () => {
    const combo: CatalogCombo = {
      ...base,
      selectionMode: "fixed_combo",
      itemCount: 2,
      components: [
        component(firstComponentId, "Navy", [
          variant("v1", "Navy", "M", 5),
          variant("v2", "Navy", "XL", 1),
          variant("v3", "Navy", "XXL", 0),
        ]),
        component(secondComponentId, "Navy", [
          variant("v4", "Navy", "M", 0),
          variant("v5", "Navy", "XL", 2),
          variant("v6", "Navy", "XXL", 5),
        ]),
      ],
    };
    expect(getAvailableComboFacetValues(combo)).toEqual({
      hasAvailableSet: true,
      sizes: ["XL"],
      colors: ["Navy"],
    });
  });

  it("requires itemCount units at one size for mix-colours-one-size", () => {
    const combo: CatalogCombo = {
      ...base,
      selectionMode: "mix_colors_one_size",
      itemCount: 2,
      components: [
        component(firstComponentId, null, [
          variant("v1", "Black", "M", 1),
          variant("v2", "Red", "L", 1),
          variant("v3", "White", "L", 1),
          variant("v4", "Teal", "XXL", 0),
        ]),
      ],
    };
    expect(getAvailableComboFacetValues(combo)).toEqual({
      hasAvailableSet: true,
      sizes: ["L"],
      colors: ["Red", "White"],
    });
  });

  it("lists in-stock sizes for mix-sizes only when a full set exists", () => {
    const combo: CatalogCombo = {
      ...base,
      selectionMode: "mix_sizes_and_colors",
      itemCount: 2,
      components: [
        component(firstComponentId, null, [
          variant("v1", "Black", "M", 1),
          variant("v2", "Red", "XXL", 0),
        ]),
      ],
    };
    expect(getAvailableComboFacetValues(combo)).toEqual({
      hasAvailableSet: false,
      sizes: [],
      colors: [],
    });
    combo.components[0]!.variants.push(variant("v3", "White", "L", 1));
    expect(getAvailableComboFacetValues(combo)).toEqual({
      hasAvailableSet: true,
      sizes: ["M", "L"],
      colors: ["Black", "White"],
    });
  });
});
