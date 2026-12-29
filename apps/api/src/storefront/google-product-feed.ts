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
    // identifier_exists=no only when no identifier exists at all;
    // brand+MPN (SKU) is an identifier, so claiming "no" contradicts it.
    ["g:identifier_exists", item.gtin || item.mpn ? "" : "no"],
    ["g:item_group_id", item.itemGroupId],
    [
      "g:item_group_title",
      item.variantOptions.length > 0 ? item.itemGroupTitle : "",
    ],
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
    ...item.variantOptions.map(({ name, value }) =>
      [
        "  <g:variant_option>",
        `    ${element("g:name", name)}`,
        `    ${element("g:value", value)}`,
        "  </g:variant_option>",
      ].join("\n"),
    ),
    ...item.productDetails.map(({ section, name, value }) =>
      [
        "  <g:product_detail>",
        `    ${element("g:section_name", section)}`,
        `    ${element("g:attribute_name", name)}`,
        `    ${element("g:attribute_value", value)}`,
        "  </g:product_detail>",
      ].join("\n"),
    ),
    ...shippingElements(shipping),
  ].join("\n");
  return `<item>\n${body}\n</item>`;
}

/**
 * Bangladesh shipping from the active admin tariff — the same source as
 * checkout quotes, /delivery and product schema. Google feed shipping
 * has no BD region targeting here, so multiple zone rates for one
 * country are ambiguous. Emit one conservative countrywide rate:
 * highest zone fee, widest confirmed transit window (unconfirmed zones
 * never invent a transit time). This aligns with Merchant Center
 * countrywide shipping settings; exact per-zone fees stay visible on
 * the PDP, /delivery and checkout.
 */
function shippingElements(shipping?: PublicDeliveryTariff): string[] {
  const zones = shipping?.zones ?? [];
  if (zones.length === 0) return [];
  const estimates = zones
    .map((zone) => zone.estimate)
    .filter((estimate) => estimate !== null);
  const fee = Math.max(...zones.map((zone) => zone.feeBdt));
  return [
    [
      "  <g:shipping>",
      `    ${element("g:country", "BD")}`,
      `    ${element("g:service", "Bangladesh")}`,
      `    ${element("g:price", `${fee.toFixed(2)} BDT`)}`,
      ...(estimates.length > 0
        ? [
            `    ${element("g:min_transit_time", String(Math.min(...estimates.map((e) => e.minDays))))}`,
            `    ${element("g:max_transit_time", String(Math.max(...estimates.map((e) => e.maxDays))))}`,
          ]
        : []),
      "  </g:shipping>",
    ].join("\n"),
  ];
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
