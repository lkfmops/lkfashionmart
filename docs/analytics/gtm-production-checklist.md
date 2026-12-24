# GTM production release checklist

This checklist describes the storefront events emitted by the app and the minimal GTM routing for them. GTM and Stape are managed outside this repository. LK Fashion Mart needs its own web and server containers and GA4 property. Analytics stays disabled until `GTM_CONTAINER_ID` is set in the production environment.

**Current state (checked 19 December 2026):** the live storefront's HTML loads a GTM web container, and the audit browser observed Meta Pixel and Microsoft Clarity loading through it. The container's tags, the server container, the GA4 property and Meta's received events were not inspected from this repository; verify them in GTM Preview, GA4 DebugView and Meta Test Events before relying on reports.

## Event contract

- The app emits `page_view`, `view_item`, `view_cart`, `add_to_cart`, `begin_checkout`, and `purchase` as semantic data-layer events. Every ecommerce event also carries explicit top-level Meta catalog fields (`content_ids`, `contents`, `content_type`, `value`, `currency`) so GTM needs only Data Layer variables, never Custom JavaScript, to map them.
- `view_item` is sent once per product page visit for single products and combos. A combo's item is its product ID at the combo price, matching the catalog feed; choosing options on the page does not send another view.
- `purchase` means the backend created a COD order. It is not collected revenue. `value` is merchandise value, `shipping` is separate, `transaction_id` is the order reference, and the app's stable `event_id` is the order ID.
- Purchase tags use only the exact `purchase` Custom Event trigger and fire once per event. There is no reload condition, exception trigger, click rule, URL rule, or manual Event Setup Tool rule on the purchase path.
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

## GA4 ecommerce and property settings

The app already sends GA4-shaped `ecommerce` (`currency`, `value`, `shipping`, `transaction_id`, `items[]` with `item_id`, `item_name`, `item_variant`, `price`, `quantity`) on `view_item`, `view_cart`, `add_to_cart`, `begin_checkout`, and `purchase`. If GA4 shows these events without items or value, the GA4 tag in GTM is not forwarding the ecommerce object; do not change the app payload or rebuild items with a Custom JavaScript variable (the CSP blocks it).

1. In each GA4 Event tag for the events above, enable **Send Ecommerce data** with source **Data Layer**. GTM then forwards `ecommerce.items`, `value`, and `currency` as GA4 ecommerce parameters. Do not also add `items` as a manual event parameter.
2. Add event parameters only from Data Layer variables: `value` ← `value`, `currency` ← `currency`, and for `purchase` also `transaction_id` ← `ecommerce.transaction_id` and `shipping` ← `ecommerce.shipping`.
3. Verify in GTM Preview and GA4 DebugView: one `view_item` with the variant `item_id` and BDT value, one `add_to_cart`, and a fresh COD test `purchase` with items, value, shipping, and transaction ID. Confirm no CSP errors in the console.
4. Property settings (Admin, signed in as the store's Google account): time zone **Asia/Dhaka**, currency **BDT**, data retention **14 months** (Admin → Data settings → Data retention), and enhanced-measurement history-based page views off in the web stream. Enable Google Signals only after a consent review.
5. Product links (Admin → Product links): link the Search Console domain property `lkfashionmart.com` and Merchant Center; link Google Ads when an LKFM Ads account exists. Verify every linked account belongs to LK Fashion Mart, not another store, before saving.

## Content Security Policy

The storefront policy ([`content-security-policy.ts`](../../apps/web/src/lib/content-security-policy.ts)) allows GTM, GA4, Google, Meta, Stape (`in.stape.io`) and Microsoft Clarity hosts on storefront pages that load the store's own container. It never allows `'unsafe-eval'` or `'unsafe-inline'` scripts, and the production browser suite fails on any new script, connection or style element violation.

- **Custom JavaScript variables.** GTM evaluates Custom JavaScript variables and Custom HTML tags with `eval`, which the policy blocks. A browser audit recorded several hundred `script-src eval` reports from `gtm.js` on the live store. In the web container, replace each Custom JavaScript variable with a built-in variable, a Data Layer variable, or a Custom Template, then use Preview with the browser console open and confirm no `Content Security Policy` errors remain. Do not ask for `'unsafe-eval'`: it would let any injected script run.
- **Other endpoints.** The same audit saw the Meta Pixel configuration send events to two hosts outside the list (one on `*.on.aws`, one on `*.cloud.run`). These look like Conversions API Gateway endpoints configured on the Meta dataset. In Events Manager, under the dataset's settings, check which gateway the dataset uses and who operates it. The audit also found the store's Pixel ID on another store's domain, so a gateway on the dataset may belong to the other store. Allow an endpoint only if it belongs to LK Fashion Mart: set its exact origin, for example `https://gateway.example.com`, in the GitHub variable `CSP_EXTRA_CONNECT_SOURCES` (space-separated) and run the Release workflow. A tag that loads its own script needs `CSP_EXTRA_SCRIPT_SOURCES` the same way. Deployment rejects wildcards, paths and `http://`.
- Server-side tagging through Stape uses a custom subdomain of the store (for example `https://sgtm.lkfashionmart.com`), which is not on the list. Add it to both variables when the server container goes live.

## Meta catalog ads

The API serves the catalog feed at `https://<storefront>/api/v1/storefront/feeds/meta-catalog.csv`. Feed `id` is the variant ID (a combo's product ID), the same value the app sends as `item_id`, which is what Meta needs to match events to catalog items.

1. The app pushes explicit top-level `content_ids`, `contents` (`{id, quantity, item_price}`), `content_type` = `product`, `value`, and `currency` beside `ecommerce` on every ecommerce event, derived from the same items. In the web Pixel tags for `ViewContent`, `AddToCart`, `InitiateCheckout`, and `Purchase`, map each Meta parameter from the Data Layer variable of the same name (`content_ids`, `contents`, `content_type`, `value`, `currency`). Never build these with a Custom JavaScript variable: the CSP blocks `eval`, the variable fails, and Meta receives the event with no `content_ids` — the catalogue match rate fell to 28.7% this way (71.3% of events missing `content_ids`, 0% unmatched IDs, checked 24 December 2026). In the server CAPI tags, map the same fields from the incoming event data and verify both copies in Meta Test Events.
2. In Commerce Manager, create an E-commerce catalog, add the feed URL as an hourly scheduled data feed, turn on feed error notifications, and connect the Pixel under Event sources.
3. Before launching ads, Catalog Diagnostics must show no errors and no "content ID doesn't match" warnings for ViewContent, AddToCart, and Purchase.
