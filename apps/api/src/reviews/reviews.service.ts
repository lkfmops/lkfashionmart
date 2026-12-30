import {
  BadRequestException,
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
  ReviewOrderContext,
  ReviewOrderSubmitInput,
  ReviewRequestItem,
  ReviewRequestQueue,
  ReviewRequestQueueQuery,
  ReviewRequestState,
  ReviewSettings,
  ReviewSettingsInput,
  ReviewTrackingLookup,
} from "@lkfashionmart/contracts";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { DatabaseService } from "../platform/database/database.service.js";
import { AuditService } from "../platform/audit/audit.service.js";
import {
  catalogProduct,
  catalogProductVariant,
} from "../catalog/catalog-schema.js";
import {
  customerOrder,
  customerOrderLine,
  orderComboGroup,
} from "../orders/orders-schema.js";
import {
  productReview,
  reviewRequest,
  reviewSetting,
} from "./reviews-schema.js";
import {
  createOrderReviewToken,
  createReviewToken,
  parseOrderReviewToken,
  parseReviewToken,
} from "./review-token.js";
import { decryptOrderAddressSnapshot } from "../orders/order-address-crypto.js";
import { OrdersService } from "../orders/orders.service.js";

const PUBLIC_REVIEW_LIMIT = 10;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_REFERENCE_PATTERN = /^(AA-[0-9A-F]{12}|ORD-[0-9]{3}-[0-9]{5})$/;

/**
 * One reviewable purchase unit: a standalone accepted order line, or one
 * whole combo group whose delivery outcome is complete. Combo component
 * lines never become separate subjects.
 */
export type EligibleSubject = {
  orderLineId: string;
  comboGroupId: string | null;
  orderId: string;
  productId: string;
  productName: string;
  productSlug: string;
  variantId: string;
  color: string;
  sizeLabel: string;
  audience: "men" | "women" | "unisex" | "kids" | null;
};

type SubjectRow = EligibleSubject & {
  fulfillmentStatus: string;
  acceptedQuantity: number | null;
  comboDeliveryOutcome: string | null;
  productSnapshot: unknown;
  liveColor: string;
  liveSizeLabel: string;
  liveProductName: string;
};

