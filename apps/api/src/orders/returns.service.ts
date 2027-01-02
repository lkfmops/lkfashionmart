import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  OrderReturnListSchema,
  OrderReturnSchema,
  type OrderReturn,
  type OrderReturnInspectionInput,
  type OrderReturnInput,
  type OrderReturnList,
} from "@lkfashionmart/contracts";
import { asc, eq } from "drizzle-orm";
import { AuditService } from "../platform/audit/audit.service.js";
import { DatabaseService } from "../platform/database/database.service.js";
import { customerOrder, orderReturn } from "./orders-schema.js";

type ReturnRow = typeof orderReturn.$inferSelect;

function toReturn(row: ReturnRow): OrderReturn {
  return OrderReturnSchema.parse({
    id: row.id,
    orderId: row.orderId,
    status: row.status,
    outcome: row.outcome,
    items: row.items,
    consignmentRef: row.consignmentRef,
    reason: row.reason,
    conditionNote: row.conditionNote,
    receivedBy: row.receivedBy,
    inspectedBy: row.inspectedBy,
    receivedAt: row.receivedAt.toISOString(),
    inspectedAt: row.inspectedAt?.toISOString() ?? null,
  });
}

/**
 * Returns entity (P2-9): receipt + inspection records that gate
 * restock and return refunds in OrdersService.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async listReturns(orderId: string): Promise<OrderReturnList> {
    const rows = await this.database.db
      .select()
      .from(orderReturn)
      .where(eq(orderReturn.orderId, orderId))
      .orderBy(asc(orderReturn.receivedAt), asc(orderReturn.id));
    return OrderReturnListSchema.parse({ returns: rows.map(toReturn) });
  }

  async recordReturn(
    orderId: string,
    staffId: string,
    input: OrderReturnInput,
  ): Promise<OrderReturn> {
    const row = await this.database.db.transaction(async (transaction) => {
      const [order] = await transaction
        .select({ id: customerOrder.id, reference: customerOrder.reference })
        .from(customerOrder)
        .where(eq(customerOrder.id, orderId))
        .for("update")
        .limit(1);
      if (!order) {
        throw new NotFoundException("Order not found.", {
          errorCode: "ORDER_NOT_FOUND",
        });
      }
      const [inserted] = await transaction
        .insert(orderReturn)
        .values({
          orderId,
          items: input.items,
          consignmentRef: input.consignmentRef,
          reason: input.reason,
          receivedBy: staffId,
        })
        .returning();
      if (!inserted) throw new ConflictException("Return not recorded.");
      await this.audit.append(transaction, {
        actorType: "user",
        actorId: staffId,
        eventType: "commerce.order_return_received",
        subjectType: "order",
        subjectId: orderId,
        reason: input.reason,
        metadata: {
          returnId: inserted.id,
          items: input.items,
          consignmentRef: input.consignmentRef,
        },
      });
      return inserted;
    });
    return toReturn(row);
  }

  async inspectReturn(
    orderId: string,
    returnId: string,
    staffId: string,
    input: OrderReturnInspectionInput,
  ): Promise<OrderReturn> {
    const row = await this.database.db.transaction(async (transaction) => {
      const [existing] = await transaction
        .select()
        .from(orderReturn)
        .where(eq(orderReturn.id, returnId))
        .for("update")
        .limit(1);
      if (!existing || existing.orderId !== orderId) {
        throw new NotFoundException("Return not found.", {
          errorCode: "ORDER_RETURN_NOT_FOUND",
        });
      }
      if (existing.status !== "received") {
        throw new ConflictException(
          "This return was already inspected; record a new return for a new parcel.",
          { errorCode: "ORDER_RETURN_ALREADY_INSPECTED" },
        );
      }
      const [updated] = await transaction
        .update(orderReturn)
        .set({
          status: "inspected",
          outcome: input.outcome,
          conditionNote: input.conditionNote,
          inspectedBy: staffId,
          inspectedAt: new Date(),
        })
        .where(eq(orderReturn.id, returnId))
        .returning();
      if (!updated) throw new ConflictException("Return not inspected.");
      await this.audit.append(transaction, {
        actorType: "user",
        actorId: staffId,
        eventType: "commerce.order_return_inspected",
        subjectType: "order",
        subjectId: orderId,
        reason: input.conditionNote,
        metadata: { returnId, outcome: input.outcome },
      });
      return updated;
    });
    return toReturn(row);
  }
}
