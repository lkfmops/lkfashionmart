# Pathao fulfillment readiness

**Reviewed:** 2026-12-21
**Status:** Live. Production bookings, pickup, and out-for-delivery movement
were verified in the Pathao Merchant Panel on 2026-12-21; the webhook is
registered at `https://lkfashionmart.com/api/v1/delivery/pathao/webhook`
(it previously pointed at a legacy domain, which silently froze tracking —
the failure that motivated background reconciliation below). COD remittance
reconciliation against Pathao invoices remains a manual finance check.

## Fulfillment flow

Staff confirm an eligible order in LK Fashion Mart, then use **Book order in Pathao** from its order panel. LK Fashion Mart submits the order to Pathao with the active default pickup store, the order's recipient details, Normal Delivery (`delivery_type=48`), Parcel (`item_type=2`), total order-line quantity, and the COD amount due. It uses `0.5 kg` when the catalog has no product weights. This is Pathao's documented minimum and the fallback in Pathao's maintained WooCommerce integration; it is not a measured parcel weight. See the [API contract notes](pathao-merchant-api.md#create-order-fields).

Pathao returns the consignment ID for the panel. A later staff handoff records physical pickup and consumes reserved stock. A booking response alone does not mean the courier collected the parcel. LK Fashion Mart's customer delivery tariff remains separate from Pathao's provider fee.

## Configuration

The production API endpoint is fixed to `https://api-hermes.pathao.com`. Configure the five generic Pathao credentials as GitHub Environment secrets under the same names used in the runtime. `PATHAO_WEBHOOK_SECRET` must match the secret registered with Pathao. Register the callback `https://lkfashionmart.com/api/v1/delivery/pathao/webhook` in the LK Fashion Mart Merchant Panel and verify a provider-delivered order webhook. Staff can recover a missed callback with **Sync status**, which checks Pathao Order Info. In addition, a background reconciliation poll re-checks non-terminal bookings untouched for 30+ minutes every 15 minutes (batch-capped, sequential) through the same verified sync path, and the Delivery Issues page surfaces last-webhook-received time plus stale-booking count/age. The existing `ORDER_PII_ENCRYPTION_KEY` or `ORDER_PII_KEYRING` protects saved Pathao tokens; Pathao does not require a separate LK Fashion Mart token-encryption setting.

`delivery_type=48` is the fixed LK Fashion Mart Normal Delivery policy. There is no `PATHAO_DELIVERY_TYPE` setting, per-order store selector, manual parcel-count/weight form, Pathao price lookup, or Pathao charge calculation in the customer tariff.

## Remaining limits

- Live booking and missed-event recovery are verified (2026-12-21). Provider-delivered webhook arrival after the callback correction is monitored via the Delivery Issues last-received indicator; COD reporting semantics still need finance confirmation against Pathao invoices.
- The supplied Pathao token contract uses the password grant. [RFC 9700 §2.4](https://www.rfc-editor.org/rfc/rfc9700.html#section-2.4) says clients must not use that grant. The provider-required grant needs an explicit security exception or a safer supported grant before broader rollout.
- Pathao's supplied capture does not document Create Order idempotency. LK Fashion Mart therefore preserves an uncertain booking outcome and requires reconciliation before any repeat booking.
- Tracking is webhook-first with two recovery layers: on-demand **Sync status** and the 15-minute background reconciliation poll for stale non-terminal bookings. Unknown provider status spellings keep the last known progress and open a deduplicated Delivery Issues review entry with the raw status instead of freezing silently.
- Webhook verification uses the durable inbox and bounded exponential retries. After eight processing attempts (including attempts reclaimed after a worker lease expires), the event moves to the existing Delivery Issues review flow; a staff recheck starts a fresh retry window. This is LK Fashion Mart's internal recovery policy, not a Pathao-published delivery guarantee.
- The supplied Pathao contract does not document a cancellation request, and Pathao's maintained [WooCommerce integration](https://github.com/pathao-eng/courier-woocommerce-plugin/blob/main/plugin-api.php) does not expose one. LK Fashion Mart therefore does not call an undocumented community endpoint. Staff cancel through Pathao's supported merchant workflow, then sync the provider-confirmed cancellation; LK Fashion Mart unlocks the order only before pickup. Return inspection/restock automation and courier COD-remittance reconciliation are outside this feature.

## Local verification

CI uses deterministic Pathao mocks. Run focused order and Pathao release checks for the exact candidate SHA before deployment; after credential/webhook changes, re-verify one live booking end to end.
