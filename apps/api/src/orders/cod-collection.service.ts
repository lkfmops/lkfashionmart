import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  CodCollectionEventListSchema,
  CodReconciliationListSchema,
  CodCollectionEventRecordedSchema,
  type CodCollectionEventInput,
  type CodCollectionEventList,
  type CodCollectionEventListQuery,
  type CodCollectionEventRecorded,
  type CodCollectionStateTotal,
  type CodReconciliationList,
} from "@lkfashionmart/contracts";
import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  or,
  sql,
  sum,
  type SQL,
} from "drizzle-orm";
import { user } from "../auth/auth-schema.js";
import { AuditService } from "../platform/audit/audit.service.js";
import { DatabaseService } from "../platform/database/database.service.js";
import {
  assertCodCollectionOccurredAtNotFuture,
  codCollectionPayloadMatches,
  completeCodCollectionTotals,
  toCodCollectionEvent,
} from "./cod-collection.js";
import {
  codStateOrderViolation,
  deriveCodExceptions,
  ledgerStage,
  type LedgerTotals,
} from "./cod-reconciliation.js";
import { codCollectionEvent, customerOrder } from "./orders-schema.js";

/**
 * Append-only COD collection ledger (see cod-collection contract). Events
 * are evidence of money movement recorded by staff from courier/bank
 * records; recording one never changes an Order's status, collection
 * status, or amounts.
 */
