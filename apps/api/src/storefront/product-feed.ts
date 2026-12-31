import { CURRENCY, type CatalogPrice } from "@lkfashionmart/contracts";
import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import { productDescriptionText } from "@lkfashionmart/contracts/product-description";

/**
 * Shared mapper behind the Meta, Google and TikTok product feeds. Channel
 * serializers stay thin: they only rename/reformat these items, so a field
 * fixed here is fixed in every feed.
 *
 * Row ids must equal the item_id the storefront sends in ecommerce events,
 * so each channel can match pixel/Conversions API events to catalog items.
 * The canonical id is the variant SKU (unique and non-empty in the DB, and
 * the same value the product page sends as schema.org `sku`). Combos have
 * no SKU of their own, so a combo row keeps its product id; never invent a
 * combo SKU here.
 */
export interface ProductFeedItem {
  id: string;
  itemGroupId: string;
  title: string;
  description: string;
  inStock: boolean;
  condition: "new";
  /** Full price; `salePrice` is set only when strictly lower. */
  price: string;
  salePrice: string;
  link: string;
  imageLink: string;
  /** Up to 10: the strictest channel cap (Google/TikTok); Meta allows more. */
  additionalImageLinks: string[];
  brand: string;
  color: string;
  size: string;
  /** Variant SKU. Empty for combos, which have no SKU of their own. */
  mpn: string;
  /**
   * No GTIN is stored in the catalog today, so this is always null and
   * serializers emit `identifier_exists: no` only when no MPN exists
   * either. Wire a real
   * GTIN source here if one is ever added; never invent a value.
   */
  gtin: string | null;
  gender: "male" | "female" | "unisex" | "";
  ageGroup: "adult" | "kids" | "";
  /** Merchant taxonomy: the catalog category name, when categorized. */
  productType: string;
  /**
   * Google taxonomy id mapped from the catalog category slug (see
   * googleProductCategory); empty when the category is unmapped, so
   * Google auto-classifies instead of receiving a guessed node.
   */
  googleProductCategory: string;
  /** Fabric composition as entered in admin; empty when not recorded. */
  material: string;
  /** Shared variant-group title for Google conversational attributes. */
  itemGroupTitle: string;
  /** Variant-identifying options exactly as stored for this row. */
  variantOptions: readonly { name: string; value: string }[];
  /**
   * Structured details not already carried by a standard feed field.
   * Only admin-entered fit, GSM and care values are emitted.
   */
  productDetails: readonly {
    section: string;
    name: string;
    value: string;
  }[];
}

/**
 * An item dropped from every feed. Channels reject imageless items, so they
 * are excluded rather than emitted broken — but never silently: callers log
 * these so a missing product is diagnosable instead of just absent.
 */
export interface ProductFeedExclusion {
  productId: string;
  productSlug: string;
  variantId: string | null;
  sku: string;
  reason: "no_eligible_image" | "missing_combo";
}

export interface ProductFeed {
  items: ProductFeedItem[];
  excluded: ProductFeedExclusion[];
}

/** Meta and TikTok reject catalog images smaller than 500 x 500 pixels. */
const MIN_IMAGE_SIZE = 500;
const MAX_ADDITIONAL_IMAGES = 10;

export function mapProductFeed(
  products: readonly CatalogProductDetail[],
  options: { origin: string; brand: string },
): ProductFeed {
  const feed: ProductFeed = { items: [], excluded: [] };
  for (const product of products) {
    const mapped = toItems(product, options);
    feed.items.push(...mapped.items);
    feed.excluded.push(...mapped.excluded);
  }
  return feed;
}

