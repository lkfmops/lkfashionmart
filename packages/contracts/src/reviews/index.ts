import { z } from "zod";
import {
  OffsetPaginationMetadataSchema,
  OffsetPaginationQuerySchema,
} from "../common/pagination.js";

export const ReviewRatingSchema = z.number().int().min(1).max(5);
export const ReviewStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "spam",
]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;
export const ReviewFitSchema = z.enum(["small", "true_to_size", "large"]);
export type ReviewFit = z.infer<typeof ReviewFitSchema>;

export const ProductReviewSchema = z.strictObject({
  id: z.uuid(),
  rating: ReviewRatingSchema,
  comment: z.string().min(1).max(2000),
  authorName: z.string().min(1).max(80),
  color: z.string().min(1).max(80),
  sizeLabel: z.string().min(1).max(80),
  verifiedPurchase: z.literal(true),
  fit: ReviewFitSchema.nullable(),
  childAgeYears: z.number().int().min(0).max(17).nullable(),
  merchantReply: z.string().min(1).max(2000).nullable(),
  publishedAt: z.iso.datetime(),
});
export type ProductReview = z.infer<typeof ProductReviewSchema>;

export const ProductReviewSummarySchema = z.strictObject({
  averageRating: z.number().min(0).max(5),
  reviewCount: z.number().int().min(0),
  distribution: z.strictObject({
    "1": z.number().int().min(0),
    "2": z.number().int().min(0),
    "3": z.number().int().min(0),
    "4": z.number().int().min(0),
    "5": z.number().int().min(0),
  }),
  fitSummary: z
    .strictObject({
      small: z.number().int().min(0),
      trueToSize: z.number().int().min(0),
      large: z.number().int().min(0),
      total: z.number().int().min(0),
    })
    .nullable(),
});
export type ProductReviewSummary = z.infer<typeof ProductReviewSummarySchema>;

export const ProductReviewsSchema = z.strictObject({
  summary: ProductReviewSummarySchema,
  reviews: z.array(ProductReviewSchema).max(50),
});
export type ProductReviews = z.infer<typeof ProductReviewsSchema>;

export const ReviewSubmitInputSchema = z.strictObject({
  rating: ReviewRatingSchema,
  comment: z.string().trim().min(3).max(2000),
  authorName: z.string().trim().min(1).max(80),
  fit: ReviewFitSchema.nullable().optional(),
  childAgeYears: z.number().int().min(0).max(17).nullable().optional(),
});
export type ReviewSubmitInput = z.infer<typeof ReviewSubmitInputSchema>;

export const ReviewTokenContextSchema = z.strictObject({
  state: z.enum(["valid", "already_reviewed"]),
  productName: z.string().min(1).max(255),
  productSlug: z.string().min(1).max(255),
  color: z.string().min(1).max(80),
  sizeLabel: z.string().min(1).max(80),
  audience: z.enum(["men", "women", "unisex", "kids"]).nullable(),
});
export type ReviewTokenContext = z.infer<typeof ReviewTokenContextSchema>;

export const ReviewSubmitResultSchema = z.strictObject({
  status: z.literal("pending"),
});
export type ReviewSubmitResult = z.infer<typeof ReviewSubmitResultSchema>;

export const ManagedReviewListQuerySchema = OffsetPaginationQuerySchema.extend({
  status: ReviewStatusSchema.default("pending"),
  rating: ReviewRatingSchema.optional(),
  productId: z.uuid().optional(),
});
export type ManagedReviewListQuery = z.infer<
  typeof ManagedReviewListQuerySchema
>;

export const ManagedReviewSchema = z.strictObject({
  id: z.uuid(),
  productId: z.uuid(),
  productName: z.string().min(1).max(255),
  productSlug: z.string().min(1).max(255),
  orderId: z.uuid(),
  orderReference: z.string().min(1).max(64),
  rating: ReviewRatingSchema,
  comment: z.string().min(1).max(2000),
  authorName: z.string().min(1).max(80),
  color: z.string().min(1).max(80),
  sizeLabel: z.string().min(1).max(80),
  status: ReviewStatusSchema,
  fit: ReviewFitSchema.nullable(),
  childAgeYears: z.number().int().min(0).max(17).nullable(),
  moderationReason: z.string().min(1).max(500).nullable(),
  merchantReply: z.string().min(1).max(2000).nullable(),
  submittedAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
});
export type ManagedReview = z.infer<typeof ManagedReviewSchema>;

export const ManagedReviewPageSchema = z.strictObject({
  reviews: z.array(ManagedReviewSchema),
  total: z.number().int().min(0),
  pendingCount: z.number().int().min(0),
  ...OffsetPaginationMetadataSchema.shape,
});
export type ManagedReviewPage = z.infer<typeof ManagedReviewPageSchema>;

