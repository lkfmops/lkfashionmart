import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  CodCollectionState,
  OrderConfirmationAttemptChannel,
  OrderConfirmationAttemptOutcome,
  OrderPayment,
  OrderReturnItem,
  OrderReturnOutcome,
  OrderReturnStatus,
} from "@lkfashionmart/contracts";
import type { OrderAddressSnapshotEnvelope } from "./order-address-crypto.js";
import { user } from "../auth/auth-schema.js";
import { quoteSnapshot } from "../quote/quote-schema.js";
import { inventoryStockReservation } from "../inventory/inventory-schema.js";
import { catalogProduct } from "../catalog/catalog-schema.js";

export const ordersSchema = pgSchema("orders");

export const checkoutDraft = ordersSchema.table(
  "checkout_draft",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerHash: text("owner_hash").notNull(),
    customerId: text("customer_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    guestCartHash: text("guest_cart_hash"),
    guestCartIdCiphertext: text("guest_cart_id_ciphertext"),
    cartRevision: bigint("cart_revision", { mode: "number" }).notNull(),
    version: integer("version").notNull().default(1),
    formCiphertext: text("form_ciphertext").notNull(),
    items: jsonb("items").notNull(),
    estimatedTotalBdt: bigint("estimated_total_bdt", { mode: "number" }),
    deliveryZone: text("delivery_zone"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    destination: jsonb("destination"),
    outcome: text("outcome").notNull().default("new"),
    attemptCount: integer("attempt_count").notNull().default(0),
    callbackAt: timestamp("callback_at", { withTimezone: true }),
    lastCustomerActivityAt: timestamp("last_customer_activity_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("checkout_draft_owner_uidx").on(table.ownerHash),
    index("checkout_draft_activity_idx").on(
      table.lastCustomerActivityAt,
      table.id,
    ),
    check(
      "checkout_draft_owner_check",
      sql`(${table.customerId} is not null and ${table.guestCartHash} is null and ${table.guestCartIdCiphertext} is null) or (${table.customerId} is null and ${table.guestCartHash} ~ '^[0-9a-f]{64}$' and ${table.guestCartIdCiphertext} is not null)`,
    ),
    check(
      "checkout_draft_version_check",
      sql`${table.version} > 0 and ${table.cartRevision} between 0 and 9007199254740991`,
    ),
    check(
      "checkout_draft_outcome_check",
      sql`${table.outcome} in ('new','no_answer','interested','call_back','declined','do_not_contact')`,
    ),
    check(
      "checkout_draft_items_check",
      sql`jsonb_typeof(${table.items}) = 'array'`,
    ),
    check("checkout_draft_attempts_check", sql`${table.attemptCount} >= 0`),
  ],
);

export const checkoutCallSuppression = ordersSchema.table(
  "checkout_call_suppression",
  {
    phoneHash: text("phone_hash").primaryKey(),
  },
);

export const customerOrder = ordersSchema.table(
  "order_header",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reference: text("reference").notNull(),
    customerId: text("customer_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    guestCartHash: text("guest_cart_hash"),
    guestAccessTokenHash: text("guest_access_token_hash"),
    guestAccessExpiresAt: timestamp("guest_access_expires_at", {
      withTimezone: true,
    }),
    sourceDraftId: uuid("source_draft_id"),
    createdByStaffId: text("created_by_staff_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    channel: text("channel")
      .$type<"website" | "whatsapp" | "messenger" | "phone" | "other">()
      .notNull()
      .default("other"),
    // Test orders (staff verification, measurement checks) must never
    // report Purchase or pollute refund signals. Set at manual creation
    // or by staff afterwards; checkout orders default to real.
    isTest: boolean("is_test").notNull().default(false),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    holdReasonCode: text("hold_reason_code").$type<"H1" | "H2" | "H3" | "H4">(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quoteSnapshot.id, { onDelete: "restrict" }),
    cartRevision: bigint("cart_revision", { mode: "number" }).notNull(),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => inventoryStockReservation.id, { onDelete: "restrict" }),
    addressSnapshot: jsonb("address_snapshot")
      .$type<OrderAddressSnapshotEnvelope>()
      .notNull(),
    addressSearchTokens: text("address_search_tokens").array().notNull(),
    status: text("status")
      .$type<"pending" | "no_answer" | "confirmed" | "on_hold" | "cancelled">()
      .notNull()
      .default("pending"),
    paymentMethod: text("payment_method").notNull().default("cod"),
    collectionStatus: text("collection_status")
      .$type<"uncollected" | "collected" | "discrepancy">()
      .notNull()
      .default("uncollected"),
    collectedAmountBdt: bigint("collected_amount_bdt", { mode: "number" }),
    collectionReason: text("collection_reason"),
    fulfillmentStatus: text("fulfillment_status")
      .$type<
        | "not_started"
        | "awaiting_dispatch"
        | "dispatched"
        | "partially_delivered"
        | "delivered"
        | "delivery_failed"
        | "returned"
        | "cancelled"
      >()
      .notNull(),
    dispatchCommandId: uuid("dispatch_command_id"),
    dispatchRequestFingerprint: text("dispatch_request_fingerprint"),
    deliveryProvider: text("delivery_provider").$type<"manual" | "pathao">(),
    deliveryOperator: text("delivery_operator"),
    handoffReference: text("handoff_reference"),
    dispatchedBy: text("dispatched_by").references(() => user.id, {
      onDelete: "restrict",
    }),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    fulfillmentOutcomeReason: text("fulfillment_outcome_reason"),
    fulfillmentOutcomeAt: timestamp("fulfillment_outcome_at", {
      withTimezone: true,
    }),
    // The timeout value remains for Orders cancelled before migration 0047.
    cancellationReason: text("cancellation_reason").$type<
      "staff_cancelled" | "C1" | "C2" | "C3" | "C4" | "C5" | "C6"
    >(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    merchandiseGrossBdt: bigint("merchandise_gross_bdt", {
      mode: "number",
    }).notNull(),
    manualDiscountBdt: bigint("manual_discount_bdt", { mode: "number" })
      .notNull()
      .default(0),
    deliveryAmountBdt: bigint("delivery_amount_bdt", {
      mode: "number",
    }).notNull(),
    totalBdt: bigint("total_bdt", { mode: "number" }).notNull(),
    codAmountDueBdt: bigint("cod_amount_due_bdt", { mode: "number" }).notNull(),
    advancePaidBdt: bigint("advance_paid_bdt", { mode: "number" })
      .notNull()
      .default(0),
    deliverySnapshot: jsonb("delivery_snapshot").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("order_reference_uidx").on(table.reference),
    uniqueIndex("order_quote_uidx").on(table.quoteId),
    uniqueIndex("order_source_draft_uidx").on(table.sourceDraftId),
    index("order_created_id_idx").on(table.createdAt.desc(), table.id.desc()),
    index("order_customer_created_idx").on(table.customerId, table.createdAt),
    index("order_status_created_idx").on(table.status, table.createdAt),
    index("order_address_search_tokens_gin_idx").using(
      "gin",
      table.addressSearchTokens,
    ),
    index("order_guest_cart_revision_idx")
      .on(table.guestCartHash, table.cartRevision)
      .where(sql`${table.guestCartHash} is not null`),
    uniqueIndex("order_dispatch_command_uidx").on(table.dispatchCommandId),
    check(
      "order_reference_check",
      sql`${table.reference} ~ '^(AA-[0-9A-F]{12}|ORD-[0-9]{3}-[0-9]{5})$'`,
    ),
    check(
      "order_owner_check",
      sql`(${table.customerId} is not null and ${table.guestCartHash} is null and ${table.guestAccessTokenHash} is null and ${table.guestAccessExpiresAt} is null) or (${table.customerId} is null and ${table.guestCartHash} is not null and ${table.guestCartHash} ~ '^[0-9a-f]{64}$' and ((${table.sourceDraftId} is not null and ${table.guestAccessTokenHash} is null and ${table.guestAccessExpiresAt} is null) or (${table.sourceDraftId} is null and ${table.createdByStaffId} is null and ${table.guestAccessTokenHash} is not null and ${table.guestAccessTokenHash} ~ '^[0-9a-f]{64}$' and ${table.guestAccessExpiresAt} is not null and ${table.guestAccessExpiresAt} = ${table.createdAt} + interval '30 days') or (${table.sourceDraftId} is null and ${table.createdByStaffId} is not null and ${table.guestAccessTokenHash} is null and ${table.guestAccessExpiresAt} is null)))`,
    ),
    check(
      "order_staff_source_check",
      sql`${table.sourceDraftId} is null or ${table.createdByStaffId} is not null`,
    ),
    check(
      "order_guest_token_hash_check",
      sql`${table.guestAccessTokenHash} is null or ${table.guestAccessTokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "order_cart_revision_check",
      sql`${table.cartRevision} between 0 and 9007199254740991`,
    ),
    check(
      "order_status_check",
      sql`${table.status} in ('pending', 'no_answer', 'confirmed', 'on_hold', 'cancelled')`,
    ),
    check(
      "order_channel_check",
      sql`${table.channel} in ('website', 'whatsapp', 'messenger', 'phone', 'other')`,
    ),
    check(
      "order_utm_check",
      sql`(${table.utmSource} is null or length(${table.utmSource}) between 1 and 120) and (${table.utmMedium} is null or length(${table.utmMedium}) between 1 and 120) and (${table.utmCampaign} is null or length(${table.utmCampaign}) between 1 and 120)`,
    ),
    check(
      "order_hold_reason_check",
      sql`(${table.status} = 'on_hold' and (${table.holdReasonCode} is null or ${table.holdReasonCode} in ('H1', 'H2', 'H3', 'H4'))) or (${table.status} <> 'on_hold' and ${table.holdReasonCode} is null)`,
    ),
    check(
      "order_confirmed_at_check",
      sql`${table.confirmedAt} is null or ${table.confirmedAt} >= ${table.createdAt}`,
    ),
    index("order_channel_created_idx").on(table.channel, table.createdAt),
    check(
      "order_initial_state_check",
      sql`(${table.status} <> 'pending' or ${table.fulfillmentStatus} = 'not_started')
        and (${table.status} <> 'no_answer' or ${table.fulfillmentStatus} = 'not_started')
        and (${table.status} <> 'on_hold' or ${table.fulfillmentStatus} in ('not_started', 'awaiting_dispatch'))
        and (${table.status} <> 'confirmed' or (${table.fulfillmentStatus} in ('awaiting_dispatch', 'dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and ${table.cancellationReason} is null and ${table.cancelledAt} is null))
        and (${table.status} <> 'cancelled' or (${table.fulfillmentStatus} = 'cancelled' and ${table.cancelledAt} is not null and ${table.cancelledAt} >= ${table.createdAt} and ${table.cancellationReason} in ('staff_cancelled', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6')))
        and ((${table.status} = 'cancelled' and ${table.cancellationReason} is not null and ${table.cancelledAt} is not null) or (${table.status} <> 'cancelled' and ${table.cancellationReason} is null and ${table.cancelledAt} is null))
        and ((${table.fulfillmentStatus} in ('dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and ${table.dispatchCommandId} is not null and ${table.dispatchRequestFingerprint} is not null and ${table.dispatchRequestFingerprint} ~ '^[0-9a-f]{64}$' and ${table.deliveryOperator} is not null and ${table.deliveryOperator} = btrim(${table.deliveryOperator}) and length(${table.deliveryOperator}) between 2 and 120 and (${table.dispatchedBy} is not null or ${table.deliveryProvider} = 'pathao') and ${table.dispatchedAt} is not null) or (${table.fulfillmentStatus} not in ('dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and ${table.dispatchCommandId} is null and ${table.dispatchRequestFingerprint} is null and ${table.deliveryOperator} is null and ${table.handoffReference} is null and ${table.dispatchedBy} is null and ${table.dispatchedAt} is null))
        and ((${table.fulfillmentStatus} in ('partially_delivered', 'delivered', 'delivery_failed', 'returned') and ${table.fulfillmentOutcomeReason} is not null and ${table.fulfillmentOutcomeReason} = btrim(${table.fulfillmentOutcomeReason}) and length(${table.fulfillmentOutcomeReason}) between 3 and 500) or (${table.fulfillmentStatus} not in ('partially_delivered', 'delivered', 'delivery_failed', 'returned') and ${table.fulfillmentOutcomeReason} is null))
        and (${table.handoffReference} is null or (${table.handoffReference} = btrim(${table.handoffReference}) and length(${table.handoffReference}) between 1 and 160))`,
    ),
    check(
      "order_delivery_provider_check",
      sql`(${table.fulfillmentStatus} in ('dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and (${table.deliveryProvider} is null or ${table.deliveryProvider} in ('manual', 'pathao'))) or (${table.fulfillmentStatus} not in ('dispatched', 'partially_delivered', 'delivered', 'delivery_failed', 'returned') and ${table.deliveryProvider} is null)`,
    ),
    check(
      "order_collection_status_check",
      sql`(${table.collectionStatus} = 'uncollected' and ${table.collectedAmountBdt} is null and ${table.collectionReason} is null) or (${table.collectionStatus} in ('collected', 'discrepancy') and ${table.collectedAmountBdt} is not null and ${table.collectedAmountBdt} between 0 and 9007199254740991 and ${table.collectionReason} is not null and ${table.collectionReason} = btrim(${table.collectionReason}) and length(${table.collectionReason}) between 3 and 500)`,
    ),
    check(
      "order_collection_amount_status_check",
      sql`(${table.collectionStatus} = 'collected' and ${table.collectedAmountBdt} is not null and ${table.collectedAmountBdt} = ${table.codAmountDueBdt}) or (${table.collectionStatus} = 'discrepancy' and ${table.collectedAmountBdt} is not null and ${table.collectedAmountBdt} <> ${table.codAmountDueBdt}) or ${table.collectionStatus} = 'uncollected'`,
    ),
    check(
      "order_advance_paid_check",
      sql`${table.advancePaidBdt} between 0 and 9007199254740991`,
    ),
    check("order_cod_method_check", sql`${table.paymentMethod} = 'cod'`),
    check(
      "order_amount_check",
      sql`${table.merchandiseGrossBdt} between 0 and 9007199254740991 and ${table.manualDiscountBdt} between 0 and ${table.merchandiseGrossBdt} and ${table.deliveryAmountBdt} between 0 and 9007199254740991 and ${table.totalBdt} between 1 and 9007199254740991 and ${table.codAmountDueBdt} between 0 and 9007199254740991 and ${table.totalBdt} = ${table.merchandiseGrossBdt} + ${table.deliveryAmountBdt} - ${table.manualDiscountBdt}`,
    ),
    check(
      "order_snapshot_object_check",
      sql`jsonb_typeof(${table.deliverySnapshot}) = 'object'`,
    ),
    check(
      "order_address_snapshot_check",
      sql`jsonb_typeof(${table.addressSnapshot}) = 'object'`,
    ),
    check(
      "order_address_search_tokens_check",
      sql`cardinality(${table.addressSearchTokens}) > 0`,
    ),
  ],
);

export const orderPayment = ordersSchema.table(
  "order_payment",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    kind: text("kind").$type<OrderPayment["kind"]>().notNull(),
    amountBdt: bigint("amount_bdt", { mode: "number" }).notNull(),
    method: text("method").$type<OrderPayment["method"]>().notNull(),
    reference: text("reference"),
    refundKind: text("refund_kind").$type<
      "returned_goods" | "money_correction"
    >(),
    correctionReason: text("correction_reason"),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("order_payment_order_idx").on(table.orderId, table.createdAt),
    uniqueIndex("order_payment_transaction_uidx")
      .on(table.method, sql`upper(${table.reference})`)
      .where(
        sql`${table.kind} = 'advance' and ${table.method} <> 'exchange' and length(${table.reference}) >= 8`,
      ),
    check(
      "order_payment_kind_check",
      sql`${table.kind} in ('advance', 'refund', 'return_refund')`,
    ),
    check(
      "order_payment_amount_check",
      sql`${table.amountBdt} between 1 and 9007199254740991`,
    ),
    check(
      "order_payment_method_check",
      sql`${table.method} in ('bkash', 'nagad', 'rocket', 'bank', 'cash', 'other', 'exchange')`,
    ),
    check(
      "order_payment_refund_kind_check",
      sql`(${table.refundKind} is null and ${table.correctionReason} is null) or (${table.refundKind} = 'returned_goods' and ${table.correctionReason} is null) or (${table.refundKind} = 'money_correction' and ${table.correctionReason} is not null and length(btrim(${table.correctionReason})) between 3 and 500)`,
    ),
    check(
      "order_payment_reference_check",
      sql`${table.reference} is null or (${table.reference} = btrim(${table.reference}) and length(${table.reference}) between 1 and 64)`,
    ),
  ],
);

/**
 * Append-only ledger of staff attempts to confirm a COD Order with the
 * customer. One row per attempt; rows are never updated or deleted by the
 * API (runtime grants are SELECT/INSERT only). Recording an attempt does
 * not change the Order status and does not message the customer.
 */
export const orderConfirmationAttempt = ordersSchema.table(
  "order_confirmation_attempt",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    attemptedAt: timestamp("attempted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    channel: text("channel").$type<OrderConfirmationAttemptChannel>().notNull(),
    outcome: text("outcome").$type<OrderConfirmationAttemptOutcome>().notNull(),
    reason: text("reason"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  },
  (table) => [
    index("order_confirmation_attempt_order_idx").on(
      table.orderId,
      table.attemptedAt,
      table.id,
    ),
    index("order_confirmation_attempt_next_idx")
      .on(table.nextAttemptAt, table.orderId)
      .where(sql`${table.nextAttemptAt} is not null`),
    check(
      "order_confirmation_attempt_channel_check",
      sql`${table.channel} in ('call', 'whatsapp', 'messenger', 'other')`,
    ),
    check(
      "order_confirmation_attempt_outcome_check",
      sql`${table.outcome} in ('no_answer', 'confirmed', 'hold', 'cancelled', 'callback')`,
    ),
    check(
      "order_confirmation_attempt_reason_check",
      sql`(${table.reason} is null or (${table.reason} = btrim(${table.reason}) and length(${table.reason}) between 3 and 500)) and (${table.outcome} not in ('no_answer', 'hold', 'cancelled') or ${table.reason} is not null)`,
    ),
    check(
      "order_confirmation_attempt_next_check",
      sql`(${table.nextAttemptAt} is null or ${table.nextAttemptAt} > ${table.attemptedAt}) and (${table.outcome} <> 'callback' or ${table.nextAttemptAt} is not null) and (${table.outcome} not in ('confirmed', 'cancelled') or ${table.nextAttemptAt} is null)`,
    ),
  ],
);

/**
 * Append-only COD collection ledger: one row per staff-recorded money event
 * (delivered / collected / remitted / bank_received / discrepancy) as cash
 * moves from the customer to LKFM's bank account. Rows are never updated or
 * deleted by the API (runtime grants are SELECT/INSERT only); corrections
 * are new events. Recording an event does not change the Order's status,
 * collection status, or amounts, and no amount is derived: every figure is
 * exactly what staff recorded from the courier or bank record.
 *
 * `order_id` is nullable because a courier remittance or bank credit can
 * cover many Orders at once; such batch events are anchored by
 * `consignment_ref`. At least one of the two anchors is always present.
 * `idempotency_key` is unique so a retried submission can never record the
 * same money twice.
 */
export const codCollectionEvent = ordersSchema.table(
  "cod_collection_event",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    state: text("state").$type<CodCollectionState>().notNull(),
    amountBdt: bigint("amount_bdt", { mode: "number" }).notNull(),
    orderId: uuid("order_id").references(() => customerOrder.id, {
      onDelete: "restrict",
    }),
    consignmentRef: text("consignment_ref"),
    idempotencyKey: uuid("idempotency_key").notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("cod_collection_event_idempotency_uidx").on(
      table.idempotencyKey,
    ),
    index("cod_collection_event_occurred_idx").on(
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    index("cod_collection_event_order_idx")
      .on(table.orderId, table.occurredAt)
      .where(sql`${table.orderId} is not null`),
    index("cod_collection_event_consignment_idx")
      .on(table.consignmentRef, table.occurredAt)
      .where(sql`${table.consignmentRef} is not null`),
    index("cod_collection_event_state_idx").on(
      table.state,
      table.occurredAt.desc(),
    ),
    check(
      "cod_collection_event_state_check",
      sql`${table.state} in ('delivered', 'collected', 'remitted', 'bank_received', 'discrepancy')`,
    ),
    check(
      "cod_collection_event_amount_check",
      sql`${table.amountBdt} between 0 and 9007199254740991`,
    ),
    check(
      "cod_collection_event_anchor_check",
      sql`${table.orderId} is not null or ${table.consignmentRef} is not null`,
    ),
    check(
      "cod_collection_event_consignment_ref_check",
      sql`${table.consignmentRef} is null or (${table.consignmentRef} = btrim(${table.consignmentRef}) and length(${table.consignmentRef}) between 1 and 160)`,
    ),
    check(
      "cod_collection_event_note_check",
      sql`(${table.note} is null or (${table.note} = btrim(${table.note}) and length(${table.note}) between 3 and 500)) and (${table.state} <> 'discrepancy' or ${table.note} is not null)`,
    ),
  ],
);

export const orderRestock = ordersSchema.table(
  "order_restock",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    variantId: uuid("variant_id").notNull(),
    quantity: integer("quantity").notNull(),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("order_restock_order_idx").on(table.orderId, table.variantId),
    check("order_restock_quantity_check", sql`${table.quantity} > 0`),
  ],
);

export const orderReturn = ordersSchema.table(
  "order_return",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    status: text("status")
      .$type<OrderReturnStatus>()
      .notNull()
      .default("received"),
    outcome: text("outcome").$type<OrderReturnOutcome>(),
    items: jsonb("items").$type<OrderReturnItem[]>().notNull(),
    consignmentRef: text("consignment_ref"),
    reason: text("reason").notNull(),
    conditionNote: text("condition_note"),
    receivedBy: text("received_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    inspectedBy: text("inspected_by").references(() => user.id, {
      onDelete: "restrict",
    }),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    inspectedAt: timestamp("inspected_at", { withTimezone: true }),
  },
  (table) => [
    index("order_return_order_idx").on(table.orderId, table.receivedAt),
    check(
      "order_return_status_check",
      sql`${table.status} in ('received', 'inspected', 'closed')`,
    ),
    check(
      "order_return_outcome_check",
      sql`(${table.status} = 'received' and ${table.outcome} is null and ${table.inspectedAt} is null) or (${table.status} in ('inspected', 'closed') and ${table.outcome} in ('restockable', 'refund_only', 'exchange', 'rejected') and ${table.inspectedAt} is not null and ${table.conditionNote} is not null)`,
    ),
  ],
);

export const orderReferenceCounter = ordersSchema.table(
  "order_reference_counter",
  {
    year: integer("year").primaryKey(),
    lastNumber: integer("last_number").notNull(),
  },
  (table) => [
    check(
      "order_reference_counter_year_check",
      sql`${table.year} between 1 and 9999`,
    ),
    check(
      "order_reference_counter_number_check",
      sql`${table.lastNumber} between 1 and 99999`,
    ),
  ],
);

/**
 * A reference an Order no longer carries. It stays reserved for that Order:
 * customers, Pathao, invoices and analytics may still quote it, so tracking
 * and staff search resolve it, and it is never issued to another Order.
 */
export const orderReferenceAlias = ordersSchema.table(
  "order_reference_alias",
  {
    reference: text("reference").primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    recordedBy: text("recorded_by")
      .notNull()
      .default(sql`current_user`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("order_reference_alias_order_idx").on(table.orderId),
    check(
      "order_reference_alias_reference_check",
      sql`${table.reference} ~ '^(AA-[0-9A-F]{12}|ORD-[0-9]{3}-[0-9]{5})$'`,
    ),
    check(
      "order_reference_alias_reason_check",
      sql`length(btrim(${table.reason})) between 3 and 500`,
    ),
  ],
);

export const orderPathaoBookingClaim = ordersSchema.table(
  "pathao_booking_claim",
  {
    orderId: uuid("order_id")
      .primaryKey()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    commandId: uuid("command_id").notNull(),
    requestFingerprint: text("request_fingerprint").notNull(),
    status: text("status")
      .$type<
        "submitting" | "booked" | "outcome_unknown" | "reconciliation_required"
      >()
      .notNull(),
    lastErrorCode: text("last_error_code"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("order_pathao_booking_claim_command_uidx").on(table.commandId),
    index("order_pathao_booking_claim_stale_idx")
      .on(table.createdAt, table.orderId)
      .where(sql`${table.status} = 'submitting'`),
    check(
      "order_pathao_booking_claim_fingerprint_check",
      sql`${table.requestFingerprint} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "order_pathao_booking_claim_status_check",
      sql`${table.status} in ('submitting', 'booked', 'outcome_unknown', 'reconciliation_required')`,
    ),
    check(
      "order_pathao_booking_claim_error_check",
      sql`${table.lastErrorCode} is null or ${table.lastErrorCode} ~ '^PATHAO_[A-Z0-9_]+$'`,
    ),
  ],
);

export const orderComboGroup = ordersSchema.table(
  "combo_group",
  {
    id: uuid("id").primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    comboProductId: uuid("combo_product_id")
      .notNull()
      .references(() => catalogProduct.id, { onDelete: "restrict" }),
    comboRevision: integer("combo_revision").notNull(),
    comboName: text("combo_name").notNull(),
    selectionMode: text("selection_mode").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceBdt: bigint("unit_price_bdt", { mode: "number" }).notNull(),
    grossAmountBdt: bigint("gross_amount_bdt", { mode: "number" }).notNull(),
    selections: jsonb("selections").notNull(),
    acceptedComponents: jsonb("accepted_components")
      .$type<
        Array<{
          componentId: string;
          selectionIndex?: number;
          quantity: number;
        }>
      >()
      .notNull()
      .default([]),
    deliveryOutcome: text("delivery_outcome")
      .$type<
        | "pending"
        | "complete"
        | "incomplete"
        | "redelivered_complete"
        | "declined"
      >()
      .notNull()
      .default("pending"),
    outcomeReason: text("outcome_reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("order_combo_group_order_idx").on(table.orderId, table.id),
    check("order_combo_group_revision_check", sql`${table.comboRevision} > 0`),
    check(
      "order_combo_group_quantity_check",
      sql`${table.quantity} between 1 and 10`,
    ),
    check(
      "order_combo_group_selection_mode_check",
      sql`${table.selectionMode} in ('fixed_combo', 'mix_colors_one_size', 'mix_sizes_and_colors')`,
    ),
    check(
      "order_combo_group_amount_check",
      sql`${table.unitPriceBdt} between 0 and 9007199254740991 and ${table.grossAmountBdt} between 0 and 9007199254740991 and ${table.grossAmountBdt} = ${table.unitPriceBdt} * ${table.quantity}`,
    ),
    check(
      "order_combo_group_snapshot_check",
      sql`jsonb_typeof(${table.selections}) = 'array' and jsonb_array_length(${table.selections}) between 2 and 10`,
    ),
    check(
      "order_combo_group_accepted_components_check",
      sql`jsonb_typeof(${table.acceptedComponents}) = 'array' and jsonb_array_length(${table.acceptedComponents}) <= 10`,
    ),
    check(
      "order_combo_group_outcome_check",
      sql`(${table.deliveryOutcome} in ('pending', 'complete', 'incomplete', 'redelivered_complete', 'declined') and ((${table.deliveryOutcome} = 'pending' and ${table.outcomeReason} is null) or (${table.deliveryOutcome} <> 'pending' and ${table.outcomeReason} is not null and ${table.outcomeReason} = btrim(${table.outcomeReason}) and length(${table.outcomeReason}) between 3 and 500)))`,
    ),
  ],
);

export const customerOrderLine = ordersSchema.table(
  "order_line",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    comboGroupId: uuid("combo_group_id").references(() => orderComboGroup.id, {
      onDelete: "restrict",
    }),
    variantId: uuid("variant_id").notNull(),
    quantity: integer("quantity").notNull(),
    acceptedQuantity: integer("accepted_quantity"),
    unitPriceBdt: bigint("unit_price_bdt", { mode: "number" }).notNull(),
    grossAmountBdt: bigint("gross_amount_bdt", { mode: "number" }).notNull(),
    productSnapshot: jsonb("product_snapshot").notNull(),
  },
  (table) => [
    uniqueIndex("order_line_order_variant_group_uidx")
      .on(table.orderId, table.variantId)
      .where(sql`${table.comboGroupId} is null`),
    index("order_line_variant_idx").on(table.variantId),
    check("order_line_quantity_check", sql`${table.quantity} between 1 and 10`),
    check(
      "order_line_accepted_quantity_check",
      sql`${table.acceptedQuantity} is null or (${table.comboGroupId} is null and ${table.acceptedQuantity} between 0 and ${table.quantity})`,
    ),
    check(
      "order_line_amount_check",
      sql`${table.unitPriceBdt} between 0 and 9007199254740991 and ${table.grossAmountBdt} between 0 and 9007199254740991 and ${table.grossAmountBdt} = ${table.unitPriceBdt} * ${table.quantity}`,
    ),
    check(
      "order_line_snapshot_object_check",
      sql`jsonb_typeof(${table.productSnapshot}) = 'object'`,
    ),
  ],
);

export const orderIdempotency = ordersSchema.table(
  "idempotency",
  {
    ownerHash: text("owner_hash").notNull(),
    keyHash: text("key_hash").notNull(),
    requestFingerprint: text("request_fingerprint").notNull(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("order_idempotency_owner_key_uidx").on(
      table.ownerHash,
      table.keyHash,
    ),
    uniqueIndex("order_idempotency_order_uidx").on(table.orderId),
    check(
      "order_idempotency_owner_hash_check",
      sql`${table.ownerHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "order_idempotency_key_hash_check",
      sql`${table.keyHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "order_idempotency_fingerprint_check",
      sql`${table.requestFingerprint} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

/**
 * Admin-configurable COD reservation expiry policy (P0-7). Singleton row;
 * when absent the API serves COD_RESERVATION_DEFAULTS from contracts.
 * Thresholds are hours since the order's last update, per unconfirmed
 * status. Confirmed orders never expire.
 */
export const codReservationPolicy = ordersSchema.table(
  "cod_reservation_policy",
  {
    id: text("id").primaryKey(),
    enabled: integer("enabled").notNull().default(1),
    pendingHours: integer("pending_hours").notNull().default(72),
    noAnswerHours: integer("no_answer_hours").notNull().default(120),
    onHoldHours: integer("on_hold_hours").notNull().default(168),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "restrict",
    }),
  },
  (table) => [
    check(
      "cod_reservation_policy_singleton_check",
      sql`${table.id} = 'default'`,
    ),
    check(
      "cod_reservation_policy_values_check",
      sql`${table.enabled} in (0, 1) and ${table.pendingHours} between 1 and 1440 and ${table.noAnswerHours} between 1 and 1440 and ${table.onHoldHours} between 1 and 1440 and ${table.version} >= 1`,
    ),
  ],
);
