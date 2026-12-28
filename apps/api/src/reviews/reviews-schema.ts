import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  catalogProduct,
  catalogProductVariant,
} from "../catalog/catalog-schema.js";
import {
  customerOrder,
  customerOrderLine,
  orderComboGroup,
} from "../orders/orders-schema.js";
import { user } from "../auth/auth-schema.js";

// Reviews live in the catalog schema: they are product data, and the
// runtime-privilege allowlist already covers this schema.
export const reviewsSchema = pgSchema("catalog");

export const productReview = reviewsSchema.table(
  "product_review",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => catalogProduct.id, { onDelete: "restrict" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => catalogProductVariant.id, { onDelete: "restrict" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    // One review per purchased order line, enforced by the unique index.
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => customerOrderLine.id, { onDelete: "restrict" }),
    comboGroupId: uuid("combo_group_id").references(() => orderComboGroup.id, {
      onDelete: "restrict",
    }),
    rating: integer("rating").notNull(),
    fit: text("fit").$type<"small" | "true_to_size" | "large">(),
    childAgeYears: integer("child_age_years"),
    moderationReason: text("moderation_reason"),
    comment: text("comment").notNull(),
    authorName: text("author_name").notNull(),
    status: text("status")
      .$type<"pending" | "approved" | "rejected" | "spam">()
      .notNull()
      .default("pending"),
    merchantReply: text("merchant_reply"),
    merchantRepliedAt: timestamp("merchant_replied_at", {
      withTimezone: true,
    }),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
    moderatedBy: text("moderated_by").references(() => user.id, {
      onDelete: "restrict",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("product_review_order_line_uidx").on(table.orderLineId),
    uniqueIndex("product_review_combo_group_uidx")
      .on(table.comboGroupId)
      .where(sql`${table.comboGroupId} is not null`),
    index("product_review_product_status_idx").on(
      table.productId,
      table.status,
      table.publishedAt,
    ),
    index("product_review_status_submitted_idx").on(
      table.status,
      table.submittedAt,
    ),
    check("product_review_rating_check", sql`${table.rating} between 1 and 5`),
    check(
      "product_review_status_check",
      sql`${table.status} in ('pending', 'approved', 'rejected', 'spam')`,
    ),
    check(
      "product_review_comment_check",
      sql`${table.comment} = btrim(${table.comment}) and length(${table.comment}) between 3 and 2000`,
    ),
    check(
      "product_review_author_check",
      sql`${table.authorName} = btrim(${table.authorName}) and length(${table.authorName}) between 1 and 80`,
    ),
    check(
      "product_review_reply_check",
      sql`(${table.merchantReply} is null and ${table.merchantRepliedAt} is null) or (${table.merchantReply} is not null and ${table.merchantReply} = btrim(${table.merchantReply}) and length(${table.merchantReply}) between 1 and 2000 and ${table.merchantRepliedAt} is not null)`,
    ),
    check(
      "product_review_fit_check",
      sql`${table.fit} is null or ${table.fit} in ('small', 'true_to_size', 'large')`,
    ),
    check(
      "product_review_child_age_check",
      sql`${table.childAgeYears} is null or ${table.childAgeYears} between 0 and 17`,
    ),
    check(
      "product_review_moderation_reason_check",
      sql`${table.moderationReason} is null or (${table.moderationReason} = btrim(${table.moderationReason}) and length(${table.moderationReason}) between 3 and 500)`,
    ),
    check(
      "product_review_published_check",
      sql`(${table.status} = 'approved' and ${table.publishedAt} is not null) or (${table.status} <> 'approved' and ${table.publishedAt} is null)`,
    ),
  ],
);

export const reviewRequest = reviewsSchema.table(
  "review_request",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => customerOrder.id, { onDelete: "restrict" }),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    firstSentAt: timestamp("first_sent_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    channel: text("channel").$type<
      "whatsapp" | "messenger" | "sms" | "other"
    >(),
    sentBy: text("sent_by").references(() => user.id, {
      onDelete: "restrict",
    }),
    optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("review_request_order_uidx").on(table.orderId),
    index("review_request_due_idx").on(table.dueAt),
    check(
      "review_request_channel_check",
      sql`${table.channel} is null or ${table.channel} in ('whatsapp', 'messenger', 'sms', 'other')`,
    ),
    check(
      "review_request_reminder_check",
      sql`${table.reminderSentAt} is null or ${table.firstSentAt} is not null`,
    ),
  ],
);

export const reviewSetting = reviewsSchema.table(
  "review_setting",
  {
    id: text("id").primaryKey(),
    enabled: integer("enabled").notNull().default(1),
    dueDays: integer("due_days").notNull().default(4),
    reminderDays: integer("reminder_days").notNull().default(7),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "restrict",
    }),
  },
  (table) => [
    check("review_setting_singleton_check", sql`${table.id} = 'default'`),
    check(
      "review_setting_values_check",
      sql`${table.enabled} in (0, 1) and ${table.dueDays} between 0 and 30 and ${table.reminderDays} between 1 and 30 and ${table.version} >= 1`,
    ),
  ],
);
