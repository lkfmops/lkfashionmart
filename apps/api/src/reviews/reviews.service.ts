import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  ManagedReviewListQuery,
  ManagedReviewPage,
  ProductReviews,
  ReviewLinks,
  ReviewModerationInput,
  ReviewReplyInput,
  ReviewSubmitInput,
  ReviewSubmitResult,
  ReviewTokenContext,
} from "@lkfashionmart/contracts";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { DatabaseService } from "../platform/database/database.service.js";
import {
  catalogProduct,
  catalogProductVariant,
} from "../catalog/catalog-schema.js";
import {
  customerOrder,
  customerOrderLine,
  orderComboGroup,
} from "../orders/orders-schema.js";
import { productReview } from "./reviews-schema.js";
import { createReviewToken, parseReviewToken } from "./review-token.js";

const PUBLIC_REVIEW_LIMIT = 10;

type EligibleLine = {
  orderLineId: string;
  orderId: string;
  productId: string;
  productName: string;
  productSlug: string;
  variantId: string;
  color: string;
  sizeLabel: string;
};

@Injectable()
export class ReviewsService {
  constructor(private readonly database: DatabaseService) {}

  async getProductReviews(slug: string): Promise<ProductReviews> {
    const db = this.database.db;
    const [product] = await db
      .select({ id: catalogProduct.id })
      .from(catalogProduct)
      .where(
        and(
          eq(catalogProduct.slug, slug),
          eq(catalogProduct.isPublished, true),
        ),
      )
      .limit(1);
    if (!product) throw new NotFoundException("Product not found.");

    const approved = and(
      eq(productReview.productId, product.id),
      eq(productReview.status, "approved"),
    );
    const [aggregate] = await db
      .select({
        reviewCount: count(),
        average: sql<string>`coalesce(avg(${productReview.rating}), 0)`,
        one: sql<number>`count(*) filter (where ${productReview.rating} = 1)`,
        two: sql<number>`count(*) filter (where ${productReview.rating} = 2)`,
        three: sql<number>`count(*) filter (where ${productReview.rating} = 3)`,
        four: sql<number>`count(*) filter (where ${productReview.rating} = 4)`,
        five: sql<number>`count(*) filter (where ${productReview.rating} = 5)`,
      })
      .from(productReview)
      .where(approved);

    const rows = await db
      .select({
        id: productReview.id,
        rating: productReview.rating,
        comment: productReview.comment,
        authorName: productReview.authorName,
        color: catalogProductVariant.color,
        sizeLabel: catalogProductVariant.sizeLabel,
        merchantReply: productReview.merchantReply,
        publishedAt: productReview.publishedAt,
      })
      .from(productReview)
      .innerJoin(
        catalogProductVariant,
        eq(catalogProductVariant.id, productReview.variantId),
      )
      .where(approved)
      .orderBy(desc(productReview.publishedAt), desc(productReview.id))
      .limit(PUBLIC_REVIEW_LIMIT);

    return {
      summary: {
        averageRating: Number(Number(aggregate?.average ?? 0).toFixed(1)),
        reviewCount: aggregate?.reviewCount ?? 0,
        distribution: {
          "1": Number(aggregate?.one ?? 0),
          "2": Number(aggregate?.two ?? 0),
          "3": Number(aggregate?.three ?? 0),
          "4": Number(aggregate?.four ?? 0),
          "5": Number(aggregate?.five ?? 0),
        },
      },
      reviews: rows.map((row) => ({
        id: row.id,
        rating: row.rating,
        comment: row.comment,
        authorName: row.authorName,
        color: row.color,
        sizeLabel: row.sizeLabel,
        verifiedPurchase: true as const,
        merchantReply: row.merchantReply,
        publishedAt: row.publishedAt!.toISOString(),
      })),
    };
  }

  async getTokenContext(token: string): Promise<ReviewTokenContext> {
    const line = await this.eligibleLine(token);
    const [existing] = await this.database.db
      .select({ id: productReview.id })
      .from(productReview)
      .where(eq(productReview.orderLineId, line.orderLineId))
      .limit(1);
    return {
      state: existing ? "already_reviewed" : "valid",
      productName: line.productName,
      productSlug: line.productSlug,
      color: line.color,
      sizeLabel: line.sizeLabel,
    };
  }