function toItems(
  product: CatalogProductDetail,
  { origin, brand }: { origin: string; brand: string },
): ProductFeed {
  const productUrl = new URL(`/shop/products/${product.slug}`, origin);
  const description = feedDescription(
    (product.descriptionDocument &&
      productDescriptionText(product.descriptionDocument)) ||
      product.name,
  );
  const hasVariantOptions =
    product.productType === "single" &&
    product.variants.length > 1 &&
    product.variants.every(
      (variant) =>
        collapseWhitespace(variant.color) !== "" &&
        sizeValue(variant.sizeLabel) !== "",
    );
  const shared = {
    description,
    itemGroupTitle: hasVariantOptions
      ? customerCopy(collapseWhitespace(product.name)).slice(0, 150).trim()
      : "",
    productDetails: productDetails(product, description),
    condition: "new" as const,
    brand,
    gtin: null,
    ...audienceFields(product),
    productType: customerCopy(
      product.category
        ? product.productType === "combo"
          ? `${product.category.name} > Combo`
          : product.category.name
        : "",
    ),
    googleProductCategory: googleProductCategory(product),
    material: customerCopy(collapseWhitespace(product.fabricComposition ?? "")),
  };
  const images = product.images.filter(
    ({ detail }) =>
      detail.width >= MIN_IMAGE_SIZE && detail.height >= MIN_IMAGE_SIZE,
  );
  // Additional images stay variant-true: product-wide shots plus this
  // variant's own, never another variant's colorway.
  const imageUrls = (
    primary: (typeof images)[number],
    variantId: string | null = null,
  ) => {
    const additional = [
      ...new Set(
        images
          .filter(
            (image) =>
              image.id !== primary.id &&
              (variantId === null ||
                image.variantId === null ||
                image.variantId === variantId),
          )
          .map((image) => jpegImageUrl(image.detail.src, origin)),
      ),
    ].slice(0, MAX_ADDITIONAL_IMAGES);
    return {
      imageLink: jpegImageUrl(primary.detail.src, origin),
      additionalImageLinks: additional.filter(
        (url) => url !== jpegImageUrl(primary.detail.src, origin),
      ),
    };
  };

  if (product.productType === "combo") {
    const image = images[0];
    if (!product.combo || !image) {
      return {
        items: [],
        excluded: [
          {
            productId: product.id,
            productSlug: product.slug,
            variantId: null,
            sku: "",
            reason: product.combo ? "no_eligible_image" : "missing_combo",
          },
        ],
      };
    }
    return {
      items: [
        {
          ...shared,
          id: product.id,
          // Combos are single purchasable items; grouping them under
          // their own id keeps item_group_id present for every row.
          itemGroupId: product.id,
          title: customerCopy(product.name),
          inStock: product.inStock,
          ...prices(product.combo.price, product.compareAtPrice),
          link: productUrl.toString(),
          ...imageUrls(image),
          color: "",
          size: "",
          mpn: "",
          variantOptions: [],
        },
      ],
      excluded: [],
    };
  }

  // Same image fallback as the product page's structured data.
  const productWideImage =
    images.find(({ variantId }) => variantId === null) ?? images[0];
  const feed: ProductFeed = { items: [], excluded: [] };
  for (const variant of product.variants) {
    const image =
      images.find(({ variantId }) => variantId === variant.id) ??
      productWideImage;
    if (!image) {
      feed.excluded.push({
        productId: product.id,
        productSlug: product.slug,
        variantId: variant.id,
        sku: variant.sku,
        reason: "no_eligible_image",
      });
      continue;
    }
    const link = new URL(productUrl);
    link.searchParams.set("color", variant.color);
    link.searchParams.set("size", variant.sizeLabel);
    const size = sizeValue(variant.sizeLabel);
    feed.items.push({
      ...shared,
      id: variant.sku,
      itemGroupId: product.id,
      // Variant suffix so grouped rows are distinguishable in catalogs that
      // list variants flat; the base name stays the customer-facing title.
      title: customerCopy(`${product.name} - ${variant.color} / ${size}`),
      inStock: variant.inStock,
      ...prices(variant.price, variant.compareAtPrice),
      link: link.toString(),
      ...imageUrls(image, variant.id),
      color: variant.color,
      size,
      mpn: variant.sku,
      variantOptions: hasVariantOptions
        ? [
            {
              name: "color",
              value: customerCopy(collapseWhitespace(variant.color)),
            },
            { name: "size", value: size },
          ]
        : [],
    });
  }
  return feed;
}

function feedDescription(value: string): string {
  // Product descriptions are PDP copy and may cross-link other packs.
  // Feed descriptions describe this item only; links belong in g:link.
  // Sentences carrying money/delivery claims are dropped: price and
  // shipping have their own feed fields, and copied claims go stale
  // (e.g. an old price or a free-delivery promise LKFM does not offer).
  const withoutClaims = value
    .replace(/https?:\/\/\S+/gi, " ")
    .split(/(?<=[.!?])\s+/)
    .filter(
      (sentence) =>
        !/free delivery|free shipping|৳|\bBDT\b|\btaka\b|cash on delivery|\bCOD\b/i.test(
          sentence,
        ),
    )
    .join(" ");
  return customerCopy(collapseWhitespace(withoutClaims));
}

