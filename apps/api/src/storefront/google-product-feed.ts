import type { PublicDeliveryTariff } from "@lkfashionmart/contracts";
import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import { mapProductFeed, type ProductFeedItem } from "./product-feed.js";

// RSS 2.0 with the Google namespace, per Merchant Center's product data
// specification: https://support.google.com/merchants/answer/7052112
export function buildGoogleProductFeedXml(
  products: readonly CatalogProductDetail[],
  options: {
    origin: string;
    brand: string;
    shipping?: PublicDeliveryTariff;
  },
): string {
  return serializeGoogleProductFeed(
    mapProductFeed(products, options).items,
    options,
  );
}

export function serializeGoogleProductFeed(
  items: readonly ProductFeedItem[],
  {
    origin,
    brand,
    shipping,
  }: { origin: string; brand: string; shipping?: PublicDeliveryTariff },
): string {
  const channel = [
    element("title", brand),
    element("link", origin),
    element("description", `${brand} product feed`),
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "<channel>",
    ...channel,
    ...items.map((item) => serializeItem(item, shipping)),
    "</channel>",
    "</rss>",
    "",
  ].join("\n");
}

function serializeItem(
  item: ProductFeedItem,
  shipping?: PublicDeliveryTariff,
): string {
  const fields: [string, string][] = [
    ["g:id", item.id],
    ["g:title", item.title],
    ["g:description", item.description],
    ["g:link", item.link],
    ["g:image_link", item.imageLink],
    ...item.additionalImageLinks.map((url): [string, string] => [
      "g:additional_image_link",
      url,
    ]),
    // Google uses underscores where Meta/TikTok use spaces.
    ["g:availability", item.inStock ? "in_stock" : "out_of_stock"],
    ["g:price", item.price],
    ["g:sale_price", item.salePrice],
    ["g:brand", item.brand],
    ["g:condition", item.condition],
    ["g:mpn", item.mpn],
    ["g:gtin", item.gtin ?? ""],
    // No GTIN exists for these items; say so instead of omitting silently.
    ["g:identifier_exists", item.gtin ? "" : "no"],
    ["g:item_group_id", item.itemGroupId],
    ["g:color", item.color],
    ["g:size", item.size],
    ["g:gender", item.gender],
    ["g:age_group", item.ageGroup],
    ["g:product_type", item.productType],
    ["g:google_product_category", item.googleProductCategory],
    ["g:material", item.material],
  ];
  const body = [
    ...fields
      .filter(([, value]) => value !== "")
      .map(([name, value]) => `  ${element(name, value)}`),
    ...shippingElements(shipping),
  ].join("\n");
  return `<item>\n${body}\n</item>`;
}

const ZONE_SERVICE: Record<string, string> = {
  inside_dhaka: "Inside Dhaka",
  suburban: "Suburban",
  outside_dhaka: "Outside Dhaka",
};

/**
 * Bangladesh shipping from the active admin tariff — the same source as
 * checkout quotes, /delivery and product schema. Every tariff zone is
 * emitted with its fee; transit times are included only where admin has
 * a confirmed estimate, never invented for zones without one (suburban).
 * This makes the feed a Bangladesh (BD/BDT) primary feed; target
 * country/feed label are set on the Merchant Center data source itself.
 */
function shippingElements(shipping?: PublicDeliveryTariff): string[] {
  return (shipping?.zones ?? []).map((zone) =>
    [
      "  <g:shipping>",
      `    ${element("g:country", "BD")}`,
      `    ${element("g:service", ZONE_SERVICE[zone.zone] ?? zone.zone)}`,
      `    ${element("g:price", `${zone.feeBdt.toFixed(2)} BDT`)}`,
      ...(zone.estimate
        ? [
            `    ${element("g:min_transit_time", String(zone.estimate.minDays))}`,
            `    ${element("g:max_transit_time", String(zone.estimate.maxDays))}`,
          ]
        : []),
      "  </g:shipping>",
    ].join("\n"),
  );
}

function element(name: string, value: string): string {
  return `<${name}>${escapeXml(value)}</${name}>`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