export const ReviewModerationInputSchema = z
  .strictObject({
    status: z.enum(["approved", "rejected", "spam"]),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .refine((input) => input.status === "approved" || Boolean(input.reason), {
    message: "A reason is required when rejecting a review.",
    path: ["reason"],
  });
export type ReviewModerationInput = z.infer<typeof ReviewModerationInputSchema>;

export const ReviewReplyInputSchema = z.strictObject({
  reply: z.string().trim().min(1).max(2000),
});
export type ReviewReplyInput = z.infer<typeof ReviewReplyInputSchema>;

export const ReviewLinkSchema = z.strictObject({
  orderLineId: z.uuid(),
  comboGroupId: z.uuid().nullable(),
  productName: z.string().min(1).max(255),
  color: z.string().min(1).max(80),
  sizeLabel: z.string().min(1).max(80),
  alreadyReviewed: z.boolean(),
  path: z.string().min(1).max(512),
});
export type ReviewLink = z.infer<typeof ReviewLinkSchema>;

export const ReviewLinksSchema = z.strictObject({
  orderId: z.uuid(),
  orderReference: z.string().min(1).max(64),
  links: z.array(ReviewLinkSchema),
});
export type ReviewLinks = z.infer<typeof ReviewLinksSchema>;

export const ReviewOrderSubjectSchema = z.strictObject({
  orderLineId: z.uuid(),
  comboGroupId: z.uuid().nullable(),
  productName: z.string().min(1).max(255),
  productSlug: z.string().min(1).max(255),
  color: z.string().min(1).max(80),
  sizeLabel: z.string().min(1).max(80),
  audience: z.enum(["men", "women", "unisex", "kids"]).nullable(),
  alreadyReviewed: z.boolean(),
});
export type ReviewOrderSubject = z.infer<typeof ReviewOrderSubjectSchema>;

export const ReviewOrderContextSchema = z.strictObject({
  orderReference: z.string().min(1).max(64),
  subjects: z.array(ReviewOrderSubjectSchema),
});
export type ReviewOrderContext = z.infer<typeof ReviewOrderContextSchema>;

export const ReviewOrderSubmitInputSchema = ReviewSubmitInputSchema.extend({
  orderLineId: z.uuid(),
});
export type ReviewOrderSubmitInput = z.infer<
  typeof ReviewOrderSubmitInputSchema
>;

export const ReviewRequestStateSchema = z.enum([
  "due",
  "reminder_due",
  "sent",
  "completed",
  "suppressed",
]);
export type ReviewRequestState = z.infer<typeof ReviewRequestStateSchema>;

export const ReviewRequestQueueQuerySchema = z.strictObject({
  state: ReviewRequestStateSchema.default("due"),
});
export type ReviewRequestQueueQuery = z.infer<
  typeof ReviewRequestQueueQuerySchema
>;

export const ReviewRequestItemSchema = z.strictObject({
  orderId: z.uuid(),
  orderReference: z.string().min(1).max(64),
  customerName: z.string().min(1).max(120),
  maskedPhone: z.string().min(1).max(32),
  whatsappUrl: z.string().url().nullable(),
  reviewPath: z.string().min(1).max(512),
  state: ReviewRequestStateSchema,
  dueAt: z.iso.datetime(),
  firstSentAt: z.iso.datetime().nullable(),
  reminderSentAt: z.iso.datetime().nullable(),
  subjectCount: z.number().int().min(0),
  reviewedCount: z.number().int().min(0),
});
export type ReviewRequestItem = z.infer<typeof ReviewRequestItemSchema>;

export const ReviewRequestQueueSchema = z.strictObject({
  items: z.array(ReviewRequestItemSchema),
  counts: z.strictObject({
    due: z.number().int().min(0),
    reminder_due: z.number().int().min(0),
    sent: z.number().int().min(0),
    completed: z.number().int().min(0),
    suppressed: z.number().int().min(0),
  }),
});
export type ReviewRequestQueue = z.infer<typeof ReviewRequestQueueSchema>;

export const ReviewRequestMarkSentInputSchema = z.strictObject({
  channel: z
    .enum(["whatsapp", "messenger", "sms", "other"])
    .default("whatsapp"),
});
export type ReviewRequestMarkSentInput = z.infer<
  typeof ReviewRequestMarkSentInputSchema
>;

export const ReviewSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  dueDays: z.number().int().min(0).max(30),
  reminderDays: z.number().int().min(1).max(30),
  version: z.number().int().min(1),
});
export type ReviewSettings = z.infer<typeof ReviewSettingsSchema>;

export const ReviewSettingsInputSchema = z.strictObject({
  enabled: z.boolean(),
  dueDays: z.number().int().min(0).max(30),
  reminderDays: z.number().int().min(1).max(30),
  expectedVersion: z.number().int().min(1),
});
export type ReviewSettingsInput = z.infer<typeof ReviewSettingsInputSchema>;

export const ReviewTrackingLookupInputSchema = z.strictObject({
  reference: z.string().trim().min(3).max(64),
  phone: z.string().trim().min(6).max(32),
});
export type ReviewTrackingLookupInput = z.infer<
  typeof ReviewTrackingLookupInputSchema
>;

export const ReviewTrackingLookupSchema = z.strictObject({
  reviewPath: z.string().min(1).max(512).nullable(),
});
export type ReviewTrackingLookup = z.infer<typeof ReviewTrackingLookupSchema>;