function productDetails(
  product: CatalogProductDetail,
  description: string,
): ProductFeedItem["productDetails"] {
  const details: ProductFeedItem["productDetails"][number][] = [];
  const normalizedDescription = description.toLowerCase();
  const add = (
    section: string,
    name: string,
    value: string | null | undefined,
  ) => {
    const normalized = customerCopy(collapseWhitespace(value ?? ""));
    const detail = `${section}:${name}:${normalized}`;
    // Google: do not repeat description content; each detail is capped
    // at 150 characters. Omit over-length care copy, never truncate it.
    if (
      normalized &&
      detail.length <= 150 &&
      !normalizedDescription.includes(normalized.toLowerCase())
    ) {
      details.push({ section, name, value: normalized });
    }
  };
  // The PDP does not present fit for kids or combos; feed must not say
  // more than the landing page.
  if (product.productType === "single" && product.audience !== "kids") {
    add("General", "Fit", product.fit);
  }
  add(
    "Fabric & care",
    "Fabric weight",
    product.fabricGsm === null ? null : `${product.fabricGsm} GSM`,
  );
  add("Fabric & care", "Care", product.careInstructions);
  return details;
}

/**
 * Audience is the stored gender/age signal. Kids products are all
 * "kids" audience, so the girls/boys distinction comes from the
 * product's own name as entered in admin ("Baby Girls Set" -> female);
 * a kids product naming neither is unisex rather than genderless, which
 * apparel channels reject.
 */
function audienceFields(product: CatalogProductDetail): {
  gender: ProductFeedItem["gender"];
  ageGroup: ProductFeedItem["ageGroup"];
} {
  switch (product.audience) {
    case "men":
      return { gender: "male", ageGroup: "adult" };
    case "women":
      return { gender: "female", ageGroup: "adult" };
    case "unisex":
      return { gender: "unisex", ageGroup: "adult" };
    case "kids": {
      let gender: ProductFeedItem["gender"] = "unisex";
      if (/\bgirls?\b/i.test(product.name)) gender = "female";
      else if (/\bboys?\b/i.test(product.name)) gender = "male";
      return { gender, ageGroup: "kids" };
    }
    case null:
      return { gender: "", ageGroup: "" };
  }
}

/**
 * Google product taxonomy ids (taxonomy-with-ids.en-US) keyed by the
 * catalog category slug from admin data — never by product slug. A new
 * category stays unmapped (empty) until its node is verified here.
 * Combos span garment types, so they take the Clothing parent unless
 * they are kids sets.
 */
const GOOGLE_CATEGORY_BY_SLUG: Record<string, string> = {
  // Apparel & Accessories > Clothing > Shirts & Tops
  "t-shirt": "212",
  sweatshirt: "212",
  // Apparel & Accessories > Clothing > Outerwear > Coats & Jackets
  jacket: "5598",
  "full-zipper-jacket": "5598",
  "plain-velvet-jacket": "5598",
  // Apparel & Accessories > Clothing > Pants
  trousers: "204",
  pants: "204",
  "ramie-cotton": "204",
  // Apparel & Accessories > Clothing
  kids: "1604",
  combo: "1604",
  "kids-combos": "1604",
  "sweatshirt-jacket-combos": "1604",
  "henley-full-sleeve-t-shirt-combos": "212",
};

function googleProductCategory(product: CatalogProductDetail): string {
  const slug = product.category?.slug;
  return slug ? (GOOGLE_CATEGORY_BY_SLUG[slug] ?? "") : "";
}

/** Channels want the full price in `price` and a strictly lower sale price. */
function prices(price: CatalogPrice, regularPrice: CatalogPrice | null) {
  return regularPrice && regularPrice.amountBdt > price.amountBdt
    ? { price: money(regularPrice), salePrice: money(price) }
    : { price: money(price), salePrice: "" };
}

function money({ amountBdt }: CatalogPrice): string {
  return `${amountBdt.toFixed(2)} ${CURRENCY}`;
}

/** Meta/TikTok accept only JPEG or PNG; the media route serves a JPEG twin. */
function jpegImageUrl(webpPath: string, origin: string): string {
  return new URL(webpPath.replace(/\.webp$/, ".jpg"), origin).toString();
}

