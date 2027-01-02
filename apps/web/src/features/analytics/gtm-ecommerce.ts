import { sendGTMEvent } from "@next/third-parties/google";
import type { CURRENCY } from "@lkfashionmart/contracts";
import { getTestEventCode } from "./test-event-code";
import { effectiveConsent } from "./consent";

export type EcommerceEvent =
  | "view_item_list"
  | "select_item"
  | "view_item"
  | "view_cart"
  | "add_to_cart"
  | "remove_from_cart"
  | "begin_checkout"
  | "add_shipping_info"
  | "add_payment_info"
  | "purchase"
  | "generate_lead";

export type EcommerceItem = {
  /**
   * Canonical catalog id: the variant SKU, exactly as the Meta/Google/
   * TikTok feed `id` and the PDP schema.org `sku`. Combos have no SKU, so
   * a combo item carries its product id (its feed id). Omit rather than
   * send an id no feed row has.
   */
  item_id?: string;
  item_name: string;
  item_variant?: string;
  item_category?: string;
  price?: number;
  quantity: number;
  index?: number;
};

export type EcommercePayload = {
  currency: typeof CURRENCY;
  value?: number;
  shipping?: number;
  tax?: number;
  transaction_id?: string;
  item_list_id?: string;
  item_list_name?: string;
  shipping_tier?: string;
  payment_type?: string;
  /** Lead channel for generate_lead, e.g. "whatsapp" or "messenger". */
  method?: string;
  items: EcommerceItem[];
};

export function cartItem(
  line: {
    variantId: string;
    quantity: number;
    product: {
      sku?: string;
      name: string;
      color: string;
      sizeLabel: string;
      unitPriceBdt: number;
    };
  },
  quantity = line.quantity,
): EcommerceItem {
  return variantEcommerceItem({
    sku: line.product.sku,
    itemName: line.product.name,
    color: line.product.color,
    sizeLabel: line.product.sizeLabel,
    price: line.product.unitPriceBdt,
    quantity,
  });
}

export function variantEcommerceItem(item: {
  /** Canonical catalog id (variant SKU). Missing only on legacy snapshots. */
  sku?: string | null;
  itemName: string;
  color: string;
  sizeLabel: string;
  price: number;
  quantity: number;
}): EcommerceItem {
  return {
    ...(item.sku ? { item_id: item.sku } : {}),
    item_name: item.itemName,
    item_variant: `${item.color} / ${item.sizeLabel}`,
    price: item.price,
    quantity: item.quantity,
  };
}

export function cartValue(
  lines: Array<{ quantity: number; product: { unitPriceBdt: number } }>,
) {
  return lines.reduce(
    (total, line) => total + line.product.unitPriceBdt * line.quantity,
    0,
  );
}

/** Null every top-level field a previous event may have set, so a GTM
 * Data Layer variable can never inherit stale catalog/value fields. */
function clearStaleEventFields() {
  sendGTMEvent({
    ecommerce: null,
    content_ids: null,
    contents: null,
    content_type: null,
    num_items: null,
    value: null,
    currency: null,
    transaction_id: null,
    shipping: null,
    tax: null,
    item_list_id: null,
    item_list_name: null,
    shipping_tier: null,
    payment_type: null,
    method: null,
    search_term: null,
    contact_channel: null,
    contact_location: null,
    page_location: null,
    page_title: null,
    page_referrer: null,
    test_event_code: null,
    consent_analytics: null,
    consent_ads: null,
    order_id: null,
    fbp: null,
    fbc: null,
    // PII guard (2027-01-02): manual advanced-matching activity in Meta
    // (Purchase 51% name/phone) came from GTM-side mapping, not this
    // dataLayer. Null every identity field a GTM variable could read so
    // a stale/form-derived value can never reach Pixel or CAPI. Policy:
    // no name/phone/email/address/external_id to Meta, hashed or not.
    user_data: null,
    userData: null,
    email: null,
    phone: null,
    first_name: null,
    last_name: null,
    fn: null,
    ln: null,
    em: null,
    ph: null,
    external_id: null,
    address: null,
    city: null,
    state: null,
    postcode: null,
    zip: null,
    country: null,
    date_of_birth: null,
    gender: null,
  });
}

/**
 * Top-level Meta Test Events code for this session, when the tester landed
 * with one. GTM maps it with a plain Data Layer variable; the same code is
 * also restored into checkout/confirmation URLs for the URL variable.
 */
