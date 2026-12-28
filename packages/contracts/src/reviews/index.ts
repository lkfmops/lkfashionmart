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
