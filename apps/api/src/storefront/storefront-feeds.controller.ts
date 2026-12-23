import { Controller, Get, Logger, Res } from "@nestjs/common";
import { AllowAnonymous } from "@thallesp/nestjs-better-auth";
import type { Response } from "express";
import { CatalogService } from "../catalog/catalog.service.js";
import { DeliveryService } from "../delivery/delivery.service.js";
import { getStorefrontOrigin } from "../platform/config/storefront-origin.js";
import { serializeGoogleProductFeed } from "./google-product-feed.js";
import { serializeMetaCatalog } from "./meta-catalog-feed.js";
import { mapProductFeed, type ProductFeedItem } from "./product-feed.js";
import { StorefrontSettingsService } from "./storefront.service.js";
import { serializeTikTokCatalog } from "./tiktok-catalog-feed.js";

@Controller("storefront/feeds")
export class StorefrontFeedsController {
  private readonly logger = new Logger(StorefrontFeedsController.name);

  constructor(
    private readonly catalog: CatalogService,
    private readonly settings: StorefrontSettingsService,
    private readonly delivery: DeliveryService,
  ) {}

  /**
   * Scheduled data feeds for Meta Commerce Manager, Google Merchant Center
   * and TikTok Catalog, all serialized from the same mapped items. Any
   * failure must surface as an error response: a partial 200 would make the
   * channel delete missing items. Headers are set only after the feed is
   * built so errors are never cached.
   */
  @Get("meta-catalog.csv")
  @AllowAnonymous()
  async getMetaCatalog(
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    return this.buildFeed(response, "text/csv; charset=utf-8", (items) =>
      serializeMetaCatalog(items),
    );
  }

  @Get("google-products.xml")
  @AllowAnonymous()
  async getGoogleProducts(
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    // Only the Google feed carries shipping; Meta/TikTok must not fail
    // because the delivery tariff is unavailable.
    const shipping = await this.delivery.getPublicTariff();
    return this.buildFeed(
      response,
      "application/xml; charset=utf-8",
      (items, options) =>
        serializeGoogleProductFeed(items, { ...options, shipping }),
    );
  }

  @Get("tiktok-catalog.csv")
  @AllowAnonymous()
  async getTikTokCatalog(
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    return this.buildFeed(response, "text/csv; charset=utf-8", (items) =>
      serializeTikTokCatalog(items),
    );
  }

  private async buildFeed(
    response: Response,
    contentType: string,
    serialize: (
      items: readonly ProductFeedItem[],
      options: { origin: string; brand: string },
    ) => string,
  ): Promise<string> {
    const [products, settings] = await Promise.all([
      this.catalog.listPublishedDetails(),
      this.settings.getPublicSettings(),
    ]);
    const options = {
      origin: getStorefrontOrigin(),
      brand: settings.siteName,
    };
    const feed = mapProductFeed(products, options);
    if (feed.excluded.length > 0) {
      // Excluded items vanish from every channel; log which and why so the
      // catalog data (usually a missing/small image) can be fixed in admin.
      this.logger.warn(
        `Product feed excluded ${feed.excluded.length} item(s): ${feed.excluded
          .map(
            ({ productSlug, sku, reason }) =>
              `${productSlug}${sku ? `/${sku}` : ""} (${reason})`,
          )
          .join(", ")}`,
      );
    }
    const body = serialize(feed.items, options);
    response.setHeader("Content-Type", contentType);
    response.setHeader("Cache-Control", "public, max-age=300");
    return body;
  }
}