/**
 * Granular consent flags on every event, so GTM tags (especially the
 * server Meta CAPI tag) can require consent_ads and GA4/Clarity tags
 * can require consent_analytics when only one category was granted.
 */
function consentFields() {
  const consent = effectiveConsent();
  return {
    consent_analytics: consent.analytics,
    consent_ads: consent.ads,
  };
}

const FBC_STORAGE_KEY = "lkfashionmart.meta.fbc";
const META_COOKIE_PATTERN = /^fb\.1\.\d+\..+/;

function readCookie(name: string): string | undefined {
  for (const part of document.cookie.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      const value = decodeURIComponent(rest.join("="));
      return META_COOKIE_PATTERN.test(value) ? value : undefined;
    }
  }
  return undefined;
}

/**
 * fbp/fbc for Meta browser+server matching, without any customer PII.
 * Pixel normally sets _fbp/_fbc, but GTM loads only after ads consent,
 * so an fbclid landing can lose its click id on SPA navigation before
 * Pixel runs. When ads consent is granted, derive fbc from fbclid
 * (Meta format fb.1.<ms>.<fbclid>) and keep it for the tab session;
 * cookies win when present. No consent = no fbp/fbc fields at all.
 */
function metaClickFields(): { fbp?: string; fbc?: string } {
  if (!effectiveConsent().ads) return {};
  const fbp = readCookie("_fbp");
  let fbc = readCookie("_fbc");
  if (!fbc) {
    try {
      const stored = window.sessionStorage.getItem(FBC_STORAGE_KEY);
      if (stored && META_COOKIE_PATTERN.test(stored)) fbc = stored;
    } catch {
      // Storage blocked: fall through to the URL click id.
    }
  }
  if (!fbc) {
    const fbclid = new URL(window.location.href).searchParams.get("fbclid");
    if (fbclid) {
      fbc = `fb.1.${Date.now()}.${fbclid}`;
      try {
        window.sessionStorage.setItem(FBC_STORAGE_KEY, fbc);
      } catch {
        // Session storage is best effort; this event still carries fbc.
      }
    }
  }
  return {
    ...(fbp ? { fbp } : {}),
    ...(fbc ? { fbc } : {}),
  };
}

function testEventCodeField(): { test_event_code?: string } {
  const code = getTestEventCode();
  return code ? { test_event_code: code } : {};
}

export function sendEcommerceEvent(
  event: EcommerceEvent,
  ecommerce: EcommercePayload,
  eventId?: string,
) {
  if (typeof window === "undefined") return false;

  const stableEventId = eventId ?? window.crypto.randomUUID();
  // Explicit top-level Meta catalog fields, derived from the same items, so
  // GTM maps them with plain Data Layer variables. Building them in GTM
  // needs a Custom JavaScript variable, which the storefront CSP blocks
  // (no 'unsafe-eval'), and Meta then receives events with no content_ids.
  // One contents row per catalog id: the same SKU can appear on a single
  // line and inside a combo, and Meta expects quantity aggregated per id.
  const contentsById = new Map<
    string,
    { id: string; quantity: number; item_price?: number }
  >();
  for (const item of ecommerce.items) {
    if (!item.item_id) continue;
    const existing = contentsById.get(item.item_id);
    if (existing) {
      existing.quantity += item.quantity;
      if (existing.item_price === undefined && item.price !== undefined) {
        existing.item_price = item.price;
      }
    } else {
      contentsById.set(item.item_id, {
        id: item.item_id,
        quantity: item.quantity,
        ...(item.price === undefined ? {} : { item_price: item.price }),
      });
    }
  }
  const contents = [...contentsById.values()];
  // Merchandise value only: delivery is ecommerce.shipping, never folded
  // into value. An explicit value (quote/order merchandise gross) wins;
  // otherwise derive it from priced items so GA4/Meta never see items
  // without a value.
  const value =
    ecommerce.value ??
    (ecommerce.items.length > 0 &&
    ecommerce.items.every((item) => item.price !== undefined)
      ? ecommerce.items.reduce(
          (total, item) => total + (item.price ?? 0) * item.quantity,
          0,
        )
      : undefined);
  clearStaleEventFields();
  sendGTMEvent({
    event,
    event_id: stableEventId,
    ...testEventCodeField(),
    ...consentFields(),
    ...metaClickFields(),
    content_ids: contents.map((content) => content.id),
    contents,
    content_type: "product",
    num_items: ecommerce.items.reduce(
      (total, item) => total + item.quantity,
      0,
    ),
    ...(value === undefined ? {} : { value }),
    currency: ecommerce.currency,
    ...(ecommerce.transaction_id === undefined
      ? {}
      : {
          transaction_id: ecommerce.transaction_id,
          // Meta's Purchase parameter name; same order reference.
          order_id: ecommerce.transaction_id,
        }),
    ...(ecommerce.shipping === undefined
      ? {}
      : { shipping: ecommerce.shipping }),
    ...(ecommerce.tax === undefined ? {} : { tax: ecommerce.tax }),
    // Top-level copies so GTM maps them with plain Data Layer variables,
    // the same rule as the Meta catalog fields above.
    ...(ecommerce.item_list_id === undefined
      ? {}
      : { item_list_id: ecommerce.item_list_id }),
    ...(ecommerce.item_list_name === undefined
      ? {}
      : { item_list_name: ecommerce.item_list_name }),
    ...(ecommerce.shipping_tier === undefined
      ? {}
      : { shipping_tier: ecommerce.shipping_tier }),
    ...(ecommerce.payment_type === undefined
      ? {}
      : { payment_type: ecommerce.payment_type }),
    ...(ecommerce.method === undefined ? {} : { method: ecommerce.method }),
    ecommerce: value === undefined ? ecommerce : { ...ecommerce, value },
  });
  return true;
}