function snapshotText(snapshot: unknown, key: string): string | null {
  if (typeof snapshot !== "object" || snapshot === null) return null;
  const value = (snapshot as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Pure eligibility rule, unit-tested without a database. */
export function selectEligibleSubjects(rows: SubjectRow[]): EligibleSubject[] {
  const subjects: EligibleSubject[] = [];
  const seenComboGroups = new Set<string>();
  for (const row of rows) {
    if (
      row.fulfillmentStatus !== "delivered" &&
      row.fulfillmentStatus !== "partially_delivered"
    ) {
      continue;
    }
    if (row.comboGroupId) {
      if (
        row.comboDeliveryOutcome !== "complete" &&
        row.comboDeliveryOutcome !== "redelivered_complete"
      ) {
        continue;
      }
      if (seenComboGroups.has(row.comboGroupId)) continue;
      seenComboGroups.add(row.comboGroupId);
    } else if (
      row.acceptedQuantity !== null
        ? row.acceptedQuantity <= 0
        : row.fulfillmentStatus !== "delivered"
    ) {
      continue;
    }
    subjects.push({
      orderLineId: row.orderLineId,
      comboGroupId: row.comboGroupId,
      orderId: row.orderId,
      productId: row.productId,
      productName:
        snapshotText(row.productSnapshot, "productName") ?? row.liveProductName,
      productSlug: row.productSlug,
      variantId: row.variantId,
      color: snapshotText(row.productSnapshot, "color") ?? row.liveColor,
      sizeLabel:
        snapshotText(row.productSnapshot, "sizeLabel") ?? row.liveSizeLabel,
      audience: row.audience,
    });
  }
  return subjects;
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly orders: OrdersService,
  ) {}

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
        fitSmall: sql<number>`count(*) filter (where ${productReview.fit} = 'small')`,
        fitTrue: sql<number>`count(*) filter (where ${productReview.fit} = 'true_to_size')`,
        fitLarge: sql<number>`count(*) filter (where ${productReview.fit} = 'large')`,
      })
      .from(productReview)
      .where(approved);

    const rows = await db
      .select({
        id: productReview.id,
        rating: productReview.rating,
        comment: productReview.comment,
        authorName: productReview.authorName,
        fit: productReview.fit,
        childAgeYears: productReview.childAgeYears,
        productSnapshot: customerOrderLine.productSnapshot,
        liveColor: catalogProductVariant.color,
        liveSizeLabel: catalogProductVariant.sizeLabel,
        merchantReply: productReview.merchantReply,
        publishedAt: productReview.publishedAt,
      })
      .from(productReview)
      .innerJoin(
        catalogProductVariant,
        eq(catalogProductVariant.id, productReview.variantId),
      )
      .innerJoin(
        customerOrderLine,
        eq(customerOrderLine.id, productReview.orderLineId),
      )
      .where(approved)
      .orderBy(desc(productReview.publishedAt), desc(productReview.id))
      .limit(PUBLIC_REVIEW_LIMIT);

    const fitTotal =
      Number(aggregate?.fitSmall ?? 0) +
      Number(aggregate?.fitTrue ?? 0) +
      Number(aggregate?.fitLarge ?? 0);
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
        fitSummary:
          fitTotal >= 5
            ? {
                small: Number(aggregate?.fitSmall ?? 0),
                trueToSize: Number(aggregate?.fitTrue ?? 0),
                large: Number(aggregate?.fitLarge ?? 0),
                total: fitTotal,
              }
            : null,
      },
      reviews: rows.map((row) => ({
        id: row.id,
        rating: row.rating,
        comment: row.comment,
        authorName: row.authorName,
        color: snapshotText(row.productSnapshot, "color") ?? row.liveColor,
        sizeLabel:
          snapshotText(row.productSnapshot, "sizeLabel") ?? row.liveSizeLabel,
        verifiedPurchase: true as const,
        fit: row.fit,
        childAgeYears: row.childAgeYears,
        merchantReply: row.merchantReply,
        publishedAt: row.publishedAt!.toISOString(),
      })),
    };
  }

  async getTokenContext(token: string): Promise<ReviewTokenContext> {
    const subject = await this.eligibleSubjectForToken(token);
    const existing = await this.existingReview(subject);
    return {
      state: existing ? "already_reviewed" : "valid",
      productName: subject.productName,
      productSlug: subject.productSlug,
      color: subject.color,
      sizeLabel: subject.sizeLabel,
      audience: subject.audience,
    };
  }

  async submitReview(
    token: string,
    input: ReviewSubmitInput,
  ): Promise<ReviewSubmitResult> {
    const subject = await this.eligibleSubjectForToken(token);
    try {
      await this.database.db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(productReview)
          .values({
            productId: subject.productId,
            variantId: subject.variantId,
            orderId: subject.orderId,
            orderLineId: subject.orderLineId,
            comboGroupId: subject.comboGroupId,
            rating: input.rating,
            comment: input.comment,
            authorName: input.authorName,
            fit: input.fit ?? null,
            childAgeYears: input.childAgeYears ?? null,
            status: "pending",
          })
          .returning({ id: productReview.id });
        await this.audit.append(tx, {
          actorType: "anonymous",
          eventType: "reviews.review_submitted",
          subjectType: "product_review",
          subjectId: inserted!.id,
          metadata: {
            orderId: subject.orderId,
            productId: subject.productId,
            comboGroupId: subject.comboGroupId,
            rating: input.rating,
          },
        });
        await this.completeRequestIfDone(tx, subject.orderId);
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
    const conditions = [eq(productReview.status, query.status)];
    if (query.rating !== undefined) {
      conditions.push(eq(productReview.rating, query.rating));
    }
    if (query.productId !== undefined) {
      conditions.push(eq(productReview.productId, query.productId));
    }
    const where = and(...conditions);
    const [total] = await db
      .select({ value: count() })
      .from(productReview)
      .where(where);
    const [pending] = await db
      .select({ value: count() })
      .from(productReview)
      .where(eq(productReview.status, "pending"));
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
        fit: productReview.fit,
        childAgeYears: productReview.childAgeYears,
        moderationReason: productReview.moderationReason,
        productSnapshot: customerOrderLine.productSnapshot,
        liveColor: catalogProductVariant.color,
        liveSizeLabel: catalogProductVariant.sizeLabel,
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
      .innerJoin(
        customerOrderLine,
        eq(customerOrderLine.id, productReview.orderLineId),
      )
      .innerJoin(customerOrder, eq(customerOrder.id, productReview.orderId))
      .where(where)
      .orderBy(asc(productReview.submittedAt), asc(productReview.id))
      .limit(query.limit + 1)
      .offset(query.offset);
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    return {
      reviews: page.map((row) => ({
        id: row.id,
        productId: row.productId,
        productName: row.productName,
        productSlug: row.productSlug,
        orderId: row.orderId,
        orderReference: row.orderReference,
        rating: row.rating,
        comment: row.comment,
        authorName: row.authorName,
        color: snapshotText(row.productSnapshot, "color") ?? row.liveColor,
        sizeLabel:
          snapshotText(row.productSnapshot, "sizeLabel") ?? row.liveSizeLabel,
        status: row.status,
        fit: row.fit,
        childAgeYears: row.childAgeYears,
        moderationReason: row.moderationReason,
        merchantReply: row.merchantReply,
        submittedAt: row.submittedAt.toISOString(),
        publishedAt: row.publishedAt?.toISOString() ?? null,
      })),
      total: total?.value ?? 0,
      pendingCount: pending?.value ?? 0,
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
    if (!UUID_PATTERN.test(id)) {
      throw new BadRequestException("Review id is invalid.");
    }
    const now = new Date();
    await this.database.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: productReview.id,
          status: productReview.status,
          publishedAt: productReview.publishedAt,
        })
        .from(productReview)
        .where(eq(productReview.id, id))
        .for("update")
        .limit(1);
      if (!existing) throw new NotFoundException("Review not found.");
      await tx
        .update(productReview)
        .set({
          status: input.status,
          publishedAt:
            input.status === "approved" ? (existing.publishedAt ?? now) : null,
          moderationReason:
            input.status === "approved" ? null : (input.reason ?? null),
          moderatedAt: now,
          moderatedBy: actorId,
          updatedAt: now,
        })
        .where(eq(productReview.id, id));
      await this.audit.append(tx, {
        actorType: "user",
        actorId,
        eventType: "reviews.review_moderated",
        subjectType: "product_review",
        subjectId: id,
        reason: input.reason,
        metadata: { from: existing.status, to: input.status },
      });
    });
  }

  async replyToReview(
    id: string,
    actorId: string,
    input: ReviewReplyInput,
  ): Promise<void> {
    if (!UUID_PATTERN.test(id)) {
      throw new BadRequestException("Review id is invalid.");
    }
    const now = new Date();
    await this.database.db.transaction(async (tx) => {
      const updated = await tx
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
      await this.audit.append(tx, {
        actorType: "user",
        actorId,
        eventType: "reviews.review_reply_updated",
        subjectType: "product_review",
        subjectId: id,
        metadata: {},
      });
    });
  }

  async reviewLinksForOrder(
    orderIdOrReference: string,
    actorId: string,
  ): Promise<ReviewLinks> {
    const order = await this.resolveOrder(orderIdOrReference);
    const subjects = await this.eligibleSubjectsForOrder(order.id);
    const reviewed = await this.reviewedSubjectKeys(subjects);
    await this.database.db.transaction(async (tx) => {
      await this.audit.append(tx, {
        actorType: "user",
        actorId,
        eventType: "reviews.review_links_generated",
        subjectType: "order",
        subjectId: order.id,
        metadata: { subjectCount: subjects.length },
      });
    });
    return {
      orderId: order.id,
      orderReference: order.reference,
      links: subjects.map((subject) => ({
        orderLineId: subject.orderLineId,
        comboGroupId: subject.comboGroupId,
        productName: subject.productName,
        color: subject.color,
        sizeLabel: subject.sizeLabel,
        alreadyReviewed: reviewed.has(subjectKey(subject)),
        path: `/reviews/${createReviewToken(subject.orderLineId)}`,
      })),
    };
  }

  async resolveOrder(orderIdOrReference: string) {
    const value = orderIdOrReference.trim();
    const condition = UUID_PATTERN.test(value)
      ? eq(customerOrder.id, value)
      : ORDER_REFERENCE_PATTERN.test(value.toUpperCase())
        ? eq(customerOrder.reference, value.toUpperCase())
        : null;
    if (!condition) {
      throw new BadRequestException(
        "Enter a valid order reference or order id.",
      );
    }
    const [order] = await this.database.db
      .select({ id: customerOrder.id, reference: customerOrder.reference })
      .from(customerOrder)
      .where(condition)
      .limit(1);
    if (!order) throw new NotFoundException("Order not found.");
    return order;
  }

  async eligibleSubjectsForOrder(orderId: string): Promise<EligibleSubject[]> {
    return this.eligibleSubjects(eq(customerOrderLine.orderId, orderId));
  }

  async reviewedSubjectKeys(subjects: EligibleSubject[]): Promise<Set<string>> {
    if (subjects.length === 0) return new Set();
    const rows = await this.database.db
      .select({
        orderLineId: productReview.orderLineId,
        comboGroupId: productReview.comboGroupId,
      })
      .from(productReview)
      .where(
        inArray(productReview.orderId, [
          ...new Set(subjects.map((subject) => subject.orderId)),
        ]),
      );
    return new Set(
      rows.map((row) =>
        row.comboGroupId
          ? `combo:${row.comboGroupId}`
          : `line:${row.orderLineId}`,
      ),
    );
  }

  async getSettings(): Promise<ReviewSettings> {
    const [row] = await this.database.db
      .select()
      .from(reviewSetting)
      .where(eq(reviewSetting.id, "default"))
      .limit(1);
    if (!row) {
      return { enabled: true, dueDays: 4, reminderDays: 7, version: 1 };
    }
    return {
      enabled: row.enabled === 1,
      dueDays: row.dueDays,
      reminderDays: row.reminderDays,
      version: row.version,
    };
  }

  async updateSettings(
    actorId: string,
    input: ReviewSettingsInput,
  ): Promise<ReviewSettings> {
    return this.database.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(reviewSetting)
        .where(eq(reviewSetting.id, "default"))
        .for("update")
        .limit(1);
      const currentVersion = existing?.version ?? 1;
      if (input.expectedVersion !== currentVersion) {
        throw new ConflictException("Review settings changed. Reload first.");
      }
      const values = {
        id: "default",
        enabled: input.enabled ? 1 : 0,
        dueDays: input.dueDays,
        reminderDays: input.reminderDays,
        version: currentVersion + 1,
        updatedAt: new Date(),
        updatedBy: actorId,
      };
      if (existing) {
        await tx
          .update(reviewSetting)
          .set(values)
          .where(eq(reviewSetting.id, "default"));
      } else {
        await tx.insert(reviewSetting).values(values);
      }
      await this.audit.append(tx, {
        actorType: "user",
        actorId,
        eventType: "reviews.settings_updated",
        subjectType: "review_setting",
        subjectId: "default",
        metadata: {
          enabled: input.enabled,
          dueDays: input.dueDays,
          reminderDays: input.reminderDays,
        },
      });
      return {
        enabled: input.enabled,
        dueDays: input.dueDays,
        reminderDays: input.reminderDays,
        version: values.version,
      };
    });
  }

  /**
   * Every eligible delivered order enters the queue automatically.
   * Staff never choose who is asked; they only send from the queue.
   *
   * Checking an order takes several queries, so work on a single order must
   * pass its id. Only the staff queue needs them all.
   */
  async syncReviewRequests({
    orderId,
    now = new Date(),
  }: { orderId?: string; now?: Date } = {}): Promise<void> {
    const settings = await this.getSettings();
    if (!settings.enabled) return;
    const orders = await this.database.db
      .select({
        id: customerOrder.id,
        fulfillmentOutcomeAt: customerOrder.fulfillmentOutcomeAt,
        updatedAt: customerOrder.updatedAt,
      })
      .from(customerOrder)
      .where(
        and(
          orderId ? eq(customerOrder.id, orderId) : undefined,
          inArray(customerOrder.fulfillmentStatus, [
            "delivered",
            "partially_delivered",
          ]),
        ),
      );
    for (const order of orders) {
      const subjects = await this.eligibleSubjectsForOrder(order.id);
      if (subjects.length === 0) continue;
      const reviewed = await this.reviewedSubjectKeys(subjects);
      const allReviewed = subjects.every((subject) =>
        reviewed.has(subjectKey(subject)),
      );
      const deliveredAt = order.fulfillmentOutcomeAt ?? order.updatedAt;
      const dueAt = new Date(
        deliveredAt.getTime() + settings.dueDays * 24 * 60 * 60 * 1000,
      );
      await this.database.db
        .insert(reviewRequest)
        .values({
          orderId: order.id,
          dueAt,
          completedAt: allReviewed ? now : null,
        })
        .onConflictDoNothing({ target: reviewRequest.orderId });
      if (allReviewed) {
        await this.database.db
          .update(reviewRequest)
          .set({ completedAt: now, updatedAt: now })
          .where(
            and(
              eq(reviewRequest.orderId, order.id),
              isNull(reviewRequest.completedAt),
            ),
          );
      }
    }
  }

  async listReviewQueue(
    query: ReviewRequestQueueQuery,
    now = new Date(),
  ): Promise<ReviewRequestQueue> {
    await this.syncReviewRequests({ now });
    const settings = await this.getSettings();
    const rows = await this.database.db
      .select({
        request: reviewRequest,
        reference: customerOrder.reference,
        addressSnapshot: customerOrder.addressSnapshot,
      })
      .from(reviewRequest)
      .innerJoin(customerOrder, eq(customerOrder.id, reviewRequest.orderId))
      .orderBy(asc(reviewRequest.dueAt), asc(reviewRequest.id));
    const items: ReviewRequestItem[] = [];
    const counts = {
      due: 0,
      reminder_due: 0,
      sent: 0,
      completed: 0,
      suppressed: 0,
    };
    for (const row of rows) {
      const subjects = await this.eligibleSubjectsForOrder(row.request.orderId);
      const reviewed = await this.reviewedSubjectKeys(subjects);
      const reviewedCount = subjects.filter((subject) =>
        reviewed.has(subjectKey(subject)),
      ).length;
      const state = reviewRequestState(
        row.request,
        settings,
        subjects.length > 0 && reviewedCount >= subjects.length,
        now,
      );
      if (!state) continue;
      counts[state] += 1;
      if (state !== query.state) continue;
      let customerName = "Customer";
      let phone: string | null = null;
      try {
        const address = decryptOrderAddressSnapshot(
          row.request.orderId,
          row.addressSnapshot,
        );
        customerName = address.recipientName;
        phone = address.phone;
      } catch {
        phone = null;
      }
      const reviewPath = `/reviews/order/${createOrderReviewToken(row.request.orderId)}`;
      items.push({
        orderId: row.request.orderId,
        orderReference: row.reference,
        customerName,
        maskedPhone: phone ? maskPhone(phone) : "Unavailable",
        whatsappUrl: phone
          ? whatsappReviewUrl(phone, row.reference, reviewPath)
          : null,
        reviewPath,
        state,
        dueAt: row.request.dueAt.toISOString(),
        firstSentAt: row.request.firstSentAt?.toISOString() ?? null,
        reminderSentAt: row.request.reminderSentAt?.toISOString() ?? null,
        subjectCount: subjects.length,
        reviewedCount,
      });
    }
    return { items, counts };
  }

  async markReviewRequestSent(
    orderId: string,
    actorId: string,
    channel: "whatsapp" | "messenger" | "sms" | "other",
  ): Promise<void> {
    if (!UUID_PATTERN.test(orderId)) {
      throw new BadRequestException("Order id is invalid.");
    }
    await this.syncReviewRequests({ orderId });
    const now = new Date();
    await this.database.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(reviewRequest)
        .where(eq(reviewRequest.orderId, orderId))
        .for("update")
        .limit(1);
      if (!existing) throw new NotFoundException("Review request not found.");
      if (existing.optedOutAt || existing.completedAt) {
        throw new ConflictException("This review request is already closed.");
      }
      const isReminder = Boolean(existing.firstSentAt);
      if (isReminder && existing.reminderSentAt) {
        throw new ConflictException("Reminder was already sent.");
      }
      await tx
        .update(reviewRequest)
        .set({
          firstSentAt: existing.firstSentAt ?? now,
          reminderSentAt: isReminder ? now : existing.reminderSentAt,
          channel,
          sentBy: actorId,
          updatedAt: now,
        })
        .where(eq(reviewRequest.orderId, orderId));
      await this.audit.append(tx, {
        actorType: "user",
        actorId,
        eventType: isReminder
          ? "reviews.review_reminder_send_initiated"
          : "reviews.review_request_send_initiated",
        subjectType: "order",
        subjectId: orderId,
        metadata: { channel },
      });
    });
  }

  async optOutReviewRequest(orderId: string, actorId: string): Promise<void> {
    if (!UUID_PATTERN.test(orderId)) {
      throw new BadRequestException("Order id is invalid.");
    }
    await this.syncReviewRequests({ orderId });
    const now = new Date();
    await this.database.db.transaction(async (tx) => {
      const updated = await tx
        .update(reviewRequest)
        .set({ optedOutAt: now, updatedAt: now })
        .where(eq(reviewRequest.orderId, orderId))
        .returning({ id: reviewRequest.id });
      if (updated.length === 0) {
        throw new NotFoundException("Review request not found.");
      }
      await this.audit.append(tx, {
        actorType: "user",
        actorId,
        eventType: "reviews.review_request_opted_out",
        subjectType: "order",
        subjectId: orderId,
        metadata: {},
      });
    });
  }

  async getOrderTokenContext(token: string): Promise<ReviewOrderContext> {
    const orderId = parseOrderReviewToken(token);
    if (!orderId) {
      throw new NotFoundException("This review link is invalid or expired.");
    }
    const [order] = await this.database.db
      .select({ reference: customerOrder.reference })
      .from(customerOrder)
      .where(eq(customerOrder.id, orderId))
      .limit(1);
    if (!order) {
      throw new NotFoundException("This review link is invalid or expired.");
    }
    const subjects = await this.eligibleSubjectsForOrder(orderId);
    const reviewed = await this.reviewedSubjectKeys(subjects);
    return {
      orderReference: order.reference,
      subjects: subjects.map((subject) => ({
        orderLineId: subject.orderLineId,
        comboGroupId: subject.comboGroupId,
        productName: subject.productName,
        productSlug: subject.productSlug,
        color: subject.color,
        sizeLabel: subject.sizeLabel,
        audience: subject.audience,
        alreadyReviewed: reviewed.has(subjectKey(subject)),
      })),
    };
  }

  async submitOrderReview(
    token: string,
    input: ReviewOrderSubmitInput,
  ): Promise<ReviewSubmitResult> {
    const orderId = parseOrderReviewToken(token);
    if (!orderId) {
      throw new NotFoundException("This review link is invalid or expired.");
    }
    const subjects = await this.eligibleSubjectsForOrder(orderId);
    const subject = subjects.find(
      (candidate) => candidate.orderLineId === input.orderLineId,
    );
    if (!subject) {
      throw new NotFoundException(
        "This purchase is not eligible for a review yet.",
      );
    }
    return this.submitReview(createReviewToken(subject.orderLineId), input);
  }

  async trackingReviewLink(
    reference: string,
    phone: string,
  ): Promise<ReviewTrackingLookup> {
    const orderId = await this.orders.getOrderIdForCustomerTracking(
      reference,
      phone,
    );
    await this.syncReviewRequests({ orderId });
    const settings = await this.getSettings();
    if (!settings.enabled) return { reviewPath: null };
    const [request] = await this.database.db
      .select()
      .from(reviewRequest)
      .where(eq(reviewRequest.orderId, orderId))
      .limit(1);
    if (
      !request ||
      request.optedOutAt ||
      request.completedAt ||
      request.dueAt > new Date()
    ) {
      return { reviewPath: null };
    }
    const subjects = await this.eligibleSubjectsForOrder(orderId);
    const reviewed = await this.reviewedSubjectKeys(subjects);
    if (
      subjects.length === 0 ||
      subjects.every((subject) => reviewed.has(subjectKey(subject)))
    ) {
      return { reviewPath: null };
    }
    return {
      reviewPath: `/reviews/order/${createOrderReviewToken(orderId)}`,
    };
  }

  private async completeRequestIfDone(
    tx: Parameters<Parameters<typeof this.database.db.transaction>[0]>[0],
    orderId: string,
  ): Promise<void> {
    const subjects = await this.eligibleSubjectsForOrder(orderId);
    if (subjects.length === 0) return;
    const reviewed = await this.reviewedSubjectKeys(subjects);
    // The just-inserted review is visible inside this transaction only
    // through the reviewed-keys query on the main connection in tests;
    // completion is also reconciled on every queue sync.
    if (subjects.every((subject) => reviewed.has(subjectKey(subject)))) {
      const now = new Date();
      await tx
        .update(reviewRequest)
        .set({ completedAt: now, updatedAt: now })
        .where(eq(reviewRequest.orderId, orderId));
    }
  }

  private async existingReview(subject: EligibleSubject) {
    const condition = subject.comboGroupId
      ? eq(productReview.comboGroupId, subject.comboGroupId)
      : eq(productReview.orderLineId, subject.orderLineId);
    const [existing] = await this.database.db
      .select({ id: productReview.id })
      .from(productReview)
      .where(condition)
      .limit(1);
    return existing;
  }

  private async eligibleSubjectForToken(
    token: string,
  ): Promise<EligibleSubject> {
    const orderLineId = parseReviewToken(token);
    if (!orderLineId) {
      throw new NotFoundException("This review link is invalid or expired.");
    }
    const [line] = await this.database.db
      .select({ orderId: customerOrderLine.orderId })
      .from(customerOrderLine)
      .where(eq(customerOrderLine.id, orderLineId))
      .limit(1);
    if (!line) {
      throw new NotFoundException(
        "This purchase is not eligible for a review yet.",
      );
    }
    const subjects = await this.eligibleSubjectsForOrder(line.orderId);
    const subject = subjects.find(
      (candidate) =>
        candidate.orderLineId === orderLineId ||
        candidate.comboGroupId !== null,
    );
    // A token minted for any component line of a complete combo resolves
    // to that combo's single subject; standalone tokens match their line.
    const exact = subjects.find(
      (candidate) => candidate.orderLineId === orderLineId,
    );
    const resolved = exact ?? subject;
    if (!resolved) {
      throw new NotFoundException(
        "This purchase is not eligible for a review yet.",
      );
    }
    if (!exact && resolved.comboGroupId) {
      const [tokenLine] = await this.database.db
        .select({ comboGroupId: customerOrderLine.comboGroupId })
        .from(customerOrderLine)
        .where(eq(customerOrderLine.id, orderLineId))
        .limit(1);
      if (tokenLine?.comboGroupId !== resolved.comboGroupId) {
        throw new NotFoundException(
          "This purchase is not eligible for a review yet.",
        );
      }
    }
    return resolved;
  }

  private async eligibleSubjects(
    condition: ReturnType<typeof eq>,
  ): Promise<EligibleSubject[]> {
    const rows = await this.database.db
      .select({
        orderLineId: customerOrderLine.id,
        comboGroupId: customerOrderLine.comboGroupId,
        orderId: customerOrderLine.orderId,
        fulfillmentStatus: customerOrder.fulfillmentStatus,
        acceptedQuantity: customerOrderLine.acceptedQuantity,
        comboDeliveryOutcome: orderComboGroup.deliveryOutcome,
        productId: sql<string>`coalesce(${orderComboGroup.comboProductId}, ${catalogProductVariant.productId})`,
        liveProductName: catalogProduct.name,
        productName: catalogProduct.name,
        productSlug: catalogProduct.slug,
        audience: catalogProduct.audience,
        variantId: customerOrderLine.variantId,
        productSnapshot: customerOrderLine.productSnapshot,
        liveColor: catalogProductVariant.color,
        liveSizeLabel: catalogProductVariant.sizeLabel,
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
        ),
      )
      .orderBy(asc(customerOrderLine.id));
    return selectEligibleSubjects(rows as SubjectRow[]);
  }
}

