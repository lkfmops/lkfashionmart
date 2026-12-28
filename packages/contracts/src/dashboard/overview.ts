import { z } from "zod";
import { MAX_LIST_PAGE_SIZE } from "../common/pagination.js";
import { OrderReferenceSchema } from "../orders/order-reference.js";

export const DashboardRangeSchema = z.enum(["7d", "30d", "90d"]);
export type DashboardRange = z.infer<typeof DashboardRangeSchema>;

export const DashboardOverviewQuerySchema = z.strictObject({
  range: DashboardRangeSchema.default("30d"),
});
export type DashboardOverviewQuery = z.infer<
  typeof DashboardOverviewQuerySchema
>;

const NonnegativeSafeIntegerSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
const NonnegativeSafeDecimalSchema = z
  .number()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
const SafeAmountSchema = z
  .number()
  .int()
  .max(Number.MAX_SAFE_INTEGER)
  .min(-Number.MAX_SAFE_INTEGER);

export function dashboardNetRecordedPaymentsBdt(summary: {
  codReconciledBdt: number;
  advanceReceivedBdt: number;
  refundedBdt: number;
}): number | null {
  const { codReconciledBdt, advanceReceivedBdt, refundedBdt } = summary;
  if (
    ![codReconciledBdt, advanceReceivedBdt, refundedBdt].every(
      Number.isSafeInteger,
    )
  ) {
    return null;
  }
  const net =
    BigInt(codReconciledBdt) + BigInt(advanceReceivedBdt) - BigInt(refundedBdt);
  const limit = BigInt(Number.MAX_SAFE_INTEGER);
  return net < -limit || net > limit ? null : Number(net);
}

/**
 * Live-queue ageing in whole hours: under 24h, 24h to under 48h, and 48h or
 * older. The age basis differs per queue and is documented with the metric;
 * buckets never imply a promised service level.
 */
export const DashboardAgeBucketsSchema = z.strictObject({
  under24h: NonnegativeSafeIntegerSchema,
  from24To48h: NonnegativeSafeIntegerSchema,
  over48h: NonnegativeSafeIntegerSchema,
});
export type DashboardAgeBuckets = z.infer<typeof DashboardAgeBucketsSchema>;

export function dashboardAgeBucketTotal(buckets: DashboardAgeBuckets): number {
  return buckets.under24h + buckets.from24To48h + buckets.over48h;
}

export function dashboardAgeBucketForHours(
  ageHours: number,
): keyof DashboardAgeBuckets {
  if (ageHours < 24) return "under24h";
  if (ageHours < 48) return "from24To48h";
  return "over48h";
}

export const DashboardOverviewSchema = z
  .strictObject({
    range: DashboardRangeSchema,
    timezone: z.literal("Asia/Dhaka"),
    from: z.iso.date(),
    through: z.iso.date(),
    summary: z.strictObject({
      pathaoCollectedBdt: NonnegativeSafeDecimalSchema,
      staffOrders: NonnegativeSafeIntegerSchema,
      ordersPlaced: NonnegativeSafeIntegerSchema,
      cancelledOrders: NonnegativeSafeIntegerSchema,
      orderValueBdt: SafeAmountSchema,
      codReconciledBdt: SafeAmountSchema,
      advanceReceivedBdt: SafeAmountSchema,
      refundedBdt: NonnegativeSafeIntegerSchema,
      reconciliationChanges: NonnegativeSafeIntegerSchema,
    }),
    operations: z.strictObject({
      delivered: NonnegativeSafeIntegerSchema,
      returned: NonnegativeSafeIntegerSchema,
      heldAfterOutcome: NonnegativeSafeIntegerSchema,
      awaitingStaffAction: NonnegativeSafeIntegerSchema,
      awaitingDispatch: NonnegativeSafeIntegerSchema,
      inDelivery: NonnegativeSafeIntegerSchema,
      deliveryOutcomeOrders: NonnegativeSafeIntegerSchema,
      collectionDiscrepancies: NonnegativeSafeIntegerSchema,
      /** Held stock reservations by age since the reservation was created. */
      heldStockAge: DashboardAgeBucketsSchema,
      /**
       * Read-only COD collection ageing from existing records. This is not a
       * settlement ledger: remitted and bank-received money is not modelled.
       */
      collectionAgeing: z.strictObject({
        /** Age since the latest staff COD reconciliation, else last update. */
        discrepancy: DashboardAgeBucketsSchema,
        /** Delivered/partial orders still uncollected, aged from delivery. */
        uncollectedDelivered: DashboardAgeBucketsSchema,
      }),
    }),
    daily: z
      .array(
        z.strictObject({
          date: z.iso.date(),
          ordersPlaced: NonnegativeSafeIntegerSchema,
          orderValueBdt: SafeAmountSchema,
          codReconciledBdt: SafeAmountSchema,
        }),
      )
      .min(7)
      .max(90),
    topProducts: z
      .array(
        z.strictObject({
          productName: z.string().min(1).max(160),
          color: z.string().max(80).nullable(),
          sizeLabel: z.string().max(40).nullable(),
          orderedUnits: NonnegativeSafeIntegerSchema,
        }),
      )
      .max(5),
  })
  .superRefine((overview, context) => {
    if (dashboardNetRecordedPaymentsBdt(overview.summary) === null) {
      context.addIssue({
        code: "custom",
        path: ["summary"],
        message: "Net recorded payments cannot be represented safely.",
      });
    }
  });