/** Channels ask not to include the word "size" in the size value. */
function sizeValue(sizeLabel: string): string {
  return collapseWhitespace(sizeLabel.replace(/\bsize\b/gi, "")) || sizeLabel;
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * AARAJ is a migrated legacy brand, never LKFM customer copy (owner
 * decision; stored copy is rewritten by migration 0098). Guard the
 * feed boundary too so a future admin paste cannot re-advertise it
 * on Google/Meta/TikTok. Whole word only: SKUs like AAR-HZ-PO-CRM-M
 * are identifiers and pass through untouched.
 */
function customerCopy(value: string): string {
  return value.replace(/\bAARAJ\b/gi, "LKFM");
}

/** Shared CSV writer for the Meta and TikTok serializers. */
export function toCsv(
  columns: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  return `${[
    columns.join(","),
    ...rows.map((row) => row.map(csvField).join(",")),
  ].join("\n")}\n`;
}

function csvField(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

/**
 * Machine-readable sync health for scheduled checks: the same mapped feed
 * every channel consumes, plus which delivery zones still lack a confirmed
 * estimate. Derived only from catalog/settings/tariff data — no thresholds
 * or values are invented here; `ok` is false whenever anything a channel
 * would reject or a customer would be missing is present.
 */
export interface FeedHealth {
  ok: boolean;
  brand: string;
  itemCount: number;
  excludedCount: number;
  /** Reason counts only: excluded SKU/slug detail stays out of the
   * public health endpoint. */
  excludedReasons: Record<string, number>;
  itemsMissingBrand: number;
  itemsMissingImage: number;
  itemsWithNonPositivePrice: number;
  duplicateItemIds: number;
  itemsMissingGenderOrAge: number;
  itemsWithUnmappedTaxonomy: number;
  itemsWithStaleMoneyClaims: number;
  shippingZones: readonly {
    zone: string;
    feeBdt: number;
    estimateConfirmed: boolean;
  }[];
}

export function buildFeedHealth(
  feed: ProductFeed,
  options: {
    brand: string;
    shippingZones: readonly {
      zone: string;
      feeBdt: number;
      estimate: unknown;
    }[];
  },
): FeedHealth {
  const itemsMissingBrand = feed.items.filter(
    (item) => !item.brand.trim(),
  ).length;
  const itemsMissingImage = feed.items.filter(
    (item) => !item.imageLink.trim(),
  ).length;
  const itemsWithNonPositivePrice = feed.items.filter(
    (item) => !(Number.parseFloat(item.price) > 0),
  ).length;
  const seenIds = new Set<string>();
  let duplicateItemIds = 0;
  for (const item of feed.items) {
    if (seenIds.has(item.id)) duplicateItemIds += 1;
    seenIds.add(item.id);
  }
  const itemsMissingGenderOrAge = feed.items.filter(
    (item) => !item.gender || !item.ageGroup,
  ).length;
  const itemsWithUnmappedTaxonomy = feed.items.filter(
    (item) => !item.googleProductCategory,
  ).length;
  const itemsWithStaleMoneyClaims = feed.items.filter((item) =>
    /free delivery|free shipping|৳|\bBDT\b|\btaka\b/i.test(item.description),
  ).length;
  const shippingZones = options.shippingZones.map((zone) => ({
    zone: zone.zone,
    feeBdt: zone.feeBdt,
    estimateConfirmed: zone.estimate !== null && zone.estimate !== undefined,
  }));
  return {
    ok:
      feed.items.length > 0 &&
      feed.excluded.length === 0 &&
      itemsMissingBrand === 0 &&
      itemsMissingImage === 0 &&
      itemsWithNonPositivePrice === 0 &&
      duplicateItemIds === 0 &&
      itemsMissingGenderOrAge === 0 &&
      itemsWithUnmappedTaxonomy === 0 &&
      itemsWithStaleMoneyClaims === 0 &&
      shippingZones.length > 0 &&
      shippingZones.every((zone) => zone.estimateConfirmed),
    brand: options.brand,
    itemCount: feed.items.length,
    excludedCount: feed.excluded.length,
    excludedReasons: Object.fromEntries(
      [...new Set(feed.excluded.map(({ reason }) => reason))].map((reason) => [
        reason,
        feed.excluded.filter((item) => item.reason === reason).length,
      ]),
    ),
    itemsMissingBrand,
    itemsMissingImage,
    itemsWithNonPositivePrice,
    duplicateItemIds,
    itemsMissingGenderOrAge,
    itemsWithUnmappedTaxonomy,
    itemsWithStaleMoneyClaims,
    shippingZones,
  };
}