export function subjectKey(subject: EligibleSubject): string {
  return subject.comboGroupId
    ? `combo:${subject.comboGroupId}`
    : `line:${subject.orderLineId}`;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export function reviewRequestState(
  request: {
    dueAt: Date;
    firstSentAt: Date | null;
    reminderSentAt: Date | null;
    optedOutAt: Date | null;
    completedAt: Date | null;
  },
  settings: { enabled: boolean; reminderDays: number },
  allReviewed: boolean,
  now: Date,
): ReviewRequestState | null {
  if (request.optedOutAt) return "suppressed";
  if (request.completedAt || allReviewed) return "completed";
  if (!settings.enabled) return null;
  if (!request.firstSentAt) {
    return request.dueAt <= now ? "due" : null;
  }
  if (
    !request.reminderSentAt &&
    request.firstSentAt.getTime() +
      settings.reminderDays * 24 * 60 * 60 * 1000 <=
      now.getTime()
  ) {
    return "reminder_due";
  }
  return "sent";
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length > 4 ? `•••${digits.slice(-4)}` : "•••";
}

function whatsappReviewUrl(
  phone: string,
  reference: string,
  reviewPath: string,
): string {
  const digits = phone.replace(/\D/g, "");
  const message =
    `আসসালামু আলাইকুম, LK Fashion Mart থেকে আপনার অর্ডার ${reference} পেয়েছেন তো? ` +
    `৩০ সেকেন্ডে রিভিউ দিন — সাইজ ঠিক ছিল কিনা জানালে অন্য ক্রেতাদের উপকার হবে। ` +
    `রিভিউ লিংক: https://lkfashionmart.com${reviewPath}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
