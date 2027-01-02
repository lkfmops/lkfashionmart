import { z } from "zod";
import {
  OffsetPaginationMetadataSchema,
  OffsetPaginationQuerySchema,
} from "../common/pagination.js";
import { OrderReferenceSchema } from "./order-reference.js";

/**
 * Append-only COD collection ledger.
 *
 * One row per staff-recorded money event as cash moves from the customer to
 * LKFM's bank account:
 *
 * - `delivered`     the parcel was handed over and this amount was due.
 * - `collected`     the courier/rider collected this amount from the customer.
 * - `remitted`      the courier remitted this amount to LKFM.
 * - `bank_received` this amount was received in LKFM's bank account.
 * - `discrepancy`   the amount seen at a step differed from what was
 *                   expected; a note explaining it is required.
 *
 * Rows are evidence only. Recording an event never changes an Order's
 * status, collection status, or amounts, and no amount is ever derived or
 * assumed: every figure is exactly what staff recorded from the courier or
 * bank record in front of them. Corrections are new events, never edits.
 */
export const CodCollectionStateSchema = z.enum([
  "delivered",
  "collected",
  "remitted",
  "bank_received",
  "discrepancy",
]);
export type CodCollectionState = z.infer<typeof CodCollectionStateSchema>;

export const COD_COLLECTION_STATE_LABELS: Record<CodCollectionState, string> = {
  delivered: "Delivered (amount due)",
  collected: "Collected from customer",
  remitted: "Remitted by courier",
  bank_received: "Received in bank",
  discrepancy: "Discrepancy",
};

const CodCollectionAmountSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

const CodCollectionNoteSchema = z.string().trim().min(3).max(500);

export const CodCollectionEventInputSchema = z
  .strictObject({
    state: CodCollectionStateSchema,
    amountBdt: CodCollectionAmountSchema,
    /**
     * The Order this event belongs to, when it is about a single Order.
     * Batch remittances and bank credits may have no single Order and are
     * anchored by `consignmentRef` instead.
     */
    orderId: z.uuid().nullable().default(null),
    /** Courier consignment / remittance reference, exactly as printed. */
    consignmentRef: z.string().trim().min(1).max(160).nullable().default(null),
    /**
     * Client-generated key, unique per intended event. Re-submitting the
     * same key with the same payload returns the recorded event instead of
     * recording the money twice.
     */
    idempotencyKey: z.uuid(),
    /** When the money event happened, per the courier/bank record. */
    occurredAt: z.iso.datetime({ offset: true }),
    note: CodCollectionNoteSchema.nullable().default(null),
  })
  .superRefine((input, context) => {
    if (input.orderId === null && input.consignmentRef === null) {
      context.addIssue({
        code: "custom",
        path: ["orderId"],
        message:
          "Record the order, the courier consignment reference, or both so the event can be reconciled.",
      });
    }
    if (input.state === "discrepancy" && input.note === null) {
      context.addIssue({
        code: "custom",
        path: ["note"],
        message: "A discrepancy needs a note explaining the difference.",
      });
    }
  });
export type CodCollectionEventInput = z.infer<
  typeof CodCollectionEventInputSchema
>;

export const CodCollectionEventSchema = z.strictObject({
  id: z.uuid(),
  state: CodCollectionStateSchema,
  amountBdt: CodCollectionAmountSchema,
  orderId: z.uuid().nullable(),
  orderReference: OrderReferenceSchema.nullable(),
  consignmentRef: z.string().min(1).max(160).nullable(),
  idempotencyKey: z.uuid(),
  actorId: z.string().min(1).max(200),
  actorName: z.string().min(1).max(200),
  occurredAt: z.iso.datetime(),
  note: CodCollectionNoteSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type CodCollectionEvent = z.infer<typeof CodCollectionEventSchema>;

/** POST result: `replayed` is true when the idempotency key already existed. */
export const CodCollectionEventRecordedSchema = CodCollectionEventSchema.extend(
  {
    replayed: z.boolean(),
  },
);
export type CodCollectionEventRecorded = z.infer<
  typeof CodCollectionEventRecordedSchema
>;

export const CodCollectionEventListQuerySchema =
  OffsetPaginationQuerySchema.extend({
    state: CodCollectionStateSchema.optional(),
    orderId: z.uuid().optional(),
    consignmentRef: z.string().trim().min(1).max(160).optional(),
  });
export type CodCollectionEventListQuery = z.infer<
  typeof CodCollectionEventListQuerySchema
>;

/**
 * Recorded totals per state over every event matching the order/consignment
 * filters (not just the page; the state filter only narrows the page), so
 * staff can compare delivered vs collected vs remitted vs bank-received.
 * Every state is always present, with zero when nothing is recorded. These
 * are sums of recorded events only; they assert nothing about money that
 * has not been recorded.
 */
export const CodCollectionStateTotalSchema = z.strictObject({
  state: CodCollectionStateSchema,
  eventCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  totalAmountBdt: CodCollectionAmountSchema,
});
export type CodCollectionStateTotal = z.infer<
  typeof CodCollectionStateTotalSchema
>;

export const CodCollectionEventListSchema = z.strictObject({
  events: z.array(CodCollectionEventSchema),
  totals: z.array(CodCollectionStateTotalSchema),
  ...OffsetPaginationMetadataSchema.shape,
});
export type CodCollectionEventList = z.infer<
  typeof CodCollectionEventListSchema
>;

/**
 * Reconciliation derivation (audit 2027-01-02 P1-14): the order's own
 * collection fields and the ledger are two records of the same money.
 * This report derives, per order, what the ledger says and lists every
 * disagreement as an exception for staff to resolve with a correcting
 * ledger event or collection update. It never writes anything.
 */
export const CodReconciliationExceptionSchema = z.enum([
  "delivered_not_collected",
  "collected_not_remitted",
  "remitted_not_bank_received",
  "amount_mismatch",
  "ledger_collected_order_uncollected",
  "order_collected_ledger_missing",
  "state_out_of_order",
  "discrepancy_recorded",
]);
export type CodReconciliationException = z.infer<
  typeof CodReconciliationExceptionSchema
>;

export const CodReconciliationRowSchema = z.strictObject({
  orderId: z.uuid(),
  orderReference: OrderReferenceSchema,
  codAmountDueBdt: CodCollectionAmountSchema,
  orderCollectionStatus: z.enum(["uncollected", "collected", "discrepancy"]),
  orderCollectedAmountBdt: CodCollectionAmountSchema.nullable(),
  /** Latest ledger state in money order, or null when no events. */
  ledgerStage: CodCollectionStateSchema.nullable(),
  ledgerTotals: z.array(CodCollectionStateTotalSchema),
  exceptions: z.array(CodReconciliationExceptionSchema),
});
export type CodReconciliationRow = z.infer<typeof CodReconciliationRowSchema>;

export const CodReconciliationListSchema = z.strictObject({
  rows: z.array(CodReconciliationRowSchema),
  exceptionCount: z.number().int().nonnegative(),
});
export type CodReconciliationList = z.infer<typeof CodReconciliationListSchema>;
