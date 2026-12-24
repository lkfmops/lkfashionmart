import {
  boolean,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const whatsappSchema = pgSchema("whatsapp");

export const whatsappAccount = whatsappSchema.table(
  "account",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    wabaId: text("waba_id").notNull(),
    phoneNumberId: text("phone_number_id").notNull(),
    displayPhoneNumber: text("display_phone_number"),
    isCoexistence: boolean("is_coexistence").notNull().default(true),
    status: text("status").notNull().default("connected"),
    // AES-256-GCM ciphertext (iv.tag.data, base64url); never plaintext.
    accessTokenEncrypted: text("access_token_encrypted"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("whatsapp_account_waba_uidx").on(table.wabaId),
    uniqueIndex("whatsapp_account_phone_uidx").on(table.phoneNumberId),
  ],
);

export const whatsappConversation = whatsappSchema.table(
  "conversation",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: uuid("account_id").references(() => whatsappAccount.id, {
      onDelete: "set null",
    }),
    customerWaId: text("customer_wa_id").notNull(),
    customerBsuid: text("customer_bsuid"),
    profileName: text("profile_name"),
    status: text("status").$type<"open" | "closed">().notNull().default("open"),
    aiPausedUntil: timestamp("ai_paused_until", { withTimezone: true }),
    windowExpiresAt: timestamp("window_expires_at", { withTimezone: true }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }),
    unreadCount: integer("unread_count").notNull().default(0),
    optInStatus: text("opt_in_status")
      .$type<"unknown" | "opted_in" | "opted_out">()
      .notNull()
      .default("unknown"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("whatsapp_conversation_customer_uidx").on(table.customerWaId),
    index("whatsapp_conversation_last_message_idx").on(table.lastMessageAt),
  ],
);

export const whatsappMessage = whatsappSchema.table(
  "message",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => whatsappConversation.id, { onDelete: "cascade" }),
    wamid: text("wamid"),
    direction: text("direction").$type<"inbound" | "outbound">().notNull(),
    source: text("source")
      .$type<"customer" | "staff_app" | "staff_admin" | "ai" | "system">()
      .notNull(),
    type: text("type").notNull().default("text"),
    body: text("body"),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    status: text("status"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("whatsapp_message_wamid_uidx").on(table.wamid),
    index("whatsapp_message_conversation_sent_idx").on(
      table.conversationId,
      table.sentAt,
    ),
  ],
);

export const whatsappWebhookEvent = whatsappSchema.table(
  "webhook_event",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    field: text("field").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    error: text("error"),
  },
  (table) => [
    index("whatsapp_webhook_event_received_idx").on(table.receivedAt),
  ],
);

export const whatsappTemplate = whatsappSchema.table(
  "template",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    language: text("language").notNull(),
    category: text("category"),
    status: text("status").notNull().default("unknown"),
    components: jsonb("components").$type<unknown>(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("whatsapp_template_name_language_uidx").on(
      table.name,
      table.language,
    ),
  ],
);
