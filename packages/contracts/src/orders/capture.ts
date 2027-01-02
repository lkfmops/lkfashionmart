import { z } from "zod";

export const OrderChannelSchema = z.enum([
  "website",
  "whatsapp",
  "messenger",
  "phone",
  "other",
]);
export type OrderChannel = z.infer<typeof OrderChannelSchema>;

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  website: "Website",
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  phone: "Phone",
  other: "Other",
};

export const CancelReasonCodeSchema = z.enum([
  "C1",
  "C2",
  "C3",
  "C4",
  "C5",
  "C6",
]);
export type CancelReasonCode = z.infer<typeof CancelReasonCodeSchema>;

export const HoldReasonCodeSchema = z.enum(["H1", "H2", "H3", "H4"]);
export type HoldReasonCode = z.infer<typeof HoldReasonCodeSchema>;

export const CANCEL_REASON_LABELS: Record<CancelReasonCode, string> = {
  C1: "Price / delivery charge issue",
  C2: "Changed mind / mistake / duplicate",
  C3: "Size / color issue",
  C4: "Delivery time too long",
  C5: "Fake / test order",
  C6: "Reservation expired — never confirmed",
};

export const HOLD_REASON_LABELS: Record<HoldReasonCode, string> = {
  H1: "Customer asked to hold",
  H2: "Unreachable, retry tomorrow",
  H3: "Address / phone incomplete",
  H4: "Stock check pending",
};

const UtmValueSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^\P{Cc}+$/u)
  .nullable()
  .default(null);

export const OrderUtmSchema = z.strictObject({
  utmSource: UtmValueSchema,
  utmMedium: UtmValueSchema,
  utmCampaign: UtmValueSchema,
});
export type OrderUtm = z.infer<typeof OrderUtmSchema>;
