import { z } from "zod";

export const WhatsAppConversationSchema = z.strictObject({
  id: z.uuid(),
  customerWaId: z.string(),
  profileName: z.string().nullable(),
  status: z.enum(["open", "closed"]),
  aiPausedUntil: z.iso.datetime().nullable(),
  windowExpiresAt: z.iso.datetime().nullable(),
  lastMessageAt: z.iso.datetime().nullable(),
  unreadCount: z.number().int().nonnegative(),
  optInStatus: z.enum(["unknown", "opted_in", "opted_out"]),
});
export type WhatsAppConversation = z.infer<typeof WhatsAppConversationSchema>;

export const WhatsAppMessageSchema = z.strictObject({
  id: z.uuid(),
  conversationId: z.uuid(),
  wamid: z.string().nullable(),
  direction: z.enum(["inbound", "outbound"]),
  source: z.enum(["customer", "staff_app", "staff_admin", "ai", "system"]),
  type: z.string(),
  body: z.string().nullable(),
  status: z.string().nullable(),
  sentAt: z.iso.datetime(),
});
export type WhatsAppMessage = z.infer<typeof WhatsAppMessageSchema>;

export const WhatsAppSendTextInputSchema = z.strictObject({
  body: z.string().trim().min(1).max(4096),
});
export type WhatsAppSendTextInput = z.infer<typeof WhatsAppSendTextInputSchema>;

export const WhatsAppSendTemplateInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(512),
  language: z.string().trim().min(2).max(35).default("bn"),
  parameters: z.array(z.string().max(1024)).max(20).default([]),
});
export type WhatsAppSendTemplateInput = z.infer<
  typeof WhatsAppSendTemplateInputSchema
>;

export const WhatsAppAiPauseInputSchema = z.strictObject({
  paused: z.boolean(),
  hours: z.number().int().min(1).max(720).default(24),
});
export type WhatsAppAiPauseInput = z.infer<typeof WhatsAppAiPauseInputSchema>;

export const WhatsAppEmbeddedSignupInputSchema = z.strictObject({
  code: z.string().trim().min(1).max(4096),
  wabaId: z.string().trim().min(1).max(64),
  phoneNumberId: z.string().trim().min(1).max(64),
  displayPhoneNumber: z.string().trim().max(32).optional(),
  isCoexistence: z.boolean().default(true),
});
export type WhatsAppEmbeddedSignupInput = z.infer<
  typeof WhatsAppEmbeddedSignupInputSchema
>;

export const WhatsAppStatusSchema = z.strictObject({
  configured: z.boolean(),
  appIdConfigured: z.boolean(),
  webhookConfigured: z.boolean(),
  account: z
    .strictObject({
      wabaId: z.string(),
      phoneNumberId: z.string(),
      displayPhoneNumber: z.string().nullable(),
      isCoexistence: z.boolean(),
      status: z.string(),
    })
    .nullable(),
  conversationCount: z.number().int().nonnegative(),
  unreadCount: z.number().int().nonnegative(),
});
export type WhatsAppStatus = z.infer<typeof WhatsAppStatusSchema>;