export type DashboardOverview = z.infer<typeof DashboardOverviewSchema>;

/**
 * Unified read-only exception / NDR queue. Every row is derived from an
 * existing record (Pathao webhook inbox, order, booking, reservation or COD
 * collection state); resolving a row happens on the linked order or in the
 * existing delivery-issues review, never by editing this queue.
 */
export const DashboardExceptionKindSchema = z.enum([
  "pathao_issue",
  "order_hold",
  "courier_hold",
  "returning",
  "stuck_dispatch",
  "held_after_outcome",
  "collection_discrepancy",
  "uncollected_delivered",
]);
export type DashboardExceptionKind = z.infer<
  typeof DashboardExceptionKindSchema
>;

export const DashboardExceptionSchema = z.strictObject({
  /** Stable within a response: `<kind>:<source record id>`. */
  id: z.string().min(1).max(120),
  kind: DashboardExceptionKindSchema,
  orderId: z.uuid().nullable(),
  orderReference: OrderReferenceSchema.nullable(),
  consignmentId: z.string().min(1).max(120).nullable(),
  /** Short operator-facing reason from the source record; never customer PII. */
  detail: z.string().min(1).max(160),
  /** When the exception state began, per the documented age basis. */
  sinceAt: z.iso.datetime(),
  ageHours: NonnegativeSafeIntegerSchema,
  codAmountDueBdt: NonnegativeSafeIntegerSchema.nullable(),
  collectedAmountBdt: NonnegativeSafeIntegerSchema.nullable(),
});
export type DashboardException = z.infer<typeof DashboardExceptionSchema>;

export const DashboardExceptionsQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(MAX_LIST_PAGE_SIZE).default(50),
});
export type DashboardExceptionsQuery = z.infer<
  typeof DashboardExceptionsQuerySchema
>;

export const DashboardExceptionsSchema = z.strictObject({
  generatedAt: z.iso.datetime(),
  /** Full live counts per kind, even when `items` is truncated. */
  counts: z.strictObject({
    pathao_issue: NonnegativeSafeIntegerSchema,
    order_hold: NonnegativeSafeIntegerSchema,
    courier_hold: NonnegativeSafeIntegerSchema,
    returning: NonnegativeSafeIntegerSchema,
    stuck_dispatch: NonnegativeSafeIntegerSchema,
    held_after_outcome: NonnegativeSafeIntegerSchema,
    collection_discrepancy: NonnegativeSafeIntegerSchema,
    uncollected_delivered: NonnegativeSafeIntegerSchema,
  }),
  /** Oldest first. */
  items: z.array(DashboardExceptionSchema).max(MAX_LIST_PAGE_SIZE),
  truncated: z.boolean(),
});
export type DashboardExceptions = z.infer<typeof DashboardExceptionsSchema>;
