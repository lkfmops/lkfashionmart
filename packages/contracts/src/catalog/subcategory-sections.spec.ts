import { describe, expect, it } from "vitest";
import type { CatalogPublishedCategoryOption } from "./products.js";
import {
  categorySlugFromHref,
  directSectionProductCount,
  navSubcategoryOptions,
  subcategoryOptions,
} from "./subcategory-sections.js";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function category(
  overrides: Partial<CatalogPublishedCategoryOption> &
    Pick<CatalogPublishedCategoryOption, "id" | "name" | "slug">,
): CatalogPublishedCategoryOption {
  return {
    parentId: null,
    path: overrides.name,
    isLeaf: true,
    publishedProductCount: 0,
    inStockProductCount: 0,
    ...overrides,
  };
}

const kids = category({
  id: id(1),
  name: "Kids",
  slug: "kids",
  isLeaf: false,
  publishedProductCount: 120,
});
const boys = category({
  id: id(2),
  name: "Boys",
  slug: "boys",
  parentId: kids.id,
  publishedProductCount: 112,
});
const girls = category({
  id: id(3),
  name: "Girls",
  slug: "girls",
  parentId: kids.id,
  publishedProductCount: 8,
});
const kidsCombos = category({
  id: id(4),
  name: "Kids Combos",
  slug: "kids-combos",
  parentId: kids.id,
  membershipRule: "combo_products",
  publishedProductCount: 2,
});
const emptyChild = category({
  id: id(5),
  name: "Newborn",
  slug: "newborn",
  parentId: kids.id,
  publishedProductCount: 0,
});
const jacket = category({
  id: id(6),
  name: "Jacket",
  slug: "jacket",
  publishedProductCount: 10,
});
const categories = [kids, boys, girls, kidsCombos, emptyChild, jacket];

describe("subcategoryOptions", () => {
  it("returns stocked direct children in API order, hiding empty ones", () => {
    expect(subcategoryOptions(categories, kids.id)).toEqual([
      boys,
      girls,
      kidsCombos,
    ]);
  });

  it("returns none for a leaf category", () => {
    expect(subcategoryOptions(categories, boys.id)).toEqual([]);
    expect(subcategoryOptions(categories, jacket.id)).toEqual([]);
  });
});

describe("categorySlugFromHref", () => {
  it("reads the slug from a category href", () => {
    expect(categorySlugFromHref("/shop/categories/kids")).toBe("kids");
    expect(categorySlugFromHref("/shop/categories/kids-combos/")).toBe(
      "kids-combos",
    );
    expect(categorySlugFromHref("/shop/categories/kids?sort=newest")).toBe(
      "kids",
    );
  });

  it("rejects non-category hrefs", () => {
    expect(categorySlugFromHref("/shop")).toBeNull();
    expect(categorySlugFromHref("/shop/categories")).toBeNull();
    expect(categorySlugFromHref("/shop/categories/kids/boys")).toBeNull();
    expect(
      categorySlugFromHref("https://example.com/shop/categories/kids"),
    ).toBeNull();
    expect(categorySlugFromHref("/about")).toBeNull();
  });
});

describe("navSubcategoryOptions", () => {
  it("offers the stocked children of the linked category", () => {
    expect(navSubcategoryOptions(categories, "/shop/categories/kids")).toEqual([
      boys,
      girls,
      kidsCombos,
    ]);
  });

  it("offers none for leaf or non-category nav items", () => {
    expect(
      navSubcategoryOptions(categories, "/shop/categories/jacket"),
    ).toEqual([]);
    expect(navSubcategoryOptions(categories, "/shop")).toEqual([]);
    expect(
      navSubcategoryOptions(categories, "/shop/categories/missing"),
    ).toEqual([]);
  });
});

describe("directSectionProductCount", () => {
  it("is zero when manual children cover the parent (virtual overlap ignored)", () => {
    expect(
      directSectionProductCount(120, [
        { category: boys, totalCount: 112 },
        { category: girls, totalCount: 8 },
        { category: kidsCombos, totalCount: 2 },
      ]),
    ).toBe(0);
  });

  it("counts products outside the manual children, never negative", () => {
    expect(
      directSectionProductCount(125, [
        { category: boys, totalCount: 112 },
        { category: girls, totalCount: 8 },
      ]),
    ).toBe(5);
    expect(
      directSectionProductCount(100, [{ category: boys, totalCount: 112 }]),
    ).toBe(0);
  });
});
