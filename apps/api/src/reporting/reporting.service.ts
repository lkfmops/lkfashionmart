import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  ReportingDailySummarySchema,
  ReportingOrdersSchema,
  ReportingProductsSchema,
  type ReportingDailySummary,
  type ReportingDailySummaryQuery,
  type ReportingOrders,
  type ReportingOrdersQuery,
  type ReportingProducts,
} from "@lkfashionmart/contracts";
import { sql } from "drizzle-orm";
import {
  BOOKING,
  INCLUDED,
  ORDER_VALUE,
  PROGRESS,
} from "../orders/order-progress.js";
import { calculateAcceptedAmounts } from "../orders/orders.service.js";
import { DatabaseService } from "../platform/database/database.service.js";

const READ_ONLY_SNAPSHOT = sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`;

function unavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException(
    "Reporting data is temporarily unavailable.",
    { errorCode: "REPORTING_UNAVAILABLE" },
  );
}

function num(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw unavailable();
  return parsed;
}

@Injectable()
export class ReportingService {
  private readonly logger = new Logger(ReportingService.name);

  constructor(private readonly database: DatabaseService) {}

  async getDailySummary(
    query: ReportingDailySummaryQuery,
  ): Promise<ReportingDailySummary> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(READ_ONLY_SNAPSHOT);
      const result = await transaction.execute(sql`
        WITH bounds AS (
          SELECT ${query.from}::date AS from_date,
                 ${query.to}::date AS through_date,
                 (${query.from}::date)::timestamp AT TIME ZONE 'Asia/Dhaka' AS start_at,
                 ((${query.to}::date) + 1)::timestamp AT TIME ZONE 'Asia/Dhaka' AS end_at
        ), daily AS (
          SELECT
            (order_row.created_at AT TIME ZONE 'Asia/Dhaka')::date AS activity_date,
            count(*)::text AS total_orders,
            count(*) FILTER (WHERE order_row.status = 'pending')::text AS pending,
            count(*) FILTER (WHERE order_row.status = 'no_answer')::text AS no_answer,
            count(*) FILTER (WHERE order_row.status = 'confirmed')::text AS confirmed,
            count(*) FILTER (WHERE order_row.status = 'on_hold')::text AS on_hold,
            count(*) FILTER (WHERE order_row.status = 'cancelled')::text AS cancelled,
            count(*) FILTER (WHERE order_row.channel = 'website')::text AS ch_website,
            count(*) FILTER (WHERE order_row.channel = 'whatsapp')::text AS ch_whatsapp,
            count(*) FILTER (WHERE order_row.channel = 'messenger')::text AS ch_messenger,
            count(*) FILTER (WHERE order_row.channel = 'phone')::text AS ch_phone,
            count(*) FILTER (WHERE order_row.channel = 'other')::text AS ch_other,
            count(*) FILTER (WHERE ${PROGRESS} = 'dispatched')::text AS dispatched,
            count(*) FILTER (WHERE ${PROGRESS} IN ('delivered','partially_delivered'))::text AS delivered,
            count(*) FILTER (WHERE ${PROGRESS} IN ('returned','returning'))::text AS returned,
            COALESCE(sum(${ORDER_VALUE}) FILTER (WHERE ${INCLUDED}), 0)::text AS gross_value,
            COALESCE(sum(${ORDER_VALUE}) FILTER (WHERE ${INCLUDED} AND order_row.confirmed_at IS NOT NULL), 0)::text AS confirmed_value,
            COALESCE(sum(${ORDER_VALUE}) FILTER (WHERE ${PROGRESS} IN ('delivered','partially_delivered')), 0)::text AS delivered_value,
            COALESCE(sum(order_row.total_bdt) FILTER (WHERE order_row.status = 'cancelled'), 0)::text AS cancelled_value,
            COALESCE(sum(order_row.delivery_amount_bdt) FILTER (WHERE ${INCLUDED}), 0)::text AS delivery_total,
            COALESCE(sum(order_row.manual_discount_bdt) FILTER (WHERE ${INCLUDED}), 0)::text AS discount_total,
            count(*) FILTER (WHERE ${INCLUDED})::text AS included_orders,
            count(*) FILTER (WHERE order_row.created_by_staff_id IS NULL)::text AS customer_orders,
            count(*) FILTER (WHERE order_row.created_by_staff_id IS NULL
              AND order_row.confirmed_at IS NOT NULL)::text AS customer_confirmed
          FROM orders.order_header AS order_row
          ${BOOKING}
          CROSS JOIN bounds
          WHERE order_row.created_at >= bounds.start_at
            AND order_row.created_at < bounds.end_at
          GROUP BY 1
        )
        SELECT days.activity_date::date::text AS date,
               daily.*
        FROM bounds
        CROSS JOIN LATERAL generate_series(
          bounds.from_date::timestamp, bounds.through_date::timestamp,
          interval '1 day') AS days(activity_date)
        LEFT JOIN daily ON daily.activity_date = days.activity_date::date
        ORDER BY days.activity_date
      `);
      // The saved discount is for the whole Order. Where the customer kept only
      // part of it, count only the discount they actually received.
      const partial = await transaction.execute(sql`
        SELECT (order_row.created_at AT TIME ZONE 'Asia/Dhaka')::date::text AS date,
               order_row.id, order_row.fulfillment_status,
               order_row.merchandise_gross_bdt, order_row.delivery_amount_bdt,
               order_row.manual_discount_bdt
        FROM orders.order_header AS order_row
        ${BOOKING}
        WHERE order_row.created_at >= (${query.from}::date)::timestamp AT TIME ZONE 'Asia/Dhaka'
          AND order_row.created_at < ((${query.to}::date) + 1)::timestamp AT TIME ZONE 'Asia/Dhaka'
          AND ${INCLUDED}
          AND order_row.manual_discount_bdt > 0
          AND (order_row.fulfillment_status IN ('partially_delivered','returned')
            OR EXISTS (
              SELECT 1 FROM orders.combo_group AS combo
              WHERE combo.order_id = order_row.id
                AND combo.delivery_outcome IN ('incomplete','declined')
            ))
      `);
      const unusedDiscounts = new Map<string, number>();
      for (const row of partial.rows as Record<string, unknown>[]) {
        const discount = num(row.manual_discount_bdt);
        const accepted = await calculateAcceptedAmounts(
          transaction,
          String(row.id),
          String(row.fulfillment_status),
          num(row.merchandise_gross_bdt),
          num(row.delivery_amount_bdt),
          discount,
        );
        const date = String(row.date);
        unusedDiscounts.set(
          date,
          (unusedDiscounts.get(date) ?? 0) + discount - accepted.discountBdt,
        );
      }
      const days = (result.rows as Record<string, unknown>[]).map((row) => {
        const total = num(row.total_orders ?? 0);
        const gross = num(row.gross_value ?? 0);
        const includedOrders = num(row.included_orders ?? 0);
        const customerOrders = num(row.customer_orders ?? 0);
        return {
          date: String(row.date),
          totalOrders: total,
          byStatus: {
            pending: num(row.pending ?? 0),
            noAnswer: num(row.no_answer ?? 0),
            confirmed: num(row.confirmed ?? 0),
            onHold: num(row.on_hold ?? 0),
            cancelled: num(row.cancelled ?? 0),
          },
          byChannel: {
            website: num(row.ch_website ?? 0),
            whatsapp: num(row.ch_whatsapp ?? 0),
            messenger: num(row.ch_messenger ?? 0),
            phone: num(row.ch_phone ?? 0),
            other: num(row.ch_other ?? 0),
          },
          dispatched: num(row.dispatched ?? 0),
          delivered: num(row.delivered ?? 0),
          returned: num(row.returned ?? 0),
          grossValueBdt: gross,
          confirmedValueBdt: num(row.confirmed_value ?? 0),
          deliveredValueBdt: num(row.delivered_value ?? 0),
          cancelledValueBdt: num(row.cancelled_value ?? 0),
          deliveryChargeTotalBdt: num(row.delivery_total ?? 0),
          discountTotalBdt:
            num(row.discount_total ?? 0) -
            (unusedDiscounts.get(String(row.date)) ?? 0),
          // Cancelled and returned Orders are in neither the value nor the count.
          averageOrderValueBdt:
            includedOrders > 0 ? gross / includedOrders : null,
          // Staff Orders start confirmed, so only customer Orders are measured.
          confirmationRate:
            customerOrders > 0
              ? num(row.customer_confirmed ?? 0) / customerOrders
              : null,
        };
      });
      const parsed = ReportingDailySummarySchema.safeParse({
        timezone: "Asia/Dhaka",
        from: query.from,
        to: query.to,
        days,
      });
      if (!parsed.success) {
        this.logger.error("Reporting daily summary failed validation.");
        throw unavailable();
      }
      return parsed.data;
    });
  }

  async listOrders(query: ReportingOrdersQuery): Promise<ReportingOrders> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(READ_ONLY_SNAPSHOT);
      const statusFilter = query.status
        ? sql`AND order_row.status = ${query.status}`
        : sql``;
      const channelFilter = query.channel
        ? sql`AND order_row.channel = ${query.channel}`
        : sql``;
      const result = await transaction.execute(sql`
        WITH bounds AS (
          SELECT (${query.from}::date)::timestamp AT TIME ZONE 'Asia/Dhaka' AS start_at,
                 ((${query.to}::date) + 1)::timestamp AT TIME ZONE 'Asia/Dhaka' AS end_at
        ), page AS (
          SELECT order_row.*, ${PROGRESS} AS progress,
                 GREATEST(order_row.updated_at, booking.updated_at) AS changed_at,
                 booking.tracking_progress AS pathao_status,
                 booking.consignment_id AS pathao_consignment_id,
                 count(*) OVER ()::text AS total_count
          FROM orders.order_header AS order_row
          ${BOOKING}
          CROSS JOIN bounds
          WHERE order_row.created_at >= bounds.start_at
            AND order_row.created_at < bounds.end_at
            ${statusFilter} ${channelFilter}
          -- Oldest first, so an Order arriving between pages only adds to the end.
          ORDER BY order_row.created_at, order_row.id
          LIMIT ${query.limit} OFFSET ${query.offset}
        )
        SELECT page.*,
          COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'productName', COALESCE(line.product_snapshot->>'productName', 'Product'),
              'sku', variant.sku,
              'color', line.product_snapshot->>'color',
              'sizeLabel', line.product_snapshot->>'sizeLabel',
              'quantity', line.quantity,
              'acceptedQuantity', line.accepted_quantity,
              'unitPriceBdt', line.unit_price_bdt,
              'grossAmountBdt', line.gross_amount_bdt
            ) ORDER BY line.id)
            FROM orders.order_line AS line
            LEFT JOIN catalog.product_variant AS variant
              ON variant.id = line.variant_id
            WHERE line.order_id = page.id
          ), '[]'::jsonb) AS items
        FROM page
        ORDER BY page.created_at, page.id
      `);
      const rows = result.rows as Record<string, unknown>[];
      const total = rows.length > 0 ? num(rows[0]!.total_count) : 0;
      const hasMore = query.offset + rows.length < total;
      const parsed = ReportingOrdersSchema.safeParse({
        timezone: "Asia/Dhaka",
        rows: rows.map((row) => ({
          reference: row.reference,
          createdAt: new Date(row.created_at as string).toISOString(),
          updatedAt: new Date(row.changed_at as string).toISOString(),
          confirmedAt: row.confirmed_at
            ? new Date(row.confirmed_at as string).toISOString()
            : null,
          cancelledAt: row.cancelled_at
            ? new Date(row.cancelled_at as string).toISOString()
            : null,
          status: row.status,
          fulfillmentStatus: row.progress,
          collectionStatus: row.collection_status,
          channel: row.channel,
          utmSource: row.utm_source,
          utmMedium: row.utm_medium,
          utmCampaign: row.utm_campaign,
          cancelReasonCode: row.cancellation_reason,
          holdReasonCode: row.hold_reason_code,
          items: row.items,
          merchandiseGrossBdt: num(row.merchandise_gross_bdt),
          manualDiscountBdt: num(row.manual_discount_bdt),
          deliveryAmountBdt: num(row.delivery_amount_bdt),
          totalBdt: num(row.total_bdt),
          codAmountDueBdt: num(row.cod_amount_due_bdt),
          advancePaidBdt: num(row.advance_paid_bdt),
          paymentMethod: "cod",
          pathaoStatus: row.pathao_status,
          pathaoConsignmentId: row.pathao_consignment_id,
        })),
        limit: query.limit,
        offset: query.offset,
        hasMore,
        nextOffset: hasMore ? query.offset + rows.length : null,
      });
      if (!parsed.success) {
        this.logger.error("Reporting orders failed validation.");
        throw unavailable();
      }
      return parsed.data;
    });
  }

  async listProducts(): Promise<ReportingProducts> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(READ_ONLY_SNAPSHOT);
      const result = await transaction.execute(sql`
        SELECT
          product.id AS product_id,
          product.name AS product_name,
          product.slug,
          product.product_type,
          product.is_published,
          variant.id AS variant_id,
          variant.sku,
          variant.color,
          variant.size_label,
          variant.price_bdt,
          variant.compare_at_price_bdt,
          variant.is_active,
          COALESCE(balance.quantity_on_hand, 0)::text AS quantity_on_hand,
          COALESCE(balance.quantity_reserved, 0)::text AS quantity_reserved,
          COALESCE(balance.quantity_on_hand - balance.quantity_reserved, 0)::text
            AS quantity_available
        FROM catalog.product_variant AS variant
        JOIN catalog.product AS product ON product.id = variant.product_id
        LEFT JOIN inventory.stock_balance AS balance
          ON balance.variant_id = variant.id
        ORDER BY product.name, variant.sku
      `);
      const parsed = ReportingProductsSchema.safeParse({
        rows: (result.rows as Record<string, unknown>[]).map((row) => ({
          productId: row.product_id,
          productName: row.product_name,
          slug: row.slug,
          productType: row.product_type,
          isPublished: row.is_published,
          variantId: row.variant_id,
          sku: row.sku,
          color: row.color,
          sizeLabel: row.size_label,
          priceBdt: row.price_bdt === null ? null : num(row.price_bdt),
          compareAtPriceBdt:
            row.compare_at_price_bdt === null
              ? null
              : num(row.compare_at_price_bdt),
          isActive: row.is_active,
          quantityOnHand: num(row.quantity_on_hand),
          quantityReserved: num(row.quantity_reserved),
          quantityAvailable: num(row.quantity_available),
        })),
      });
      if (!parsed.success) {
        this.logger.error("Reporting products failed validation.");
        throw unavailable();
      }
      return parsed.data;
    });
  }
}
