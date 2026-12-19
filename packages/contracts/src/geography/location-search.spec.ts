import { describe, expect, it } from "vitest";
import {
  BANGLADESH_LOCATION_SEARCH_NAMES,
  locationMatchesSearch,
  normalizeLocationSearch,
} from "../index.js";

function idsMatching(query: string): string[] {
  return Object.entries(BANGLADESH_LOCATION_SEARCH_NAMES)
    .filter(([, names]) => locationMatchesSearch(query, names))
    .map(([, names]) => names[0]!);
}

describe("Bangladesh location search", () => {
  it("matches Bangla and English names of the same district", () => {
    const dhaka = ["ঢাকা জেলা", "Dhaka"];
    for (const query of ["ঢাকা", "ঢাকা জেলা", "Dhaka", "dhaka", " DHAKA "]) {
      expect(locationMatchesSearch(query, dhaka), query).toBe(true);
    }
  });

  it("matches older and current official spellings", () => {
    expect(idsMatching("Chittagong")).toContain("Chattogram");
    expect(idsMatching("Comilla")).toContain("Cumilla");
    expect(idsMatching("Cumilla")).toContain("Cumilla");
    expect(idsMatching("Jessore")).toContain("Jashore");
    expect(idsMatching("Bogra")).toContain("Bogura");
    expect(idsMatching("Barisal")).toContain("Barishal");
    expect(idsMatching("Barishal")).toContain("Barishal");
  });

  it("tolerates common transliteration and punctuation differences", () => {
    expect(idsMatching("Cox's Bazar")).toContain("Cox's Bazar");
    expect(idsMatching("coxs bazar")).toContain("Cox's Bazar");
    expect(idsMatching("Kishorganj")).toContain("Kishoreganj");
    expect(idsMatching("Chapainawabganj")).toContain("Chapai Nawabganj");
    expect(idsMatching("Moulvi Bazar")).toContain("Moulvibazar");
    expect(idsMatching("Bramanbaria")).toContain("Brahmanbaria");
  });

  it("finds upazilas, including district sadar upazilas", () => {
    expect(idsMatching("Savar")).toContain("Savar");
    expect(idsMatching("Faridpur Sadar")).toContain("Faridpur Sadar");
    expect(idsMatching("Matamuhuri")).toContain("Matamuhuri");
  });

  it("returns nothing for unrelated text", () => {
    expect(idsMatching("London")).toEqual([]);
    expect(idsMatching("zzzz")).toEqual([]);
    expect(
      locationMatchesSearch("ঢাকা", ["চট্টগ্রাম জেলা", "Chattogram"]),
    ).toBe(false);
  });

  it("matches everything for an empty query", () => {
    expect(locationMatchesSearch("", ["ঢাকা জেলা"])).toBe(true);
    expect(locationMatchesSearch("  ", ["ঢাকা জেলা"])).toBe(true);
  });

  it("keeps Bangla vowel signs when normalizing", () => {
    expect(normalizeLocationSearch("ঢাকা জেলা")).toBe("ঢাকাজেলা");
  });
});
