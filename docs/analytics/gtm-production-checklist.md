# GTM production release checklist

This checklist describes the storefront events emitted by the app and the minimal GTM routing for them. GTM and Stape are managed outside this repository. LK Fashion Mart needs its own web and server containers and GA4 property. Analytics stays disabled until `GTM_CONTAINER_ID` is set in the production environment.

**Current state (checked 28 December 2026):** GA4 property `570769897`, web GTM `GTM-NMNMKSNW` v11, server GTM `GTM-NBH9B3PZ` v9 on Stape. The app emits the full funnel below, but GA4 Dec 21-27 had no `view_item_list`, `select_item`, `add_shipping_info`, `add_payment_info` or named contact events, and 14/17 purchases had no value/items: GTM routing, not the app payload, is the proven gap. Inventory both containers and GA4 settings before changing them; publish once per container after Preview proof.

## Event contract

- The app emits `page_view`, `view_item_list`, `select_item`, `view_item`, `view_cart`, `add_to_cart`, `remove_from_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `purchase`, `generate_lead`, `search`, and `contact_click` as semantic data-layer events. Every ecommerce event also carries explicit top-level Meta catalog fields (`content_ids`, `contents`, `content_type`, `num_items`, `value`, `currency`) so GTM needs only Data Layer variables, never Custom JavaScript, to map them. `item_list_id`, `item_list_name`, `shipping_tier`, `payment_type`, and `method` are also pushed top-level for the same reason; stale values are cleared before each event.
- **Canonical catalog id is the variant SKU** (unique and non-empty in the DB): feed `id`/`sku_id`, GA4 `item_id`, Meta `content_ids`/`contents[].id` and the PDP schema.org `sku` are the same SKU string, exact case as stored. Combos have no SKU of their own, so a combo's id is its product ID at the combo price in feed and events alike; do not invent a combo SKU. An item with no feed row (no variant/SKU) omits `item_id` instead of sending an unmatched product ID. Changing feed ids from variant UUIDs to SKUs makes Merchant Center, Meta and TikTok treat rows as new items: after deploy, verify each catalog re-ingests, old UUID items expire, and no disapprovals appear, in the signed-in accounts.
- `view_item` is sent once per product page visit for single products and combos; choosing options on the page does not send another view. `page_view`, `search` and `contact_click` also carry a fresh `event_id` and clear stale catalog/value fields first, so browser Pixel and server CAPI copies deduplicate on event name + `event_id`.
- `purchase` means the backend created a COD order. It is not collected revenue. `value` is merchandise value, `shipping` is separate, `transaction_id` is the order reference, and the app's stable `event_id` is the order ID.
- Meta Test Events: landing with `?test_event_code=TEST…` captures the code in sessionStorage for that tab session only. Every app event then carries top-level `test_event_code` (map it with a Data Layer variable, never Custom JavaScript), checkout restores it into its URL, and the confirmation redirect preserves it as `/orders/<id>?test_event_code=TEST…`, so GTM's URL variable also resolves for browser tags firing after the redirect. Without this the server Purchase shows in Test Events and the browser Purchase does not. No code is stored across sessions or invented.
- Purchase tags use only the exact `purchase` Custom Event trigger and fire once per event. There is no reload condition, exception trigger, click rule, URL rule, or manual Event Setup Tool rule on the purchase path.
- **Duplicate purchase protection is best-effort, not exactly-once.** Until December 2026, reopening or reloading a completed checkout in the same tab pushed `purchase` again with the same order ID. The app now records each reported order in the browser (localStorage and sessionStorage, plus memory for the current page) and pushes `purchase` only the first time, whether the order came from a normal submit, a retried submit or a recovered checkout. It can still be reported twice if browser storage is blocked and the page is reloaded, or if two tabs finish the same order at the same moment. Every `purchase` keeps `event_id` = order ID and `transaction_id` = order reference so Meta (event deduplication) and GA4 (transaction deduplication) can drop repeats; confirm both in Meta Test Events and GA4 DebugView rather than assuming it.
- App navigation is the only source for page views. GA4 `page_location` and `page_title` come from the sanitized `page_view` data-layer event. Keep the Google Tag `send_page_view=false`, disable Pixel pushState page views, and disable BOTH GA4 enhanced-measurement page-view sources (page loads and browser-history changes): `send_page_view=false` alone does not stop Enhanced Measurement, and leaving page loads on duplicates the initial manual `page_view` with an automatic hit that has no `event_id`. The manual event carries `page_location`, actual `page_title`, and `page_referrer` (document referrer first, previous route after).
- Meta CAPI receives only `page_view`, `view_item`, `add_to_cart`, `begin_checkout`, and `purchase`. Matching browser/server purchase events use the same `Purchase` name and stable order ID. The newer funnel events (`view_item_list`, `select_item`, `remove_from_cart`, `add_shipping_info`, `add_payment_info`, `search`) are GA4 events with no Meta standard equivalent: do not map them to Pixel/CAPI tags. `generate_lead` (product-page WhatsApp/Messenger, `method` says which) may map to Meta `Lead`, and `contact_click` (floating WhatsApp, `contact_channel`/`contact_location`) to Meta `Contact`, only with the top-level fields above; never let either inherit a previous event's `content_ids`.
- `view_item_list` fires once per batch first shown in a product grid (appended batches report only their new products, with `index`), and `select_item` when a card in that grid is clicked. `item_list_id`/`item_list_name` are the list pathname. A combo item carries its product ID (its catalog ID); a single product's list item carries `matchedVariantSku`, the SKU of the variant its matched price came from, as `item_id`. Homepage and related-product cards are not in a grid and do not send list/select events yet.
- `remove_from_cart` fires on quantity decrease, line/combo removal, and clearing the cart, with the removed quantity and value; increasing a combo's quantity in the cart sends `add_to_cart` for the delta, matching single lines.
- `add_shipping_info` and `add_payment_info` fire once per checkout quote: a quote means a delivery location was chosen (`shipping_tier` is the admin tariff zone) and the cash-on-delivery step is shown (`payment_type` = `cash_on_delivery`). Changing district creates a new quote and reports the update. Items and value come from the authoritative quote, the same snapshot `purchase` uses.
- `search` fires on search-bar submit with the trimmed `search_term`. GA4 enhanced measurement site search will not see it, because the parameter is `search`, not `q`; use a GA4 Event tag on the `search` Custom Event with `search_term` from a Data Layer variable.
- No `view_promotion`/`select_promotion` event is emitted. A `refund` signal exists server-side only (see below). Promotions have no structured admin entity yet (announcement bar and hero banners carry free text only), so inventing promotion IDs in code would be hardcoded data; add these when a promotion entity exists. Refunds happen in admin after delivery, not in the customer's browser, so a GA4 `refund` must come from the server (Measurement Protocol or data import) keyed by `transaction_id`, never from the storefront. The API serves that signal at `GET /orders/manage/:orderId/refund-signal` (staff only, reference/value/SKUs only, no PII) but only when `ANALYTICS_REFUND_SIGNAL_ENABLED=true`; test orders (`isTest`, set at manual creation or via `PATCH /orders/manage/:orderId/test-flag`) never report `purchase` and never produce a refund signal.
- Tracking carries no customer contact/form fields and creates no synthetic year-long `external_id` cookie. Keep the server GA4 forwarding exclusions for `user_data.*` as a guard. Owner policy (reaffirmed 2027-01-02): never add customer matching data; hashed name/phone/email/address/external_id to Meta is barred without owner/legal approval and a privacy-policy change. The app nulls every identity dataLayer field before each event as a guard.

## Before importing or publishing

1. Create a Meta CAPI access token for LK Fashion Mart and set it only in the GTM server workspace. Do not reuse another store's token, and do not publish while a placeholder remains.
2. Build or import the web and server container configurations and review the workspace diff. Replace `G-XXXXXXXXXX` with LK Fashion Mart's GA4 measurement ID, consistently in the web and server tags.
3. In the GA4 web stream, disable enhanced-measurement page views for BOTH page loads and browser-history changes; these settings are outside the GTM export.
4. Use GTM Preview on the canonical production host and set the Meta Test Events filter to show all event types. Verify one `page_view` per pathname and one GA4 and Meta event per app event. Place a fresh successful COD test order and verify the browser and server Meta Purchase use the same stable order ID. An order already completed before the trigger fix will not replay Purchase on its details page.
5. If the server Purchase needs to appear in Meta Test Events, set that session's current test event code temporarily in the server workspace, verify the event, then remove the code before production publishing.
6. Publish both containers only after the preview checks pass. Confirm GA4 events appear in the intended property and CSP allows the GTM, GA4, Pixel, and Stape requests.

## GA4 ecommerce and property settings

The app already sends GA4-shaped `ecommerce` (`currency`, `value`, `shipping`, `tax` (0 — no tax is charged at checkout), `transaction_id`, `items[]` with `item_id`, `item_name`, `item_variant`, `price`, `quantity`) on `view_item`, `view_cart`, `add_to_cart`, `begin_checkout`, and `purchase`. If GA4 shows these events without items or value, the GA4 tag in GTM is not forwarding the ecommerce object; do not change the app payload or rebuild items with a Custom JavaScript variable (the CSP blocks it).

1. In each GA4 Event tag for the events above, enable **Send Ecommerce data** with source **Data Layer**. GTM then forwards `ecommerce.items`, `value`, and `currency` as GA4 ecommerce parameters. Do not also add `items` as a manual event parameter. This applies to the newer funnel tags too: create GA4 Event tags named exactly `view_item_list`, `select_item`, `remove_from_cart`, `add_shipping_info`, and `add_payment_info`, each on its own Custom Event trigger with Send Ecommerce data on.
2. Add event parameters only from Data Layer variables: `value` ← `value`, `currency` ← `currency`, and for `purchase` also `transaction_id` ← `transaction_id`, `shipping` ← `shipping`, and `tax` ← `tax` (all also pushed top-level; the nested `ecommerce.*` copies remain for Send Ecommerce data). Likewise `item_list_id`/`item_list_name` on list/select, `shipping_tier` on `add_shipping_info`, `payment_type` on `add_payment_info`, `method` on `generate_lead`, and `search_term` on `search` (no ecommerce data on that tag). Map `contact_click` to a GA4 `generate_lead` tag with `method` ← `contact_channel` and `contact_location` ← `contact_location`, no ecommerce data.
3. AARAJ separation: LK Fashion Mart must keep its own GTM web and server containers, GA4 property, Meta dataset/Pixel and CAPI token, none shared with AARAJ. Before publishing, verify every container ID, measurement ID, Pixel ID, token and linked account (Search Console, Merchant Center, Google Ads) belongs to LK Fashion Mart; a shared or copied container silently mixes both stores' events and audiences.
4. Verify in GTM Preview and GA4 DebugView: one `view_item_list` and `select_item` from a shop grid, one `search` with its term, one `view_item` with the variant SKU as `item_id`/`content_ids` and BDT value, one `add_to_cart`, and a fresh COD test `purchase` with items, value, shipping, and transaction ID. Confirm no CSP errors in the console.
5. Property settings (Admin, signed in as the store's Google account): time zone **Asia/Dhaka**, currency **BDT**, data retention **14 months** (Admin → Data settings → Data retention), and enhanced-measurement page-load and history-based page views off in the web stream. Enable Google Signals only after a consent review.
6. Product links (Admin → Product links): link the Search Console domain property `lkfashionmart.com` and Merchant Center; link Google Ads when an LKFM Ads account exists. Verify every linked account belongs to LK Fashion Mart, not another store, before saving.

## Content Security Policy

The storefront policy ([`content-security-policy.ts`](../../apps/web/src/lib/content-security-policy.ts)) allows GTM, GA4, Google, Meta, Stape (`in.stape.io`) and Microsoft Clarity hosts on storefront pages that load the store's own container. It never allows `'unsafe-eval'` or `'unsafe-inline'` scripts, and the production browser suite fails on any new script, connection or style element violation.

- **Custom JavaScript variables.** GTM evaluates Custom JavaScript variables and Custom HTML tags with `eval`, which the policy blocks. A browser audit recorded several hundred `script-src eval` reports from `gtm.js` on the live store. In the web container, replace each Custom JavaScript variable with a built-in variable, a Data Layer variable, or a Custom Template, then use Preview with the browser console open and confirm no `Content Security Policy` errors remain. Do not ask for `'unsafe-eval'`: it would let any injected script run.
- **Other endpoints.** The same audit saw the Meta Pixel configuration send events to two hosts outside the list (one on `*.on.aws`, one on `*.cloud.run`). These look like Conversions API Gateway endpoints configured on the Meta dataset. In Events Manager, under the dataset's settings, check which gateway the dataset uses and who operates it. The audit also found the store's Pixel ID on another store's domain, so a gateway on the dataset may belong to the other store. Allow an endpoint only if it belongs to LK Fashion Mart: set its exact origin, for example `https://gateway.example.com`, in the GitHub variable `CSP_EXTRA_CONNECT_SOURCES` (space-separated) and run the Release workflow. A tag that loads its own script needs `CSP_EXTRA_SCRIPT_SOURCES` the same way. Deployment rejects wildcards, paths and `http://`.
- Server-side tagging through Stape uses a custom subdomain of the store (for example `https://sgtm.lkfashionmart.com`), which is not on the list. Add it to both variables when the server container goes live.

