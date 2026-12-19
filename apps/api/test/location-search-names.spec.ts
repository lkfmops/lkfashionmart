import { readFileSync } from "node:fs";
import {
  BANGLADESH_GEOGRAPHY_VERSION,
  BANGLADESH_LOCATION_SEARCH_NAMES,
  BANGLADESH_LOCATION_SEARCH_NAMES_VERSION,
} from "@lkfashionmart/contracts";
import { describe, expect, it } from "vitest";

const dataset = JSON.parse(
  readFileSync(
    new URL(
      "../src/geography/data/bangladesh-2026-10-08.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  datasetVersion: string;
  locations: Array<{ id: string; level: string; sourceUrl: string }>;
};

describe("Bangladesh location search names", () => {
  it("were generated from the current geography dataset", () => {
    expect(dataset.datasetVersion).toBe(BANGLADESH_GEOGRAPHY_VERSION);
    expect(BANGLADESH_LOCATION_SEARCH_NAMES_VERSION).toBe(
      BANGLADESH_GEOGRAPHY_VERSION,
    );
  });

  it("cover exactly the dataset's location ids", () => {
    expect(Object.keys(BANGLADESH_LOCATION_SEARCH_NAMES).sort()).toEqual(
      dataset.locations.map(({ id }) => id).sort(),
    );
    for (const names of Object.values(BANGLADESH_LOCATION_SEARCH_NAMES)) {
      expect(names.length).toBeGreaterThan(0);
    }
  });

  it("use each district's official portal name", () => {
    for (const location of dataset.locations) {
      if (location.level !== "district") continue;
      const portalName = new URL(location.sourceUrl).hostname.split(".")[0]!;
      const names = BANGLADESH_LOCATION_SEARCH_NAMES[location.id]!.map((name) =>
        name.toLowerCase().replace(/[^a-z]/g, ""),
      );
      expect(names, location.sourceUrl).toContain(portalName);
    }
  });
});
