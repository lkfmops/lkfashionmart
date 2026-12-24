import { sendGTMEvent } from "@next/third-parties/google";
import type { CURRENCY } from "@lkfashionmart/contracts";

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
      name: string;
      color: string;
      sizeLabel: string;
      unitPriceBdt: number;
    };
  },
  quantity = line.quantity,
): EcommerceItem {
  return variantEcommerceItem({
    variantId: line.variantId,
    itemName: line.product.name,
    color: line.product.color,
    sizeLabel: line.product.sizeLabel,
    price: line.product.unitPriceBdt,
    quantity,
  });
}

export function variantEcommerceItem(item: {
  variantId: string;
  itemName: string;
  color: string;
  sizeLabel: string;
  price: number;
  quantity: number;
}): EcommerceItem {
  return {
    item_id: item.variantId,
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
  const contents = ecommerce.items.flatMap((item) =>
    item.item_id
      ? [
          {
            id: item.item_id,
            quantity: item.quantity,
            ...(item.price === undefined ? {} : { item_price: item.price }),
          },
        ]
      : [],
  );
  sendGTMEvent({
    ecommerce: null,
    content_ids: null,
    contents: null,
    content_type: null,
    value: null,
    currency: null,
    item_list_id: null,
    item_list_name: null,
    shipping_tier: null,
    payment_type: null,
    method: null,
    search_term: null,
    contact_channel: null,
    contact_location: null,
  });
  sendGTMEvent({
    event,
    event_id: stableEventId,
    content_ids: contents.map((content) => content.id),
    contents,
    content_type: "product",
    ...(ecommerce.value === undefined ? {} : { value: ecommerce.value }),
    currency: ecommerce.currency,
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
    ecommerce,
  });
  return true;
}

/** GA4 `search`. The term is the customer's own query, trimmed. */
export function sendSearchEvent(searchTerm: string) {
  if (typeof window === "undefined") return false;
  const term = searchTerm.trim();
  if (!term) return false;
  sendGTMEvent({
    ecommerce: null,
    content_ids: null,
    contents: null,
    value: null,
    currency: null,
    method: null,
    contact_channel: null,
    contact_location: null,
  });
  sendGTMEvent({
    event: "search",
    event_id: window.crypto.randomUUID(),
    search_term: term,
  });
  return true;
}

/**
 * A WhatsApp/Messenger click with no product attached (floating button).
 * Kept separate from `generate_lead`, which the product pages send with
 * the item and value, so GTM can map this to GA4 `generate_lead` with
 * `method` = contact_channel and, if wanted, Meta `Contact`, without an
 * empty content_ids ever reaching a catalog tag.
 */
export function sendContactClickEvent(contact: {
  channel: "whatsapp" | "messenger";
  location: string;
}) {
  if (typeof window === "undefined") return false;
  sendGTMEvent({
    ecommerce: null,
    content_ids: null,
    contents: null,
    value: null,
    currency: null,
    search_term: null,
  });
  sendGTMEvent({
    event: "contact_click",
    event_id: window.crypto.randomUUID(),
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

export function sendPageView(pathname: string) {
  if (typeof window === "undefined") return false;

  const pageUrl = new URL(window.location.href);
  for (const key of [...pageUrl.searchParams.keys()]) {
    if (!pageViewQueryParameters.has(key.toLowerCase())) {
      pageUrl.searchParams.delete(key);
    }
  }

  sendGTMEvent({
    event: "page_view",
    page_location: `${pageUrl.origin}${pathname}${pageUrl.search}`,
    page_title: document.title,
  });
  return true;
}
