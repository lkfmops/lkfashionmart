import { ConflictException, Injectable, Logger } from "@nestjs/common";
import {
  COD_RESERVATION_DEFAULTS,
  CodReservationExceptionListSchema,
  CodReservationPolicySchema,
  type CodReservationExceptionList,
  type CodReservationPolicy,
  type CodReservationPolicyInput,
} from "@lkfashionmart/contracts";
import { and, asc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { AuditService } from "../platform/audit/audit.service.js";
import { DatabaseService } from "../platform/database/database.service.js";
import {
  isExpirableStatus,
  reservationBlock,
  reservationExpiresAt,
  thresholdHours,
  type ExpirableOrderStatus,
} from "./cod-reservation.js";
import {
  codReservationPolicy,
  customerOrder,
  orderPathaoBookingClaim,
} from "./orders-schema.js";
import { OrdersService } from "./orders.service.js";

const EXPIRABLE: ExpirableOrderStatus[] = ["pending", "no_answer", "on_hold"];
const EXCEPTION_WINDOW_MS = 24 * 3_600_000;

/**
 * COD reservation expiry (P0-7): admin policy, staff exception list and
 * the bounded auto-cancel batch. Expiry reuses the staff cancellation
 * path (stock release, Pathao-claim guard, audit) with reason C6 and a
 * service actor, so an expired reservation is indistinguishable in
 * effect from a deliberate cancel — only the audit trail differs.
 */
@Injectable()
export class CodReservationService {
  private readonly logger = new Logger(CodReservationService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly orders: OrdersService,
  ) {}

  async getPolicy(): Promise<CodReservationPolicy> {
    const [row] = await this.database.db
      .select()
      .from(codReservationPolicy)
      .where(eq(codReservationPolicy.id, "default"))
      .limit(1);
    if (!row) return { ...COD_RESERVATION_DEFAULTS, version: 1 };
    return CodReservationPolicySchema.parse({
      enabled: row.enabled === 1,
      pendingHours: row.pendingHours,
      noAnswerHours: row.noAnswerHours,
      onHoldHours: row.onHoldHours,
      version: row.version,
    });
  }

  async updatePolicy(
    actorId: string,
    input: CodReservationPolicyInput,
  ): Promise<CodReservationPolicy> {
    return this.database.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(codReservationPolicy)
        .where(eq(codReservationPolicy.id, "default"))
        .for("update")
        .limit(1);
      const currentVersion = existing?.version ?? 1;
      if (input.expectedVersion !== currentVersion) {
        throw new ConflictException(
          "Reservation expiry policy changed. Reload first.",
          { errorCode: "COD_RESERVATION_POLICY_CONFLICT" },
        );
      }
      const values = {
        id: "default",
        enabled: input.enabled ? 1 : 0,
        pendingHours: input.pendingHours,
        noAnswerHours: input.noAnswerHours,
        onHoldHours: input.onHoldHours,
        version: currentVersion + 1,
        updatedAt: new Date(),
        updatedBy: actorId,
      };
      if (existing) {
        await tx
          .update(codReservationPolicy)
          .set(values)
          .where(eq(codReservationPolicy.id, "default"));
      } else {
        await tx.insert(codReservationPolicy).values(values);
      }
      await this.audit.append(tx, {
        actorType: "user",
        actorId,
        eventType: "commerce.cod_reservation_policy_updated",
        subjectType: "cod_reservation_policy",
        subjectId: "default",
        metadata: {
          enabled: input.enabled,
          pendingHours: input.pendingHours,
          noAnswerHours: input.noAnswerHours,
          onHoldHours: input.onHoldHours,
        },
      });
      return {
        enabled: input.enabled,
        pendingHours: input.pendingHours,
        noAnswerHours: input.noAnswerHours,
        onHoldHours: input.onHoldHours,
        version: values.version,
      };
    });
  }

  /**
   * Unconfirmed orders expiring within 24h, plus already-expired orders
   * the worker cannot cancel (Pathao claim / awaiting dispatch / policy
   * disabled), oldest expiry first.
   */
  async listExceptions(now = new Date()): Promise<CodReservationExceptionList> {
    const policy = await this.getPolicy();
    const horizon = new Date(now.getTime() + EXCEPTION_WINDOW_MS);
    const rows = await this.database.db
      .select({
        id: customerOrder.id,
        reference: customerOrder.reference,
        status: customerOrder.status,
        fulfillmentStatus: customerOrder.fulfillmentStatus,
        updatedAt: customerOrder.updatedAt,
        claimId: orderPathaoBookingClaim.orderId,
      })
      .from(customerOrder)
      .leftJoin(
        orderPathaoBookingClaim,
        eq(orderPathaoBookingClaim.orderId, customerOrder.id),
      )
      .where(
        and(
          inArray(customerOrder.status, EXPIRABLE),
          or(
            ...EXPIRABLE.map((status) =>
              and(
                eq(customerOrder.status, status),
                lt(
                  customerOrder.updatedAt,
                  new Date(
                    horizon.getTime() -
                      thresholdHours(policy, status) * 3_600_000,
                  ),
                ),
              ),
            ),
          ),
        ),
      )
      .orderBy(asc(customerOrder.updatedAt))
      .limit(200);

    const exceptions = rows
      .filter((row) => isExpirableStatus(row.status))
      .map((row) => {
        const status = row.status as ExpirableOrderStatus;
        return {
          orderId: row.id,
          reference: row.reference,
          status,
          fulfillmentStatus: row.fulfillmentStatus,
          updatedAt: row.updatedAt.toISOString(),
          expiresAt: reservationExpiresAt(
            policy,
            status,
            row.updatedAt,
          ).toISOString(),
          blockedReason: reservationBlock({
            policy,
            status,
            fulfillmentStatus: row.fulfillmentStatus,
            hasPathaoClaim: row.claimId !== null,
          }),
        };
      })
      .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))
      .slice(0, 100);

    return CodReservationExceptionListSchema.parse({ policy, exceptions });
  }

  /**
   * Auto-cancel up to `batchSize` expired reservations, oldest first.
   * Each cancellation re-checks status and Pathao claim inside its own
   * transaction, so an order confirmed after selection is never
   * cancelled; it is counted as skipped and stays on the exception list
   * only if it is still unconfirmed.
   */
  async expireBatch(
    batchSize: number,
    now = new Date(),
  ): Promise<{ expired: number; skipped: number }> {
    const policy = await this.getPolicy();
    if (!policy.enabled) return { expired: 0, skipped: 0 };

    const candidates = await this.database.db
      .select({ id: customerOrder.id })
      .from(customerOrder)
      .leftJoin(
        orderPathaoBookingClaim,
        eq(orderPathaoBookingClaim.orderId, customerOrder.id),
      )
      .where(
        and(
          eq(customerOrder.fulfillmentStatus, "not_started"),
          isNull(orderPathaoBookingClaim.orderId),
          or(
            ...EXPIRABLE.map((status) =>
              and(
                eq(customerOrder.status, status),
                lt(
                  customerOrder.updatedAt,
                  new Date(
                    now.getTime() - thresholdHours(policy, status) * 3_600_000,
                  ),
                ),
              ),
            ),
          ),
        ),
      )
      .orderBy(asc(customerOrder.updatedAt))
      .limit(batchSize);

    let expired = 0;
    let skipped = 0;
    for (const candidate of candidates) {
      try {
        await this.orders.cancelBeforeDispatch(
          candidate.id,
          "cod-reservation-expiry",
          `Reservation expired: order stayed unconfirmed past the admin threshold (${policy.pendingHours}h pending / ${policy.noAnswerHours}h no-answer / ${policy.onHoldHours}h on-hold since last update).`,
          "C6",
          "service",
        );
        expired += 1;
      } catch (error) {
        skipped += 1;
        this.logger.warn(
          `Reservation expiry skipped order ${candidate.id}: ${
            error instanceof Error ? error.message : "unknown error"
          }`,
        );
      }
    }
    if (expired > 0) {
      this.logger.log(
        `Expired ${expired} unconfirmed COD reservation(s); stock released.`,
      );
    }
    return { expired, skipped };
  }
}
