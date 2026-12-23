import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import { mapProductFeed, toCsv, type ProductFeedItem } from "./product-feed.js";

// Field names and value formats follow Meta's catalog reference:
// https://developers.facebook.com/documentation/ads-commerce/catalog/reference
// Meta has no identifier_exists field; brand + mpn carry identification.
const COLUMNS = [
  "id",
  "item_group_id",
  "title",
  "description",
  "availability",
  "condition",
  "price",
  "sale_price",
  "link",
  "image_link",
  "brand",
  "color",
  "size",
  "mpn",
  "additional_image_link",
  "gender",
  "age_group",
  "product_type",
  "material",
] as const;

export function buildMetaCatalogCsv(
  products: readonly CatalogProductDetail[],
  options: { origin: string; brand: string },
): string {
  return serializeMetaCatalog(mapProductFeed(products, options).items);
}

export function serializeMetaCatalog(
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
      item.brand,
      item.color,
      item.size,
      item.mpn,
      // Comma-separated inside the quoted CSV field, per Meta's reference.
      item.additionalImageLinks.join(","),
      item.gender,
      item.ageGroup,
      item.productType,
      item.material,
    ]),
  );
}
