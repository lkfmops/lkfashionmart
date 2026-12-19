import { z } from "zod";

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
