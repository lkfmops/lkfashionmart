import { z } from "zod";
import { CURRENCY } from "../platform/system-config.js";

/**
 * Privacy-gated refund signal (audit 2027-01-02 P1-5).
 *
 * A refund happens in admin after delivery, never in the customer's
 * browser, so GA4/Meta can only learn about it from a server-side signal
 * keyed by the original transaction_id. This payload is that signal's
 * source of truth: order reference, refunded value and item SKUs only —
 * never name, phone, email or address. It is served to staff only, and
 * only when ANALYTICS_REFUND_SIGNAL_ENABLED=true on the API; the GTM
 * server container / Measurement Protocol import that consumes it must
 * apply the same consent gate as every other server event. Test orders
 * never produce a signal.
 */
export const OrderRefundSignalSchema = z.strictObject({
  event: z.literal("refund"),
  transactionId: z.string().min(1).max(80),
  currency: z.literal(CURRENCY),
  /** Total recorded refund + return_refund payments, BDT. */
  valueBdt: z.number().int().nonnegative(),
  items: z.array(
    z.strictObject({
      itemId: z.string().min(1).max(160),
      quantity: z.number().int().positive(),
    }),
  ),
  /** Why no signal may be sent; null when the signal is sendable. */
  suppressedReason: z.enum(["test_order", "no_refund_recorded"]).nullable(),
});
export type OrderRefundSignal = z.infer<typeof OrderRefundSignalSchema>;

export const OrderTestFlagInputSchema = z.strictObject({
  isTest: z.boolean(),
});
export type OrderTestFlagInput = z.infer<typeof OrderTestFlagInputSchema>;
