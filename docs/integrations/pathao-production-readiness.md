# Pathao fulfillment readiness

**Reviewed:** not yet reviewed for LK Fashion Mart
**Status:** Not qualified. LK Fashion Mart has no production release, Pathao credential setup, live booking, webhook delivery, missed-event recovery check, or COD reporting confirmation on record.

## Fulfillment flow

Staff confirm an eligible order in LK Fashion Mart, then use **Book order in Pathao** from its order panel. LK Fashion Mart submits the order to Pathao with the active default pickup store, the order's recipient details, Normal Delivery (`delivery_type=48`), Parcel (`item_type=2`), total order-line quantity, and the COD amount due. It uses `0.5 kg` when the catalog has no product weights. This is Pathao's documented minimum and the fallback in Pathao's maintained WooCommerce integration; it is not a measured parcel weight. See the [API contract notes](pathao-merchant-api.md#create-order-fields).

Pathao returns the consignment ID for the panel. A later staff handoff records physical pickup and consumes reserved stock. A booking response alone does not mean the courier collected the parcel. LK Fashion Mart's customer delivery tariff remains separate from Pathao's provider fee.

## Configuration

The production API endpoint is fixed to `https://api-hermes.pathao.com`. Configure the five generic Pathao credentials as GitHub Environment secrets under the same names used in the runtime. `PATHAO_WEBHOOK_SECRET` must match the secret registered with Pathao. Register the callback `https://lkfashionmart.com/api/v1/delivery/pathao/webhook` in the LK Fashion Mart Merchant Panel and verify a provider-delivered order webhook. Staff can recover a missed callback with **Sync status**, which checks Pathao Order Info; this is not background polling. The existing `ORDER_PII_ENCRYPTION_KEY` or `ORDER_PII_KEYRING` protects saved Pathao tokens; Pathao does not require a separate LK Fashion Mart token-encryption setting.

`delivery_type=48` is the fixed LK Fashion Mart Normal Delivery policy. There is no `PATHAO_DELIVERY_TYPE` setting, per-order store selector, manual parcel-count/weight form, Pathao price lookup, or Pathao charge calculation in the customer tariff.

## Remaining limits

- Live booking, provider-delivered webhooks, on-demand missed-event recovery, and COD reporting semantics are unverified for LK Fashion Mart and must be confirmed against its own merchant account.
- The supplied Pathao token contract uses the password grant. [RFC 9700 §2.4](https://www.rfc-editor.org/rfc/rfc9700.html#section-2.4) says clients must not use that grant. The provider-required grant needs an explicit security exception or a safer supported grant before broader rollout.
- Pathao's supplied capture does not document Create Order idempotency. LK Fashion Mart therefore preserves an uncertain booking outcome and requires reconciliation before any repeat booking.
- The app receives tracking through Pathao webhooks and provides on-demand status sync using the documented Order Info endpoint; it does not poll in the background.
- Webhook verification uses the durable inbox and bounded exponential retries. After eight processing attempts (including attempts reclaimed after a worker lease expires), the event moves to the existing Delivery Issues review flow; a staff recheck starts a fresh retry window. This is LK Fashion Mart's internal recovery policy, not a Pathao-published delivery guarantee.
- The supplied Pathao contract does not document a cancellation request, and Pathao's maintained [WooCommerce integration](https://github.com/pathao-eng/courier-woocommerce-plugin/blob/main/plugin-api.php) does not expose one. LK Fashion Mart therefore does not call an undocumented community endpoint. Staff cancel through Pathao's supported merchant workflow, then sync the provider-confirmed cancellation; LK Fashion Mart unlocks the order only before pickup. Return inspection/restock automation and courier COD-remittance reconciliation are outside this feature.

## Local verification

CI uses deterministic Pathao mocks. Run focused order and Pathao release checks, including live qualification, for the exact candidate SHA before the first LK Fashion Mart deployment.