  async submitReview(
    token: string,
    input: ReviewSubmitInput,
  ): Promise<ReviewSubmitResult> {
    const line = await this.eligibleLine(token);
    try {
      await this.database.db.insert(productReview).values({
        productId: line.productId,
        variantId: line.variantId,
        orderId: line.orderId,
        orderLineId: line.orderLineId,
        rating: input.rating,
        comment: input.comment,
        authorName: input.authorName,
        status: "pending",
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("This purchase has already been reviewed.");
      }
      throw error;
    }
    return { status: "pending" };
  }

  async listManagedReviews(
    query: ManagedReviewListQuery,
  ): Promise<ManagedReviewPage> {
    const db = this.database.db;
    const where = eq(productReview.status, query.status);
    const [total] = await db
      .select({ value: count() })
      .from(productReview)
      .where(where);
    const rows = await db
      .select({
        id: productReview.id,
        productId: productReview.productId,
        productName: catalogProduct.name,
        productSlug: catalogProduct.slug,
        orderId: productReview.orderId,
        orderReference: customerOrder.reference,
        rating: productReview.rating,
        comment: productReview.comment,
        authorName: productReview.authorName,
        color: catalogProductVariant.color,
        sizeLabel: catalogProductVariant.sizeLabel,
        status: productReview.status,
        merchantReply: productReview.merchantReply,
        submittedAt: productReview.submittedAt,
        publishedAt: productReview.publishedAt,
      })
      .from(productReview)
      .innerJoin(catalogProduct, eq(catalogProduct.id, productReview.productId))
      .innerJoin(
        catalogProductVariant,
        eq(catalogProductVariant.id, productReview.variantId),
      )
      .innerJoin(customerOrder, eq(customerOrder.id, productReview.orderId))
      .where(where)
      .orderBy(asc(productReview.submittedAt), asc(productReview.id))
      .limit(query.limit + 1)
      .offset(query.offset);
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    void total;
    return {
      reviews: page.map((row) => ({
        ...row,
        submittedAt: row.submittedAt.toISOString(),
        publishedAt: row.publishedAt?.toISOString() ?? null,
      })),
      limit: query.limit,
      offset: query.offset,
      hasMore,
      nextOffset: hasMore ? query.offset + query.limit : null,
    };
  }

  async moderateReview(
    id: string,
    actorId: string,
    input: ReviewModerationInput,
  ): Promise<void> {
    const now = new Date();
    const updated = await this.database.db
      .update(productReview)
      .set({
        status: input.status,
        publishedAt: input.status === "approved" ? now : null,
        moderatedAt: now,
        moderatedBy: actorId,
        updatedAt: now,
      })
      .where(eq(productReview.id, id))
      .returning({ id: productReview.id });
    if (updated.length === 0) throw new NotFoundException("Review not found.");
  }

  async replyToReview(id: string, input: ReviewReplyInput): Promise<void> {
    const now = new Date();
    const updated = await this.database.db
      .update(productReview)
      .set({
        merchantReply: input.reply,
        merchantRepliedAt: now,
        updatedAt: now,
      })
      .where(
        and(eq(productReview.id, id), eq(productReview.status, "approved")),
      )
      .returning({ id: productReview.id });
    if (updated.length === 0) {
      throw new NotFoundException("Approved review not found.");
    }
  }

  async reviewLinksForOrder(orderId: string): Promise<ReviewLinks> {
    const lines = await this.eligibleLinesForOrder(orderId);
    if (lines.length === 0) {
      const [order] = await this.database.db
        .select({ id: customerOrder.id })
        .from(customerOrder)
        .where(eq(customerOrder.id, orderId))
        .limit(1);
      if (!order) throw new NotFoundException("Order not found.");
      return { links: [] };
    }
    const reviewed = await this.database.db
      .select({ orderLineId: productReview.orderLineId })
      .from(productReview)
      .where(
        inArray(
          productReview.orderLineId,
          lines.map((line) => line.orderLineId),
        ),
      );
    const reviewedIds = new Set(reviewed.map((row) => row.orderLineId));
    return {
      links: lines.map((line) => ({
        orderLineId: line.orderLineId,
        productName: line.productName,
        color: line.color,
        sizeLabel: line.sizeLabel,
        alreadyReviewed: reviewedIds.has(line.orderLineId),
        path: `/reviews/${createReviewToken(line.orderLineId)}`,
      })),
    };
  }

  private async eligibleLine(token: string): Promise<EligibleLine> {
    const orderLineId = parseReviewToken(token);
    if (!orderLineId) {
      throw new NotFoundException("This review link is invalid or expired.");
    }
    const [line] = await this.eligibleLines(
      eq(customerOrderLine.id, orderLineId),
    );
    if (!line) {
      throw new NotFoundException(
        "This purchase is not eligible for a review yet.",
      );
    }
    return line;
  }

  private eligibleLinesForOrder(orderId: string): Promise<EligibleLine[]> {
    return this.eligibleLines(eq(customerOrderLine.orderId, orderId));
  }

  // Verified purchase means: the order was delivered (fully or partially)
  // and this line was accepted. Combo lines review the combo product,
  // keeping the purchased variant's colour and size for display.
  private eligibleLines(
    condition: ReturnType<typeof eq>,
  ): Promise<EligibleLine[]> {
    return this.database.db
      .select({
        orderLineId: customerOrderLine.id,
        orderId: customerOrderLine.orderId,
        productId: sql<string>`coalesce(${orderComboGroup.comboProductId}, ${catalogProductVariant.productId})`,
        productName: catalogProduct.name,
        productSlug: catalogProduct.slug,
        variantId: customerOrderLine.variantId,
        color: catalogProductVariant.color,
        sizeLabel: catalogProductVariant.sizeLabel,
      })
      .from(customerOrderLine)
      .innerJoin(customerOrder, eq(customerOrder.id, customerOrderLine.orderId))
      .innerJoin(
        catalogProductVariant,
        eq(catalogProductVariant.id, customerOrderLine.variantId),
      )
      .leftJoin(
        orderComboGroup,
        eq(orderComboGroup.id, customerOrderLine.comboGroupId),
      )
      .innerJoin(
        catalogProduct,
        eq(
          catalogProduct.id,
          sql`coalesce(${orderComboGroup.comboProductId}, ${catalogProductVariant.productId})`,
        ),
      )
      .where(
        and(
          condition,
          inArray(customerOrder.fulfillmentStatus, [
            "delivered",
            "partially_delivered",
          ]),
          sql`(${customerOrderLine.acceptedQuantity} is null or ${customerOrderLine.acceptedQuantity} > 0)`,
        ),
      );
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}
