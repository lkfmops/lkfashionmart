import { z } from "zod";

/**
 * Returns entity + inspection gate (audit 2027-01-02 P2-9).
 *
 * A return is recorded when goods physically come back, then inspected.
 * Restock is capped at inspected-restockable quantities and a return
 * refund/exchange requires an inspected return whose outcome allows
 * money back — no more restocking or refunding on assumption.
 */
export const OrderReturnStatusSchema = z.enum([
  "received",
  "inspected",
  "closed",
]);
export type OrderReturnStatus = z.infer<typeof OrderReturnStatusSchema>;

export const OrderReturnOutcomeSchema = z.enum([
  "restockable",
  "refund_only",
  "exchange",
  "rejected",
]);
export type OrderReturnOutcome = z.infer<typeof OrderReturnOutcomeSchema>;

export const OrderReturnItemSchema = z.strictObject({
  variantId: z.uuid(),
  quantity: z.number().int().positive().max(100000),
});
export type OrderReturnItem = z.infer<typeof OrderReturnItemSchema>;

export const OrderReturnInputSchema = z.strictObject({
  items: z.array(OrderReturnItemSchema).min(1).max(100),
  /** Courier consignment reference for the return parcel, if any. */
  consignmentRef: z.string().trim().min(1).max(160).nullable().default(null),
  reason: z.string().trim().min(3).max(500),
});
export type OrderReturnInput = z.infer<typeof OrderReturnInputSchema>;

export const OrderReturnInspectionInputSchema = z.strictObject({
  outcome: OrderReturnOutcomeSchema,
  /** Condition found at inspection, e.g. unused with tags / worn / damaged. */
  conditionNote: z.string().trim().min(3).max(500),
});
export type OrderReturnInspectionInput = z.infer<
  typeof OrderReturnInspectionInputSchema
>;

export const OrderReturnSchema = z.strictObject({
  id: z.uuid(),
  orderId: z.uuid(),
  status: OrderReturnStatusSchema,
  outcome: OrderReturnOutcomeSchema.nullable(),
  items: z.array(OrderReturnItemSchema),
  consignmentRef: z.string().nullable(),
  reason: z.string(),
  conditionNote: z.string().nullable(),
  receivedBy: z.string(),
  inspectedBy: z.string().nullable(),
  receivedAt: z.iso.datetime(),
  inspectedAt: z.iso.datetime().nullable(),
});
export type OrderReturn = z.infer<typeof OrderReturnSchema>;

export const OrderReturnListSchema = z.strictObject({
  returns: z.array(OrderReturnSchema),
});
export type OrderReturnList = z.infer<typeof OrderReturnListSchema>;