@Injectable()
export class CodCollectionService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async recordEvent(
    staffId: string,
    input: CodCollectionEventInput,
  ): Promise<CodCollectionEventRecorded> {
    assertCodCollectionOccurredAtNotFuture(input, new Date());
    const idempotencyKey = input.idempotencyKey.toLowerCase();

    const { eventId, replayed } = await this.database.db.transaction(
      async (transaction) => {
        if (input.orderId !== null) {
          const [order] = await transaction
            .select({ id: customerOrder.id })
            .from(customerOrder)
            .where(eq(customerOrder.id, input.orderId))
            .limit(1);
          if (!order) {
            throw new NotFoundException(
              "The order for this COD collection event was not found.",
              { errorCode: "ORDER_NOT_FOUND" },
            );
          }
        }

        // State order (P1-14): an order-anchored money event cannot skip
        // a stage. Idempotent replays skip the check (same key, same
        // payload returns the recorded event below).
        if (input.orderId !== null && input.state !== "discrepancy") {
          const [existing] = await transaction
            .select()
            .from(codCollectionEvent)
            .where(eq(codCollectionEvent.idempotencyKey, idempotencyKey))
            .limit(1);
          if (!existing) {
            const totals = await this.ledgerTotalsForOrder(
              transaction,
              input.orderId,
            );
            const violation = codStateOrderViolation(totals, input.state);
            if (violation) {
              throw new UnprocessableEntityException(violation, {
                errorCode: "COD_COLLECTION_STATE_OUT_OF_ORDER",
              });
            }
          }
        }

        const [inserted] = await transaction
          .insert(codCollectionEvent)
          .values({
            state: input.state,
            amountBdt: input.amountBdt,
            orderId: input.orderId,
            consignmentRef: input.consignmentRef,
            idempotencyKey,
            actorId: staffId,
            occurredAt: new Date(input.occurredAt),
            note: input.note,
          })
          .onConflictDoNothing({ target: codCollectionEvent.idempotencyKey })
          .returning();

        if (!inserted) {
          const [existing] = await transaction
            .select()
            .from(codCollectionEvent)
            .where(eq(codCollectionEvent.idempotencyKey, idempotencyKey))
            .limit(1);
          if (!existing || !codCollectionPayloadMatches(existing, input)) {
            throw new ConflictException(
              "This idempotency key was already used for a different COD collection event. Record the event again with a new key if it is a separate money movement.",
              { errorCode: "COD_COLLECTION_IDEMPOTENCY_CONFLICT" },
            );
          }
          return { eventId: existing.id, replayed: true };
        }

        await this.audit.append(transaction, {
          actorType: "user",
          actorId: staffId,
          eventType: "commerce.cod_collection_event_recorded",
          subjectType: input.orderId ? "order" : "cod_collection_event",
          subjectId: input.orderId ?? inserted.id,
          occurredAt: inserted.occurredAt,
          reason:
            input.note ??
            "Staff recorded a COD collection ledger event from the courier or bank record.",
          metadata: {
            codCollectionEventId: inserted.id,
            state: input.state,
            amountBdt: input.amountBdt,
            consignmentRef: input.consignmentRef,
            idempotencyKey,
          },
        });
        return { eventId: inserted.id, replayed: false };
      },
    );

    const event = await this.loadEvent(eventId);
    return CodCollectionEventRecordedSchema.parse({ ...event, replayed });
  }

  async listEvents(
    query: CodCollectionEventListQuery,
  ): Promise<CodCollectionEventList> {
    const anchorConditions: SQL[] = [];
    if (query.orderId !== undefined) {
      anchorConditions.push(eq(codCollectionEvent.orderId, query.orderId));
    }
    if (query.consignmentRef !== undefined) {
      anchorConditions.push(
        eq(codCollectionEvent.consignmentRef, query.consignmentRef),
      );
    }
    const pageConditions = [...anchorConditions];
    if (query.state !== undefined) {
      pageConditions.push(eq(codCollectionEvent.state, query.state));
    }

    const rows = await this.database.db
      .select({
        event: codCollectionEvent,
        actorName: user.name,
        orderReference: customerOrder.reference,
      })
      .from(codCollectionEvent)
      .innerJoin(user, eq(user.id, codCollectionEvent.actorId))
      .leftJoin(customerOrder, eq(customerOrder.id, codCollectionEvent.orderId))
      .where(pageConditions.length ? and(...pageConditions) : undefined)
      .orderBy(
        desc(codCollectionEvent.occurredAt),
        desc(codCollectionEvent.createdAt),
        desc(codCollectionEvent.id),
      )
      .limit(query.limit + 1)
      .offset(query.offset);

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;

    const totalRows = await this.database.db
      .select({
        state: codCollectionEvent.state,
        eventCount: count(),
        totalAmountBdt: sql<string>`coalesce(${sum(codCollectionEvent.amountBdt)}, 0)`,
      })
      .from(codCollectionEvent)
      .where(anchorConditions.length ? and(...anchorConditions) : undefined)
      .groupBy(codCollectionEvent.state);

    const totals: CodCollectionStateTotal[] = totalRows.map((row) => ({
      state: row.state,
      eventCount: row.eventCount,
      totalAmountBdt: Number(row.totalAmountBdt),
    }));

    return CodCollectionEventListSchema.parse({
      events: pageRows.map(({ event, actorName, orderReference }) =>
        toCodCollectionEvent(event, actorName, orderReference),
      ),
      totals: completeCodCollectionTotals(totals),
      limit: query.limit,
      offset: query.offset,
      hasMore,
      nextOffset: hasMore ? query.offset + query.limit : null,
    });
  }

  /**
   * Derived reconciliation (P1-14): every COD order that is delivered,
   * has ledger events, or has a collection recorded, with exceptions
   * where order and ledger disagree. Read-only; staff resolve by
   * recording the missing/correcting event. Bounded to the 200 most
   * recent such orders.
   */
  async reconciliation(): Promise<CodReconciliationList> {
    const orders = await this.database.db
      .select({
        id: customerOrder.id,
        reference: customerOrder.reference,
        codAmountDueBdt: customerOrder.codAmountDueBdt,
        collectionStatus: customerOrder.collectionStatus,
        collectedAmountBdt: customerOrder.collectedAmountBdt,
        fulfillmentStatus: customerOrder.fulfillmentStatus,
      })
      .from(customerOrder)
      .where(
        and(
          gt(customerOrder.codAmountDueBdt, 0),
          or(
            inArray(customerOrder.fulfillmentStatus, [
              "delivered",
              "partially_delivered",
            ]),
            inArray(customerOrder.collectionStatus, [
              "collected",
              "discrepancy",
            ]),
          ),
        ),
      )
      .orderBy(desc(customerOrder.createdAt))
      .limit(200);
    if (orders.length === 0) {
      return CodReconciliationListSchema.parse({
        rows: [],
        exceptionCount: 0,
      });
    }
    const totalRows = await this.database.db
      .select({
        orderId: codCollectionEvent.orderId,
        state: codCollectionEvent.state,
        eventCount: count(),
        totalAmountBdt: sql<string>`coalesce(${sum(codCollectionEvent.amountBdt)}, 0)`,
      })
      .from(codCollectionEvent)
      .where(
        inArray(
          codCollectionEvent.orderId,
          orders.map((order) => order.id),
        ),
      )
      .groupBy(codCollectionEvent.orderId, codCollectionEvent.state);
    const byOrder = new Map<string, CodCollectionStateTotal[]>();
    for (const row of totalRows) {
      if (!row.orderId) continue;
      const list = byOrder.get(row.orderId) ?? [];
      list.push({
        state: row.state,
        eventCount: row.eventCount,
        totalAmountBdt: Number(row.totalAmountBdt),
      });
      byOrder.set(row.orderId, list);
    }
    const rows = orders.map((order) => {
      const ledgerTotals = completeCodCollectionTotals(
        byOrder.get(order.id) ?? [],
      );
      const totals: LedgerTotals = Object.fromEntries(
        ledgerTotals.map((total) => [total.state, total.totalAmountBdt]),
      );
      return {
        orderId: order.id,
        orderReference: order.reference,
        codAmountDueBdt: order.codAmountDueBdt,
        orderCollectionStatus: order.collectionStatus,
        orderCollectedAmountBdt: order.collectedAmountBdt,
        ledgerStage: ledgerStage(totals),
        ledgerTotals,
        exceptions: deriveCodExceptions({
          codAmountDueBdt: order.codAmountDueBdt,
          orderCollectionStatus: order.collectionStatus,
          orderCollectedAmountBdt: order.collectedAmountBdt,
          fulfillmentDelivered:
            order.fulfillmentStatus === "delivered" ||
            order.fulfillmentStatus === "partially_delivered",
          totals,
        }),
      };
    });
    return CodReconciliationListSchema.parse({
      rows,
      exceptionCount: rows.filter((row) => row.exceptions.length > 0).length,
    });
  }

  private async ledgerTotalsForOrder(
    transaction: Parameters<
      Parameters<typeof this.database.db.transaction>[0]
    >[0],
    orderId: string,
  ): Promise<LedgerTotals> {
    const rows = await transaction
      .select({
        state: codCollectionEvent.state,
        totalAmountBdt: sql<string>`coalesce(${sum(codCollectionEvent.amountBdt)}, 0)`,
      })
      .from(codCollectionEvent)
      .where(eq(codCollectionEvent.orderId, orderId))
      .groupBy(codCollectionEvent.state);
    return Object.fromEntries(
      rows.map((row) => [row.state, Number(row.totalAmountBdt)]),
    );
  }

  private async loadEvent(eventId: string) {
    const [row] = await this.database.db
      .select({
        event: codCollectionEvent,
        actorName: user.name,
        orderReference: customerOrder.reference,
      })
      .from(codCollectionEvent)
      .innerJoin(user, eq(user.id, codCollectionEvent.actorId))
      .leftJoin(customerOrder, eq(customerOrder.id, codCollectionEvent.orderId))
      .where(eq(codCollectionEvent.id, eventId))
      .limit(1);
    if (!row) {
      throw new ConflictException(
        "The COD collection event could not be recorded. Try again.",
        { errorCode: "COD_COLLECTION_EVENT_NOT_RECORDED" },
      );
    }
    return toCodCollectionEvent(row.event, row.actorName, row.orderReference);
  }
}
