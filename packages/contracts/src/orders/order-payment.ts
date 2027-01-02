import { z } from "zod";

const PaymentAmountSchema = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);

export const OrderPaymentKindSchema = z.enum(["advance", "refund"]);
export type OrderPaymentKind = z.infer<typeof OrderPaymentKindSchema>;

export const OrderPaymentMethodSchema = z.enum([
  "bkash",
  "nagad",
  "rocket",
  "bank",
  "cash",
  "other",
]);
export type OrderPaymentMethod = z.infer<typeof OrderPaymentMethodSchema>;

export const OrderAdvanceInputSchema = z.strictObject({
  amountBdt: PaymentAmountSchema,
  method: OrderPaymentMethodSchema,
  reference: z.string().trim().min(1).max(64).nullable().default(null),
});
export type OrderAdvanceInput = z.infer<typeof OrderAdvanceInputSchema>;

/**
 * Why money goes back (P2-9): `returned_goods` refunds require an
 * inspected return; `money_correction` is for non-return money fixes
 * (over-collection, prepaid balance, COD recorded after refund) and
 * requires an explicit reason, stored and audited.
 */
export const OrderRefundKindSchema = z.enum([
  "returned_goods",
  "money_correction",
]);
export type OrderRefundKind = z.infer<typeof OrderRefundKindSchema>;

export const OrderPaymentInputSchema = OrderAdvanceInputSchema.extend({
  kind: OrderPaymentKindSchema,
  refundKind: OrderRefundKindSchema.default("returned_goods"),
  correctionReason: z.string().trim().min(3).max(500).nullable().default(null),
  expectedPaymentCount: z.number().int().nonnegative(),
}).superRefine((input, context) => {
  if (
    input.kind === "refund" &&
    input.refundKind === "money_correction" &&
    input.correctionReason === null
  ) {
    context.addIssue({
      code: "custom",
      path: ["correctionReason"],
      message: "A money-correction refund needs a reason.",
    });
  }
  if (
    input.correctionReason !== null &&
    !(input.kind === "refund" && input.refundKind === "money_correction")
  ) {
    context.addIssue({
      code: "custom",
      path: ["correctionReason"],
      message: "A correction reason only applies to money-correction refunds.",
    });
  }
});
export type OrderPaymentInput = z.infer<typeof OrderPaymentInputSchema>;

export const OrderPaymentRemoveInputSchema = z.strictObject({
  reason: z.string().trim().min(3).max(500),
});
export type OrderPaymentRemoveInput = z.infer<
  typeof OrderPaymentRemoveInputSchema
>;

export const OrderPaymentSchema = z.strictObject({
  id: z.uuid(),
  kind: z.enum([...OrderPaymentKindSchema.options, "return_refund"]),
  amountBdt: PaymentAmountSchema,
  method: z.enum([...OrderPaymentMethodSchema.options, "exchange"]),
  reference: z.string().nullable(),
  refundKind: OrderRefundKindSchema.nullable().default(null),
  correctionReason: z.string().nullable().default(null),
  canRemove: z.boolean().default(false),
  createdAt: z.iso.datetime(),
});
export type OrderPayment = z.infer<typeof OrderPaymentSchema>;

export const OrderExchangeInputSchema = z.strictObject({
  orderId: z.uuid(),
  creditBdt: PaymentAmountSchema,
});
export type OrderExchangeInput = z.infer<typeof OrderExchangeInputSchema>;
