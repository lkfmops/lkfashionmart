import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import { mapProductFeed, toCsv, type ProductFeedItem } from "./product-feed.js";

// TikTok Catalog product parameters: the nine required fields are sku_id,
// title, description, availability, condition, price, link, image_link and
// brand. sku_id keeps the same value as Meta's id (the variant id events
// reference); the human SKU travels in mpn. TikTok has no identifier_exists.
const COLUMNS = [
  "sku_id",
  "item_group_id",
  "title",
  "description",
  "availability",
  "condition",
  "price",
  "sale_price",
  "link",
  "image_link",
  "additional_image_link",
  "brand",
  "color",
  "size",
  "mpn",
  "gender",
  "age_group",
  "product_type",
  "material",
] as const;

export function buildTikTokCatalogCsv(
  products: readonly CatalogProductDetail[],
  options: { origin: string; brand: string },
): string {
  return serializeTikTokCatalog(mapProductFeed(products, options).items);
}

export function serializeTikTokCatalog(
  items: readonly ProductFeedItem[],
): string {
  return toCsv(
    COLUMNS,
    items.map((item) => [
      item.id,
      item.itemGroupId,
      item.title,
      item.description,
      item.inStock ? "in stock" : "out of stock",
      item.condition,
      item.price,
      item.salePrice,
      item.link,
      item.imageLink,
      // Comma-separated inside the quoted CSV field, per TikTok's template.
      item.additionalImageLinks.join(","),
      item.brand,
      item.color,
      item.size,
      item.mpn,
      item.gender,
      item.ageGroup,
      item.productType,
      item.material,
    ]),
  );
}
