# GTM production release checklist

This checklist describes the storefront events emitted by the app and the minimal GTM routing for them. GTM and Stape are managed outside this repository. LK Fashion Mart needs its own web and server containers and GA4 property. Analytics stays disabled until `GTM_CONTAINER_ID` is set in the production environment.

**Current state (checked 19 December 2026):** the live storefront's HTML loads a GTM web container, and the audit browser observed Meta Pixel and Microsoft Clarity loading through it. The container's tags, the server container, the GA4 property and Meta's received events were not inspected from this repository; verify them in GTM Preview, GA4 DebugView and Meta Test Events before relying on reports.

## Event contract

- The app emits `page_view`, `view_item`, `view_cart`, `add_to_cart`, `begin_checkout`, and `purchase` as semantic data-layer events.
- `view_item` is sent once per product page visit for single products and combos. A combo's item is its product ID at the combo price, matching the catalog feed; choosing options on the page does not send another view.
- `purchase` means the backend created a COD order. It is not collected revenue. `value` is merchandise value, `shipping` is separate, `transaction_id` is the order reference, and the app's stable `event_id` is the order ID.
- Purchase tags use only the exact `purchase` Custom Event trigger and fire once per event. There is no reload condition, exception trigger, click rule, URL rule, or manual Event Setup Tool rule on the purchase path. Consent is handled as described in [Privacy choices](#privacy-choices).
- **Duplicate purchase protection is best-effort, not exactly-once.** Until December 2026, reopening or reloading a completed checkout in the same tab pushed `purchase` again with the same order ID. The app now records each reported order in the browser (localStorage and sessionStorage, plus memory for the current page) and pushes `purchase` only the first time, whether the order came from a normal submit, a retried submit or a recovered checkout. It can still be reported twice if browser storage is blocked and the page is reloaded, or if two tabs finish the same order at the same moment. Every `purchase` keeps `event_id` = order ID and `transaction_id` = order reference so Meta (event deduplication) and GA4 (transaction deduplication) can drop repeats; confirm both in Meta Test Events and GA4 DebugView rather than assuming it.
- App navigation is the only source for page views. GA4 `page_location` and `page_title` come from the sanitized `page_view` data-layer event. Keep `send_page_view=false`, disable Pixel pushState page views, and disable GA4 enhanced-measurement page views based on browser history.
- Meta CAPI receives only `page_view`, `view_item`, `add_to_cart`, `begin_checkout`, and `purchase`. Matching browser/server purchase events use the same `Purchase` name and stable order ID.
- Tracking carries no customer contact/form fields and creates no synthetic year-long `external_id` cookie. Keep the server GA4 forwarding exclusions for `user_data.*` as a guard. If customer matching data is deliberately added later, send it only through the Meta CAPI path and hash it server-side.

## Before importing or publishing

1. Create a Meta CAPI access token for LK Fashion Mart and set it only in the GTM server workspace. Do not reuse another store's token, and do not publish while a placeholder remains.
2. Build or import the web and server container configurations and review the workspace diff. Replace `G-XXXXXXXXXX` with LK Fashion Mart's GA4 measurement ID, consistently in the web and server tags.
3. In the GA4 web stream, disable enhanced-measurement page views based on browser history; this setting is outside the GTM export.
4. Use GTM Preview on the canonical production host and set the Meta Test Events filter to show all event types. Verify one `page_view` per pathname and one GA4 and Meta event per app event. Place a fresh successful COD test order and verify the browser and server Meta Purchase use the same stable order ID. An order already completed before the trigger fix will not replay Purchase on its details page.
5. If the server Purchase needs to appear in Meta Test Events, set that session's current test event code temporarily in the server workspace, verify the event, then remove the code before production publishing.
6. Publish both containers only after the preview checks pass. Confirm GA4 events appear in the intended property and CSP allows the GTM, GA4, Pixel, and Stape requests.

## Meta catalog ads

The API serves the catalog feed at `https://<storefront>/api/v1/storefront/feeds/meta-catalog.csv`. Feed `id` is the variant ID (a combo's product ID), the same value the app sends as `item_id`, which is what Meta needs to match events to catalog items.

1. In the Pixel and CAPI tags for `ViewContent`, `AddToCart`, `InitiateCheckout`, and `Purchase`, send `content_ids` from `ecommerce.items[].item_id`, `contents` as `{id, quantity, item_price}`, `content_type` = `product`, `value`, and `currency`.
2. In Commerce Manager, create an E-commerce catalog, add the feed URL as an hourly scheduled data feed, turn on feed error notifications, and connect the Pixel under Event sources.
3. Before launching ads, Catalog Diagnostics must show no errors and no "content ID doesn't match" warnings for ViewContent, AddToCart, and Purchase.
