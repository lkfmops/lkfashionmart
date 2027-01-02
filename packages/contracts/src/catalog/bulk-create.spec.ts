import { describe, expect, it, vi } from "vitest";
import {
  cleanBulkAltText,
  matchBulkCreateImageFiles,
  mergeBulkCreateImageSelection,
  removeBulkCreateImageSelection,
  runBulkImageUploads,
} from "./bulk-create.js";

const colours = [
  "white",
  "sky-blue",
  "navy-blue",
  "red",
  "sunshine-yellow",
  "mint-sage-green",
  "black",
  "grey-melange",
];

describe("matchBulkCreateImageFiles", () => {
  it("maps all 8 black-cat filenames to their garment colour, not the design colour", () => {
    const files = colours.map(
      (colour) =>
        `lkfm-kids-${colour}-oversized-tshirt-short-pant-set-black-cat-stretching-print-bangladesh-4000x4000.png`,
    );
    const { matched, unmatched } = matchBulkCreateImageFiles(files, [
      { code: "BCAT", name: "Black Cat Stretch" },
    ]);
    expect(unmatched).toEqual([]);
    for (const colour of colours) {
      expect(matched.get(`BCAT/${colour}`)).toContain(`kids-${colour}-`);
    }
    // The original flaw: Black cell stole the White file.
    expect(matched.get("BCAT/black")).toContain("kids-black-");
    expect(matched.get("BCAT/white")).toContain("kids-white-");
  });

  it("maps beep-beep filenames by garment colour segment", () => {
    const files = colours.map(
      (colour) =>
        `lkfm-kids-${colour}-tshirt-short-pant-set-beep-beep-smiling-car-print-bangladesh-4000x4000.png`,
    );
    const { matched, unmatched } = matchBulkCreateImageFiles(files, [
      { code: "BEEP", name: "Beep Beep Car" },
    ]);
    expect(unmatched).toEqual([]);
    expect(matched.size).toBe(8);
    expect(matched.get("BEEP/navy-blue")).toContain("kids-navy-blue-");
    expect(matched.get("BEEP/mint-sage-green")).toContain(
      "kids-mint-sage-green-",
    );
  });

  it("design names containing red/white do not steal cells", () => {
    const { matched, unmatched } = matchBulkCreateImageFiles(
      [
        "lkfm-kids-black-tshirt-short-pant-set-red-cherry-print-bangladesh.png",
        "lkfm-kids-red-tshirt-short-pant-set-red-cherry-print-bangladesh.png",
        "lkfm-kids-sky-blue-tshirt-short-pant-set-white-dot-print-bangladesh.png",
        "lkfm-kids-white-tshirt-short-pant-set-white-dot-print-bangladesh.png",
      ],
      [
        { code: "RCHERRY", name: "Red Cherry" },
        { code: "WDOT", name: "White Dot" },
      ],
    );
    expect(unmatched).toEqual([]);
    expect(matched.get("RCHERRY/black")).toContain("kids-black-");
    expect(matched.get("RCHERRY/red")).toContain("kids-red-");
    expect(matched.get("WDOT/sky-blue")).toContain("kids-sky-blue-");
    expect(matched.get("WDOT/white")).toContain("kids-white-");
  });

  it("supports colour beside design name/code and longest colour wins", () => {
    const { matched, unmatched } = matchBulkCreateImageFiles(
      [
        "black-cat-stretch-navy-blue.png",
        "BCAT-mint-sage-green.png",
        "grey-melange-black-cat-stretch.png",
      ],
      [{ code: "BCAT", name: "Black Cat Stretch" }],
    );
    expect(unmatched).toEqual([]);
    expect(matched.get("BCAT/navy-blue")).toBe(
      "black-cat-stretch-navy-blue.png",
    );
    expect(matched.get("BCAT/mint-sage-green")).toBe(
      "BCAT-mint-sage-green.png",
    );
    expect(matched.get("BCAT/grey-melange")).toBe(
      "grey-melange-black-cat-stretch.png",
    );
  });

  it("ambiguous, colourless and duplicate files stay unmatched", () => {
    const { matched, unmatched } = matchBulkCreateImageFiles(
      [
        "black-cat-stretch.png",
        "random-photo.png",
        "lkfm-kids-white-set-black-cat-stretch-a.png",
        "lkfm-kids-white-set-black-cat-stretch-b.png",
      ],
      [{ code: "BCAT", name: "Black Cat Stretch" }],
    );
    expect(matched.size).toBe(0);
    expect(unmatched).toHaveLength(4);
  });
});

describe("cleanBulkAltText", () => {
  it("strips dimensions and file extensions", () => {
    expect(
      cleanBulkAltText(
        "LKFM kids white set black cat stretching print Bangladesh 4000x4000.png",
      ),
    ).toBe("LKFM kids white set black cat stretching print Bangladesh");
    expect(cleanBulkAltText("Red set 1200 × 1600 photo.webp")).toBe(
      "Red set photo",
    );
  });
});

