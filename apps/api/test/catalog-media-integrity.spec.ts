import { describe, expect, it } from "vitest";
import { classifyDerivative } from "../src/catalog/media/catalog-media-integrity.js";

const manifest = { sha256: "a".repeat(64), sizeBytes: 1234 };

describe("catalog media integrity", () => {
  it("accepts an object with the manifest's size and digest metadata", () => {
    expect(
      classifyDerivative(manifest, {
        sizeBytes: 1234,
        metadata: { "content-sha256": "a".repeat(64) },
      }),
    ).toBe("ok");
  });

  it("matches metadata names case-insensitively", () => {
    expect(
      classifyDerivative(manifest, {
        sizeBytes: 1234,
        metadata: { "Content-Sha256": "a".repeat(64) },
      }),
    ).toBe("ok");
  });

  it("reports a missing object", () => {
    expect(classifyDerivative(manifest, null)).toBe("missing");
  });

  it("reports a truncated or different object by size", () => {
    expect(
      classifyDerivative(manifest, {
        sizeBytes: 1000,
        metadata: { "content-sha256": "a".repeat(64) },
      }),
    ).toBe("size_mismatch");
  });

  it("reports a copy that dropped the content-address metadata", () => {
    expect(
      classifyDerivative(manifest, { sizeBytes: 1234, metadata: {} }),
    ).toBe("digest_metadata_missing");
  });

  it("reports metadata for a different image", () => {
    expect(
      classifyDerivative(manifest, {
        sizeBytes: 1234,
        metadata: { "content-sha256": "b".repeat(64) },
      }),
    ).toBe("digest_metadata_mismatch");
  });
});