## Meta catalog ads

The API serves the catalog feed at `https://<storefront>/api/v1/storefront/feeds/meta-catalog.csv`. Feed `id` is the variant SKU (a combo's product ID), the same value the app sends as `item_id`/`content_ids`, which is what Meta needs to match events to catalog items. Map `num_items` on InitiateCheckout/Purchase tags the same way as the other top-level fields.

1. The app pushes explicit top-level `content_ids`, `contents` (`{id, quantity, item_price}`), `content_type` = `product`, `value`, and `currency` beside `ecommerce` on every ecommerce event, derived from the same items. In the web Pixel tags for `ViewContent`, `AddToCart`, `InitiateCheckout`, and `Purchase`, map each Meta parameter from the Data Layer variable of the same name (`content_ids`, `contents`, `content_type`, `value`, `currency`). Never build these with a Custom JavaScript variable: the CSP blocks `eval`, the variable fails, and Meta receives the event with no `content_ids` — the catalogue match rate fell to 28.7% this way (71.3% of events missing `content_ids`, 0% unmatched IDs, checked 24 December 2026). In the server CAPI tags, map the same fields from the incoming event data and verify both copies in Meta Test Events.
2. In Commerce Manager, create an E-commerce catalog, add the feed URL as an hourly scheduled data feed, turn on feed error notifications, and connect the Pixel under Event sources.
3. Before launching ads, Catalog Diagnostics must show no errors and no "content ID doesn't match" warnings for ViewContent, AddToCart, and Purchase.

## Consent and Clarity masking

Implemented in the app (audit 2027-01-02 P1-6), basic Consent Mode:

- Consent Mode v2 defaults are pushed before GTM can load, denied for `ad_storage`/`ad_user_data`/`ad_personalization`/`analytics_storage` unless a stored choice grants them; functionality/security storage granted. Clarity gets a `consentv2` signal with the same state (capital-S keys).
- The banner offers Accept all / Reject non-essential / Customise (analytics and ads separately). GTM loads only after analytics or ads is granted, so GA4, Meta Pixel, server CAPI (originating from the browser GTM client) and Clarity cannot fire for unchosen/rejected visitors. Checkout never depends on consent.
- Every app event carries top-level `consent_analytics` / `consent_ads` booleans. **GTM container work still required for granular grants:** add Data Layer variables for both flags; Meta Pixel tags and the server Meta CAPI tag must additionally require `consent_ads` = true, GA4/Clarity tags `consent_analytics` = true, and enable the consent overview + built-in consent checks on every tag. Without that, an analytics-only grant would still let Meta tags fire once GTM loads.
- Impact: measurement only covers consenting visitors; expect GA4/Meta volume to drop versus the ungated baseline, especially before banner interaction. Judge ads on delivered COD-collected orders, not on pre-consent event volume. Owner/legal may revisit basic vs advanced mode; do not switch without updating policy copy.
- Checkout contact and delivery sections carry `data-clarity-mask="true"`, so Microsoft Clarity never records name, phone or address text (input contents are also masked by Clarity by default). Verify in a signed-in Clarity recording that no checkout PII is readable; masking mode itself is a Clarity project setting outside this repo.

## P0 routing design (28 December 2026)

Use two GA4 Event tags in web GTM, not one tag per event, so a new app event cannot silently go missing again:

1. `GA4 - Ecommerce - All`: Event Name `{{Event}}`, Send Ecommerce data from Data Layer (re-select Data Layer and save; verify `value`, `currency`, `transaction_id` and `pr1` in the outgoing hit, not only the UI). Custom Event regex trigger: `^(view_item_list|select_item|view_item|add_to_cart|remove_from_cart|view_cart|begin_checkout|add_shipping_info|add_payment_info|purchase)$`.
2. `GA4 - Events - All`: Event Name `{{Event}}`, Send Ecommerce data off. Custom Event regex trigger: `^(page_view|generate_lead|contact_click|search)$`. Map `search_term`, `page_location`, `page_title`, `page_referrer`, `method`, `contact_channel` and `contact_location` from Data Layer variables; undefined parameters are omitted.
3. Both tags map `event_id` and, for Meta server deduplication, `x-fb-ck-fbp` / `x-fb-ck-fbc` from first-party cookie variables. Send Ecommerce data does not forward top-level fields. Keep `server_container_url` only as `{{Const - Server Container URL}}` on the Google tag; never hardcode it. Google tag `send_page_view=false`; Enhanced Measurement page loads, history changes, site search and outbound clicks off because the app owns those events.
4. Server GTM: GA4 client with JavaScript Managed cookies until a first-party tagging subdomain exists. One GA4 server tag for all GA4-client events, excluding `event_id`, `x-fb-ck-fbp` and `x-fb-ck-fbc` from GA4. Meta CAPI inherits from the GA4 client only for `page_view`, `view_item`, `add_to_cart`, `begin_checkout`, `add_payment_info`, `purchase`, `generate_lead` and `search`, with the same browser/server `event_id`; do not send the other GA4 funnel events to Meta unless the browser Pixel fires identical names. Verify `event_id` reaches server Event Data; if gtag reserves it, rename the transport parameter and copy it to `event_id` in a Meta-scoped server transformation.
5. GA4 property: timezone `Asia/Dhaka`, currency `BDT`, user/event retention 14 months with reset on new activity. Timezone changes are forward-only and can create a flat spot/spike; currency changes reconvert historical data. Mark `purchase` (once per event) and `generate_lead` as key events; do not mark soft `contact_click`. `generate_lead` is product-page WhatsApp/Messenger intent with `method`; `contact_click` is floating WhatsApp and header/footer phone with `contact_channel`/`contact_location`.
6. Identity/leakage: leave reporting identity Blended. Verify `_ga` stability/domain/expiry, visitor IP (not Stape IP) in server Preview, hostname and US source/device/landing before adding developer/internal/hostname filters in Testing mode. Never filter by country.

## Meta UTM naming

Numeric GA4 campaign values mean Meta auto-tagging without UTMs. For new or duplicated ads only (editing a live ad can re-enter learning), set ad-level URL parameters to:

`utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_id={{campaign.id}}&utm_term={{adset.name}}&utm_content={{ad.name}}&placement={{placement}}`

Name campaigns, ad sets and ads lowercase-hyphenated before first publish because name macros freeze then; IDs survive renames. Do not change spend, audiences or creative for measurement naming.


## Manual PII / Purchase / InitiateCheckout / fbc fix (2027-01-02)

Events Manager evidence: automatic advanced matching OFF, yet manual
activity Purchase 51% first name/phone/surname, InitiateCheckout 33%,
AddToCart 18%, PageView 5% email; Purchase Pixel carried only
order_id/currency/content_type; AddToCart/Purchase browser dedup not
set up; InitiateCheckout coverage 48%, value 76%; fbc not shared on
AddToCart/InitiateCheckout/Purchase. The app dataLayer never carried
identity fields and always carried value/content_ids, so the leak and
the missing fields are GTM tag/variable mapping. Fix in GTM, Preview
first, publish only proven:

1. Root cause inventory (public compiled web GTM v13, 2027-01-02): no
   PII variables and Pixel advancedMatching=false, but
   disableAutoConfig=false on all five Pixel tags — Meta automatic
   form-field scraping can read the filled checkout name/phone at
   Purchase. GA4 tags have enableEuid/user-properties on; Google
   automatic user-provided-data collection can populate user_data
   forwarded via sGTM CAPI; Stape Event Enhancement (gtmeec) can
   persist it to later AddToCart/PageView. Fixes: Disable autoConfig
   = true on all five Pixel tags; GA4 Admin user-provided data
   collection OFF incl. automatically detected; server Meta tag
   Event Enhancement OFF and delete user_data/x-fb-ud-* overrides
   (keep fbp/fbc/IP/UA/event_id only); transformation excluding
   user_data.* and x-fb-ud-* from GA4 and Meta tags; delete unused
   x-fb-ud-fbp/fbc variable; GA4 Events tag page_location/title/
   referrer from sanitized dataLayer variables, not built-in URL
   macros. Automatic advanced matching in Events Manager is already
   OFF — do not turn it back on.
2. Web container: on every Meta Pixel tag (PageView, ViewContent,
   AddToCart, InitiateCheckout, Purchase) delete any manual advanced
   matching / user_data parameters (em, ph, fn, ln, ct, st, zp,
   country, db, ge, external_id) and any variable reading checkout
   form fields, cookies other than _fbp/_fbc, or dataLayer identity
   keys. The app nulls those keys before each event; a tag still
   mapping them must be unmapped, not left to resolve null.
3. Purchase Pixel tag: map value, currency, content_ids, contents,
   num_items, content_type, order_id (top-level dataLayer fields of
   the same names) and event_id = {{DLV - event_id}}, identical to
   the server Purchase. AddToCart/InitiateCheckout/ViewContent Pixel
   tags map the same catalog fields; InitiateCheckout value must
   resolve on every begin_checkout (app sends merchandise value).
4. Every Meta Pixel and server CAPI event carries fbp/fbc: app pushes
   top-level fbp/fbc (cookies, or fbc derived from fbclid after ads
   consent) on every event. Web GA4 transport tags map
   x-fb-ck-fbp/x-fb-ck-fbc from those dataLayer fields (fall back to
   first-party cookie variables); server Meta tag maps fbp/fbc into
   user_data.fbp/fbc only — no other user_data keys. Server GA4 tag
   excludes fbp/fbc/event_id.
5. Consent: Meta Pixel + server CAPI require consent_ads = true;
   browser AddToCart/Purchase firing zero on a day is expected for
   non-consenting visitors, not a reason to bypass consent.
6. Preview proof (no test order): GTM Preview + Meta Test Events with
   a test_event_code session — PageView/ViewContent/AddToCart/
   InitiateCheckout browser+server pairs, same event_id, value/
   currency/content_ids present, fbp/fbc present after an fbclid
   landing, and zero em/ph/fn/ln/external_id in either payload.
   Purchase pair proof waits for the next genuine order; do not place
   a test order. Publish web, then server, only after Preview passes;
   record versions here.
7. Catalogue match (42.4%, purchases 8.1% on 2027-01-02) is a rolling
   historical window including pre-fix events; judge only a fresh
   post-publish window. Feed source of truth is
   /api/v1/storefront/feeds/meta-catalog.csv (SKU/combo ids). Verified
   2027-01-02: live feed 200, 436 items, 14 out of stock, all
   lkfashionmart.com; the wp-content/woo-feed URL in Commerce Manager
   is dead (404, no redirect), so the catalogue's 191 items / 42 out
   of stock is a stale WooCommerce snapshot. Replace the data source
   URL in Commerce Manager, re-ingest (expect 436 / 14), and only then
   judge match rate on a fresh window.
