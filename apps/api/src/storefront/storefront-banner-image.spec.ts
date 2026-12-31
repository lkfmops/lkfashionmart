import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processStorefrontBannerImage } from "./storefront-banner-image.js";

describe("processStorefrontBannerImage", () => {
  it("pre-generates responsive variants narrower than the banner", async () => {
    const source = await sharp({
      create: {
        width: 2000,
        height: 900,
        channels: 3,
        background: { r: 90, g: 30, b: 30 },
      },
    })
      .png()
      .toBuffer();

    const processed = await processStorefrontBannerImage({
      buffer: source,
      size: source.byteLength,
    });

    expect(processed.width).toBe(2000);
    expect(processed.variants.map((variant) => variant.width)).toEqual([
      640, 828, 1080, 1440, 1920,
    ]);
    for (const variant of processed.variants) {
      expect(variant.height).toBe(Math.round((variant.width * 900) / 2000));
      expect(variant.body.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(variant.body.byteLength).toBeLessThan(processed.body.byteLength);
    }
  });
});
