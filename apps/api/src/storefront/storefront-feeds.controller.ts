import { Controller, Get, Logger, Res } from "@nestjs/common";
import { AllowAnonymous } from "@thallesp/nestjs-better-auth";
import type { Response } from "express";
import { CatalogService } from "../catalog/catalog.service.js";
import { DeliveryService } from "../delivery/delivery.service.js";
import { getStorefrontOrigin } from "../platform/config/storefront-origin.js";
import { serializeGoogleProductFeed } from "./google-product-feed.js";
import { serializeMetaCatalog } from "./meta-catalog-feed.js";
import {
  buildFeedHealth,
  mapProductFeed,
  type FeedHealth,
  type ProductFeedItem,
} from "./product-feed.js";
import { StorefrontSettingsService } from "./storefront.service.js";
import { serializeTikTokCatalog } from "./tiktok-catalog-feed.js";

@Controller("storefront/feeds")
export class StorefrontFeedsController {
  private readonly logger = new Logger(StorefrontFeedsController.name);
  // Feed generation loads every published product detail (N+1 by
  // design of the detail loader); channels fetch hourly/daily and the
  // response already allows 5-minute caching, so cache the built body
  // for the same window instead of regenerating per request. Health
  // stays uncached and always fresh.
  private readonly feedCache = new Map<
    string,
    { body: string; expiresAt: number }
  >();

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
    return this.buildFeed(
      response,
      "meta-catalog.csv",
      "text/csv; charset=utf-8",
      (items) => serializeMetaCatalog(items),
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
      "google-products.xml",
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
    return this.buildFeed(
      response,
      "tiktok-catalog.csv",
      "text/csv; charset=utf-8",
      (items) => serializeTikTokCatalog(items),
    );
  }

  /**
   * Autonomous sync check: one JSON view of feed completeness and delivery
   * estimate coverage, for scheduled monitoring instead of manual channel
   * inspection. Same source data as the feeds themselves.
   */
  @Get("health.json")
  @AllowAnonymous()
  async getFeedHealth(
    @Res({ passthrough: true }) response: Response,
  ): Promise<FeedHealth & { generatedAt: string }> {
    const [products, settings, shipping] = await Promise.all([
      this.catalog.listPublishedDetails(),
      this.settings.getPublicSettings(),
      this.delivery.getPublicTariff(),
    ]);
    const options = {
      origin: getStorefrontOrigin(),
      brand: settings.siteName,
    };
    const health = buildFeedHealth(mapProductFeed(products, options), {
      brand: settings.siteName,
      shippingZones: shipping.zones,
    });
    response.setHeader("Cache-Control", "no-store");
    return { ...health, generatedAt: new Date().toISOString() };
  }

  private async buildFeed(
    response: Response,
    // Cache key is the feed route/name, never the content type: Meta and
    // TikTok are both text/csv, so keying by content type made whichever
    // feed built last answer for both within the cache window (P1-13).
    feedName: string,
    contentType: string,
    serialize: (
      items: readonly ProductFeedItem[],
      options: { origin: string; brand: string },
    ) => string,
  ): Promise<string> {
    const cached = this.feedCache.get(feedName);
    if (cached && cached.expiresAt > Date.now()) {
      response.setHeader("Content-Type", contentType);
      response.setHeader("Cache-Control", "public, max-age=300");
      return cached.body;
    }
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
    this.feedCache.set(feedName, {
      body,
      expiresAt: Date.now() + 300_000,
    });
    response.setHeader("Content-Type", contentType);
    response.setHeader("Cache-Control", "public, max-age=300");
    return body;
  }
}
