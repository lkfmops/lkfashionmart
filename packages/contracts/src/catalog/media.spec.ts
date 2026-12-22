import { describe, expect, it } from "vitest";
import { CatalogMediaAltTextUpdateInputSchema } from "./media.js";

describe("CatalogMediaAltTextUpdateInputSchema", () => {
  it("trims alt text the same way uploads do", () => {
    expect(
      CatalogMediaAltTextUpdateInputSchema.parse({
        altText: "  White Black Dot Baby Girls Set  ",
      }),
    ).toEqual({ altText: "White Black Dot Baby Girls Set" });
  });

  it("rejects empty and over-long alt text", () => {
    expect(
      CatalogMediaAltTextUpdateInputSchema.safeParse({ altText: "   " })
        .success,
    ).toBe(false);
    expect(
      CatalogMediaAltTextUpdateInputSchema.safeParse({
        altText: "a".repeat(501),
      }).success,
    ).toBe(false);
  });

  it("rejects fields other than alt text", () => {
    expect(
      CatalogMediaAltTextUpdateInputSchema.safeParse({
        altText: "Front view",
        sortOrder: 0,
      }).success,
    ).toBe(false);
  });
});
