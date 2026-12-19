import { z } from "zod";
import {
  CancelReasonCodeSchema,
  HoldReasonCodeSchema,
  OrderChannelSchema,
} from "../orders/capture.js";
import {
  OffsetPaginationMetadataSchema,
  OffsetPaginationQuerySchema,
} from "../common/pagination.js";

const Nonnegative = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const SafeAmount = z
  .number()
  .int()
  .min(-Number.MAX_SAFE_INTEGER)
  .max(Number.MAX_SAFE_INTEGER);

const DateRangeShape = {
  from: z.iso.date(),
  to: z.iso.date(),
};

function checkRange(
  value: { from: string; to: string },
  ctx: z.RefinementCtx,
): void {
  const from = Date.parse(`${value.from}T00:00:00Z`);
  const to = Date.parse(`${value.to}T00:00:00Z`);
  if (to < from) {
    ctx.addIssue({
      code: "custom",
      path: ["to"],
      message: "The end date must not precede the start date.",
    });
  }
  if ((to - from) / 86_400_000 > 365) {
    ctx.addIssue({
      code: "custom",
      path: ["to"],
      message: "The reporting range must not exceed 366 days.",
    });
  }
}

export const ReportingDailySummaryQuerySchema = z
  .strictObject({ ...DateRangeShape })
  .superRefine(checkRange);
export type ReportingDailySummaryQuery = z.infer<
  typeof ReportingDailySummaryQuerySchema
>;

export const ReportingDailySummarySchema = z.strictObject({
  timezone: z.literal("Asia/Dhaka"),
  from: z.iso.date(),
  to: z.iso.date(),
  days: z.array(
    z.strictObject({
      date: z.iso.date(),
      totalOrders: Nonnegative,
      byStatus: z.strictObject({
        pending: Nonnegative,
        noAnswer: Nonnegative,
        confirmed: Nonnegative,
        onHold: Nonnegative,
        cancelled: Nonnegative,
      }),
      byChannel: z.strictObject({
        website: Nonnegative,
        whatsapp: Nonnegative,
        messenger: Nonnegative,
        phone: Nonnegative,
        other: Nonnegative,
      }),
      dispatched: Nonnegative,
      delivered: Nonnegative,
      returned: Nonnegative,
      grossValueBdt: SafeAmount,
      confirmedValueBdt: SafeAmount,
      deliveredValueBdt: SafeAmount,
      cancelledValueBdt: SafeAmount,
      deliveryChargeTotalBdt: Nonnegative,
      discountTotalBdt: Nonnegative,
      averageOrderValueBdt: z.number().nonnegative().nullable(),
      confirmationRate: z.number().min(0).max(1).nullable(),
    }),
  ),
});
export type ReportingDailySummary = z.infer<
  typeof ReportingDailySummarySchema
>;

export const ReportingOrdersQuerySchema = OffsetPaginationQuerySchema.extend({
  ...DateRangeShape,
  status: z
    .enum(["pending", "no_answer", "confirmed", "on_hold", "cancelled"])
    .optional(),
  channel: OrderChannelSchema.optional(),
}).superRefine(checkRange);
export type ReportingOrdersQuery = z.infer<typeof ReportingOrdersQuerySchema>;

export const ReportingOrderSchema = z.strictObject({
  reference: z.string().min(1).max(64),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  confirmedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  status: z.enum(["pending", "no_answer", "confirmed", "on_hold", "cancelled"]),
  fulfillmentStatus: z.enum([
    "not_started",
    "awaiting_dispatch",
    "dispatched",
    "partially_delivered",
    "delivered",
    "delivery_failed",
    "returning",
    "returned",
    "cancelled",
  ]),
  collectionStatus: z.enum(["uncollected", "collected", "discrepancy"]),
  channel: OrderChannelSchema,
  utmSource: z.string().max(120).nullable(),
  utmMedium: z.string().max(120).nullable(),
  utmCampaign: z.string().max(120).nullable(),
  cancelReasonCode: z
    .union([CancelReasonCodeSchema, z.literal("staff_cancelled")])
    .nullable(),
  holdReasonCode: HoldReasonCodeSchema.nullable(),
  items: z.array(
    z.strictObject({
      productName: z.string().max(160),
      sku: z.string().max(120).nullable(),
      color: z.string().max(80).nullable(),
      sizeLabel: z.string().max(40).nullable(),
      quantity: Nonnegative,
      acceptedQuantity: Nonnegative.nullable(),
      unitPriceBdt: Nonnegative,
      grossAmountBdt: Nonnegative,
    }),
  ),
  merchandiseGrossBdt: Nonnegative,
  manualDiscountBdt: Nonnegative,
  deliveryAmountBdt: Nonnegative,
  totalBdt: Nonnegative,
  codAmountDueBdt: Nonnegative,
  advancePaidBdt: Nonnegative,
  paymentMethod: z.literal("cod"),
  pathaoStatus: z.string().max(64).nullable(),
  pathaoConsignmentId: z.string().max(120).nullable(),
});
export type ReportingOrder = z.infer<typeof ReportingOrderSchema>;

export const ReportingOrdersSchema = z.strictObject({
  timezone: z.literal("Asia/Dhaka"),
  rows: z.array(ReportingOrderSchema),
  ...OffsetPaginationMetadataSchema.shape,
});
export type ReportingOrders = z.infer<typeof ReportingOrdersSchema>;

export const ReportingProductsSchema = z.strictObject({
  rows: z.array(
    z.strictObject({
      productId: z.uuid(),
      productName: z.string().min(1).max(200),
      slug: z.string().min(1).max(200),
      productType: z.enum(["single", "combo"]),
      isPublished: z.boolean(),
      variantId: z.uuid(),
      sku: z.string().min(1).max(120),
      color: z.string().min(1).max(80),
      sizeLabel: z.string().min(1).max(40),
      priceBdt: Nonnegative.nullable(),
      compareAtPriceBdt: Nonnegative.nullable(),
      isActive: z.boolean(),
      quantityOnHand: Nonnegative,
      quantityReserved: Nonnegative,
      quantityAvailable: Nonnegative,
    }),
  ),
});
export type ReportingProducts = z.infer<typeof ReportingProductsSchema>;
