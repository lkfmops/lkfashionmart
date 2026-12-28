import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  CodCollectionEventListSchema,
  CodCollectionEventRecordedSchema,
  type CodCollectionEventInput,
  type CodCollectionEventList,
  type CodCollectionEventListQuery,
  type CodCollectionEventRecorded,
  type CodCollectionStateTotal,
} from "@lkfashionmart/contracts";
import { and, count, desc, eq, sql, sum, type SQL } from "drizzle-orm";
import { user } from "../auth/auth-schema.js";
import { AuditService } from "../platform/audit/audit.service.js";
import { DatabaseService } from "../platform/database/database.service.js";
import {
  assertCodCollectionOccurredAtNotFuture,
  codCollectionPayloadMatches,
  completeCodCollectionTotals,
  toCodCollectionEvent,
} from "./cod-collection.js";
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