describe("runBulkImageUploads", () => {
  it("never exceeds media concurrency and retries capacity errors with backoff", async () => {
    let active = 0;
    let peak = 0;
    const attempts = new Map<string, number>();
    const sleep = vi.fn(async (_ms: number) => undefined);
    const results = await runBulkImageUploads(
      ["a", "b", "c", "d", "e", "f", "g", "h"],
      async (item) => {
        active += 1;
        peak = Math.max(peak, active);
        await Promise.resolve();
        active -= 1;
        const count = (attempts.get(item) ?? 0) + 1;
        attempts.set(item, count);
        // Every image is capacity-rejected once, like the real batch.
        return count === 1
          ? { ok: false, status: 429, error: "capacity busy" }
          : { ok: true };
      },
      { sleep, random: () => 0 },
    );
    expect(peak).toBeLessThanOrEqual(2);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(results.every((result) => result.attempts === 2)).toBe(true);
    expect(sleep).toHaveBeenCalledWith(1_000);
  });

  it("caps requested concurrency at the pipeline limit", async () => {
    let active = 0;
    let peak = 0;
    await runBulkImageUploads(
      [1, 2, 3, 4],
      async () => {
        active += 1;
        peak = Math.max(peak, active);
        await Promise.resolve();
        active -= 1;
        return { ok: true };
      },
      { concurrency: 4 },
    );
    expect(peak).toBeLessThanOrEqual(2);
  });

  it("does not retry final errors and reports per-item failure", async () => {
    const sleep = vi.fn(async (_ms: number) => undefined);
    const results = await runBulkImageUploads(
      ["bad", "flaky"],
      async (item) =>
        item === "bad"
          ? { ok: false, status: 400, error: "invalid image" }
          : { ok: false, status: 503, error: "unavailable" },
      { sleep, random: () => 0, maxAttempts: 3 },
    );
    expect(results[0]).toMatchObject({ ok: false, attempts: 1 });
    expect(results[1]).toMatchObject({ ok: false, attempts: 3 });
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1_000, 2_000]);
  });

  it("retries network throws", async () => {
    let count = 0;
    const results = await runBulkImageUploads(
      ["x"],
      async () => {
        count += 1;
        if (count === 1) throw new Error("network down");
        return { ok: true };
      },
      { sleep: async () => undefined, random: () => 0 },
    );
    expect(results[0]).toMatchObject({ ok: true, attempts: 2 });
  });
});

describe("mergeBulkCreateImageSelection", () => {
  const file = (name: string, size = 100, lastModified = 1) => ({
    name,
    size,
    lastModified,
  });
  const round = (design: string) =>
    colours.map((colour) =>
      file(
        `lkfm-kids-${colour}-regular-fit-tshirt-short-pant-set-${design}-print-bangladesh.png`,
      ),
    );

  it("accumulates 8 + 8 + 8 picks into one 24-file selection", () => {
    let selection = mergeBulkCreateImageSelection([], round("giraffe-peeking"));
    selection = mergeBulkCreateImageSelection(
      selection.files,
      round("marvel-avengers"),
    );
    selection = mergeBulkCreateImageSelection(
      selection.files,
      round("minecraft"),
    );
    expect(selection.files).toHaveLength(24);
    expect(selection.added).toHaveLength(8);
    expect(selection.duplicates).toEqual([]);
  });

  it("accepts one large 72-file selection", () => {
    const incoming = Array.from({ length: 72 }, (_, i) =>
      file(`design-${i}.png`, 100 + i),
    );
    const selection = mergeBulkCreateImageSelection([], incoming);
    expect(selection.files).toHaveLength(72);
    expect(selection.duplicates).toEqual([]);
  });

  it("ignores duplicate picks by name+size+lastModified and counts them", () => {
    const first = round("giraffe-peeking");
    const selection = mergeBulkCreateImageSelection(first, [
      ...first,
      file("lkfm-kids-white-set-new-design.png"),
    ]);
    expect(selection.files).toHaveLength(9);
    expect(selection.added).toHaveLength(1);
    expect(selection.duplicates).toHaveLength(8);
  });

  it("keeps same-name files that differ in size or modified time", () => {
    const selection = mergeBulkCreateImageSelection(
      [file("a.png", 100, 1)],
      [file("a.png", 200, 1), file("a.png", 100, 2)],
    );
    expect(selection.files).toHaveLength(3);
    expect(selection.duplicates).toEqual([]);
  });

  it("matching works after accumulation across rounds, unmatched listed", () => {
    let selection = mergeBulkCreateImageSelection(
      [],
      colours.map((colour) =>
        file(`lkfm-kids-${colour}-set-black-cat-stretching.png`),
      ),
    );
    selection = mergeBulkCreateImageSelection(selection.files, [
      ...colours.map((colour) =>
        file(`lkfm-kids-${colour}-set-beep-beep-car.png`),
      ),
      file("random-photo.png"),
    ]);
    const { matched, unmatched } = matchBulkCreateImageFiles(
      selection.files.map((f) => f.name),
      [
        { code: "BCAT", name: "Black Cat Stretch" },
        { code: "BEEP", name: "Beep Beep Car" },
      ],
    );
    expect(matched.size).toBe(16);
    expect(unmatched).toEqual(["random-photo.png"]);
  });

  it("removes one file and clear-all is an empty selection", () => {
    const files = round("giraffe-peeking");
    const afterRemove = removeBulkCreateImageSelection(files, files[3]!);
    expect(afterRemove).toHaveLength(7);
    expect(afterRemove).not.toContain(files[3]);
    // Removing a file that is not selected changes nothing.
    expect(
      removeBulkCreateImageSelection(afterRemove, file("nope.png")),
    ).toHaveLength(7);
  });
});