/** GA4 `search`. The term is the customer's own query, trimmed. */
export function sendSearchEvent(searchTerm: string) {
  if (typeof window === "undefined") return false;
  const term = searchTerm.trim();
  if (!term) return false;
  clearStaleEventFields();
  sendGTMEvent({
    event: "search",
    event_id: window.crypto.randomUUID(),
    ...testEventCodeField(),
    ...consentFields(),
    ...metaClickFields(),
    search_term: term,
  });
  return true;
}

/**
 * A WhatsApp/Messenger/phone click with no product attached (floating button).
 * Kept separate from `generate_lead`, which the product pages send with
 * the item and value, so GTM can map this to GA4 `generate_lead` with
 * `method` = contact_channel and, if wanted, Meta `Contact`, without an
 * empty content_ids ever reaching a catalog tag.
 */
export function sendContactClickEvent(contact: {
  channel: "whatsapp" | "messenger" | "phone";
  location: string;
}) {
  if (typeof window === "undefined") return false;
  clearStaleEventFields();
  sendGTMEvent({
    event: "contact_click",
    event_id: window.crypto.randomUUID(),
    ...testEventCodeField(),
    ...consentFields(),
    ...metaClickFields(),
    contact_channel: contact.channel,
    contact_location: contact.location,
    method: contact.channel,
  });
  return true;
}

const pageViewQueryParameters = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "gclid",
  "dclid",
  "fbclid",
]);

/**
 * Review links carry a bearer token in the path. It must never reach
 * GA4, Meta or Clarity through page_location or page_referrer.
 */
export function redactSensitivePath(value: string): string {
  return value.replace(/\/reviews\/(?:order\/)?[^/?#]+/g, "/reviews/[token]");
}

export function sendPageView(pathname: string, pageReferrer?: string) {
  if (typeof window === "undefined") return false;

  const pageUrl = new URL(window.location.href);
  for (const key of [...pageUrl.searchParams.keys()]) {
    if (!pageViewQueryParameters.has(key.toLowerCase())) {
      pageUrl.searchParams.delete(key);
    }
  }

  clearStaleEventFields();
  sendGTMEvent({
    event: "page_view",
    // Same event_id contract as every other event, so the browser Pixel
    // PageView and the server CAPI PageView deduplicate in Meta.
    event_id: window.crypto.randomUUID(),
    ...testEventCodeField(),
    ...consentFields(),
    ...metaClickFields(),
    page_location: redactSensitivePath(
      `${pageUrl.origin}${pathname}${pageUrl.search}`,
    ),
    page_title: document.title,
    page_referrer: redactSensitivePath(pageReferrer ?? document.referrer),
  });
  return true;
}

export function sendReviewEvent(event: "review_view" | "review_submit") {
  if (typeof window === "undefined") return false;
  clearStaleEventFields();
  sendGTMEvent({
    event,
    event_id: window.crypto.randomUUID(),
    ...testEventCodeField(),
    ...consentFields(),
    ...metaClickFields(),
    page_location: redactSensitivePath(window.location.href),
  });
  return true;
}
