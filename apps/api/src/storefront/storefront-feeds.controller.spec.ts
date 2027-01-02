import { describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import type { CatalogService } from "../catalog/catalog.service.js";
import type { DeliveryService } from "../delivery/delivery.service.js";
import { StorefrontFeedsController } from "./storefront-feeds.controller.js";
import type { StorefrontSettingsService } from "./storefront.service.js";

function fakeResponse(): Response {
  return { setHeader: vi.fn() } as unknown as Response;
}

describe("StorefrontFeedsController feed cache", () => {
  it("keys the cache by feed, so Meta and TikTok CSVs never answer for each other", async () => {
    const listPublishedDetails = vi.fn(async () => []);
    const controller = new StorefrontFeedsController(
      { listPublishedDetails } as unknown as CatalogService,
      {
        getPublicSettings: async () => ({ siteName: "LK Fashion Mart" }),
      } as unknown as StorefrontSettingsService,
      {} as unknown as DeliveryService,
    );

    // Sequential fetches inside one cache window: this is the exact
    // ordering that returned the wrong channel's CSV before the fix,
    // because both feeds share the text/csv content type.
    const meta = await controller.getMetaCatalog(fakeResponse());
    const tiktok = await controller.getTikTokCatalog(fakeResponse());
    const metaAgain = await controller.getMetaCatalog(fakeResponse());
    const tiktokAgain = await controller.getTikTokCatalog(fakeResponse());

    expect(meta.split("\n")[0]).toContain("id,item_group_id");
    expect(tiktok.split("\n")[0]).toContain("sku_id,item_group_id");
    expect(metaAgain).toBe(meta);
    expect(tiktokAgain).toBe(tiktok);
    // One build per feed; repeats are served from that feed's own cache.
    expect(listPublishedDetails).toHaveBeenCalledTimes(2);
  });
});
