import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  DashboardOverviewSchema,
  type DashboardOverview,
  type DashboardRange,
} from "@lkfashionmart/contracts";
import { sql, type SQLWrapper } from "drizzle-orm";
import { DatabaseService } from "../platform/database/database.service.js";

const RANGE_DAYS: Record<DashboardRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

const READ_ONLY_SNAPSHOT = sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`;
const DHAKA_TODAY = sql`date_trunc('day', now() AT TIME ZONE 'Asia/Dhaka')::date`;

// One active booking per order. Preserve staff outcomes and inventory history.
const BOOKING = sql`LEFT JOIN delivery.pathao_booking AS booking
  ON booking.order_id = order_row.id AND booking.status = 'booked'`;
const PROGRESS = sql`CASE
  WHEN order_row.fulfillment_status IN ('awaiting_dispatch','dispatched') THEN
    CASE
      WHEN booking.tracking_progress IN ('pickup','in_transit','out_for_delivery') THEN 'dispatched'
      WHEN booking.tracking_progress = 'partial_delivery' THEN 'partially_delivered'
      WHEN booking.tracking_progress IN ('delivered','returning','returned','delivery_failed')
        THEN booking.tracking_progress
      ELSE order_row.fulfillment_status
    END
  ELSE order_row.fulfillment_status
END`;
const INCLUDED = sql`order_row.status <> 'cancelled'
  AND ${PROGRESS} NOT IN ('returned','returning','delivery_failed')`;

const ORDER_VALUE = sql`(
  order_row.cod_amount_due_bdt + order_row.advance_paid_bdt - COALESCE((
    SELECT sum(payment.amount_bdt)
    FROM orders.order_payment AS payment
    WHERE payment.order_id = order_row.id AND payment.kind = 'return_refund'
  ), 0)
)`;

export type DailyBriefing = {
  reportDate: string;
  asOf: string;
  ordersPlacedToday: number;
  awaitingPathaoBooking: number;
};

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(private readonly database: DatabaseService) {}

  async getOverview(range: DashboardRange): Promise<DashboardOverview> {
    const days = RANGE_DAYS[range];
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(READ_ONLY_SNAPSHOT);

      const summaryResult = await transaction.execute(sql`
          WITH settings AS (
            SELECT
              ${days}::integer AS days,
              ${DHAKA_TODAY} AS local_today
          ), bounds AS (
            SELECT
              local_today - (days - 1) AS from_date,
              local_today AS through_date,
              (local_today - (days - 1))::timestamp AT TIME ZONE 'Asia/Dhaka' AS start_at,
              (local_today + 1)::timestamp AT TIME ZONE 'Asia/Dhaka' AS end_at
            FROM settings
          ), period_orders AS MATERIALIZED (
            SELECT order_row.status, order_row.created_by_staff_id, ${INCLUDED} AS included, ${ORDER_VALUE} AS order_value_bdt
            FROM orders.order_header AS order_row
            ${BOOKING}
            CROSS JOIN bounds
            WHERE order_row.created_at >= bounds.start_at
              AND order_row.created_at < bounds.end_at
          ), collection_changes AS MATERIALIZED (
            SELECT event.occurred_at,
              ${codCollectionAmountChange(sql`event.metadata`)} AS amount_change
            FROM audit.event AS event
            CROSS JOIN bounds
            WHERE event.event_type = 'commerce.cod_collection_reconciled'
              AND event.subject_type = 'order'
              AND event.occurred_at >= bounds.start_at
              AND event.occurred_at < bounds.end_at
          ), period_summary AS (
            SELECT
              count(*) AS orders_placed,
              count(created_by_staff_id) AS staff_orders,
              count(*) FILTER (WHERE status = 'cancelled') AS cancelled_orders,
              COALESCE(sum(order_value_bdt)
                FILTER (WHERE included), 0) AS order_value_bdt
            FROM period_orders
          ), collection_summary AS (
            SELECT count(*) AS reconciliation_changes,
                   count(*) FILTER (WHERE amount_change IS NULL) AS invalid_reconciliation_changes,
                   COALESCE(sum(amount_change), 0) AS cod_reconciled_bdt
            FROM collection_changes
          ), payment_summary AS (
            SELECT
              COALESCE(sum(payment.amount_bdt)
                FILTER (WHERE payment.kind = 'advance'), 0) AS advance_received_bdt,
              COALESCE(sum(payment.amount_bdt)
                FILTER (WHERE payment.kind <> 'advance'), 0) AS refunded_bdt
            FROM orders.order_payment AS payment
            CROSS JOIN bounds
            WHERE payment.method <> 'exchange'
              AND payment.created_at >= bounds.start_at
              AND payment.created_at < bounds.end_at
          ), courier_collections AS (
            SELECT DISTINCT ON (event.booking_id)
              event.provider_collected_amount_bdt AS amount,
              COALESCE(event.provider_timestamp, event.received_at) AS collected_at
            FROM delivery.pathao_webhook_inbox AS event
            JOIN delivery.pathao_booking AS booking ON booking.id = event.booking_id
            WHERE event.processing_state = 'verified'
              AND booking.status = 'booked'
              AND event.event_name IN ('order.delivered', 'order.partial-delivery')
              AND event.provider_collected_amount_bdt IS NOT NULL
            ORDER BY event.booking_id, collected_at DESC, event.received_at DESC, event.id DESC
          ), operations_summary AS (
            SELECT
              count(*) FILTER (WHERE status IN ('pending', 'no_answer', 'on_hold')) AS awaiting_staff_action,
              count(*) FILTER (WHERE fulfillment_status = 'awaiting_dispatch') AS awaiting_dispatch,
              count(*) FILTER (WHERE fulfillment_status = 'dispatched') AS in_delivery,
              count(*) FILTER (WHERE stock_held AND fulfillment_status IN ('delivered','returned','partially_delivered')) AS held_after_outcome,
              count(*) FILTER (WHERE fulfillment_status = 'delivered') AS delivered,
              count(*) FILTER (WHERE fulfillment_status = 'returned') AS returned,
              count(*) FILTER (WHERE fulfillment_status IN ('partially_delivered', 'delivery_failed', 'returning')) AS delivery_outcome_orders,
              count(*) FILTER (WHERE collection_status = 'discrepancy') AS collection_discrepancies
            FROM (
              SELECT order_row.status, order_row.collection_status, ${PROGRESS} AS fulfillment_status,
                reservation.status = 'held' AS stock_held
              FROM orders.order_header AS order_row
              LEFT JOIN inventory.stock_reservation AS reservation ON reservation.id = order_row.reservation_id
              ${BOOKING}
            ) AS live_orders
          )
          SELECT
            bounds.from_date::text AS from_date,
            bounds.through_date::text AS through_date,
            (SELECT COALESCE(sum(amount), 0) FROM courier_collections
              WHERE collected_at >= bounds.start_at AND collected_at < bounds.end_at)::text AS pathao_collected_bdt,
            operations_summary.held_after_outcome::text AS held_after_outcome,
            period_summary.staff_orders::text AS staff_orders,
            operations_summary.delivered::text AS delivered,
            operations_summary.returned::text AS returned,
            period_summary.orders_placed::text AS orders_placed,
            period_summary.cancelled_orders::text AS cancelled_orders,
            period_summary.order_value_bdt::text AS order_value_bdt,
            payment_summary.advance_received_bdt::text AS advance_received_bdt,
            payment_summary.refunded_bdt::text AS refunded_bdt,
            collection_summary.cod_reconciled_bdt::text AS cod_reconciled_bdt,
            collection_summary.reconciliation_changes::text AS reconciliation_changes,
            collection_summary.invalid_reconciliation_changes::text AS invalid_reconciliation_changes,
            operations_summary.awaiting_staff_action::text AS awaiting_staff_action,
            operations_summary.awaiting_dispatch::text AS awaiting_dispatch,
            operations_summary.in_delivery::text AS in_delivery,
            operations_summary.delivery_outcome_orders::text AS delivery_outcome_orders,
            operations_summary.collection_discrepancies::text AS collection_discrepancies
          FROM bounds
          CROSS JOIN period_summary
          CROSS JOIN collection_summary
          CROSS JOIN payment_summary
          CROSS JOIN operations_summary
        `);
      const dailyResult = await transaction.execute(sql`
          WITH settings AS (
            SELECT
              ${days}::integer AS days,
              ${DHAKA_TODAY} AS local_today
          ), bounds AS (
            SELECT
              local_today - (days - 1) AS from_date,
              local_today AS through_date,
              (local_today - (days - 1))::timestamp AT TIME ZONE 'Asia/Dhaka' AS start_at,
              (local_today + 1)::timestamp AT TIME ZONE 'Asia/Dhaka' AS end_at
            FROM settings
          ), daily_orders AS (
            SELECT
              (order_row.created_at AT TIME ZONE 'Asia/Dhaka')::date AS activity_date,
              count(*) AS orders_placed,
              COALESCE(sum(${ORDER_VALUE})
                FILTER (WHERE ${INCLUDED}), 0) AS order_value_bdt
            FROM orders.order_header AS order_row
            ${BOOKING}
            CROSS JOIN bounds
            WHERE order_row.created_at >= bounds.start_at
              AND order_row.created_at < bounds.end_at
            GROUP BY 1
          ), daily_collections AS (
            SELECT
              (event.occurred_at AT TIME ZONE 'Asia/Dhaka')::date AS activity_date,
              sum(${codCollectionAmountChange(sql`event.metadata`)}) AS cod_reconciled_bdt
            FROM audit.event AS event
            CROSS JOIN bounds
            WHERE event.event_type = 'commerce.cod_collection_reconciled'
              AND event.subject_type = 'order'
              AND event.occurred_at >= bounds.start_at
              AND event.occurred_at < bounds.end_at
            GROUP BY 1
          )
          SELECT
            days.activity_date::date::text AS date,
            COALESCE(daily_orders.orders_placed, 0)::text AS orders_placed,
            COALESCE(daily_orders.order_value_bdt, 0)::text AS order_value_bdt,
            COALESCE(daily_collections.cod_reconciled_bdt, 0)::text AS cod_reconciled_bdt
          FROM bounds
          CROSS JOIN LATERAL generate_series(
            bounds.from_date::timestamp,
            bounds.through_date::timestamp,
            interval '1 day'
          ) AS days(activity_date)
          LEFT JOIN daily_orders ON daily_orders.activity_date = days.activity_date::date
          LEFT JOIN daily_collections ON daily_collections.activity_date = days.activity_date::date
          ORDER BY days.activity_date
        `);
      const productResult = await transaction.execute(sql`
          WITH bounds AS (
            SELECT
              (${DHAKA_TODAY}
                - (${days}::integer - 1))::timestamp AT TIME ZONE 'Asia/Dhaka' AS start_at,
              (${DHAKA_TODAY}
                + 1)::timestamp AT TIME ZONE 'Asia/Dhaka' AS end_at
          ), product_lines AS (
            SELECT
              line.variant_id,
              line.quantity,
              line.product_snapshot->>'productName' AS product_name,
              line.product_snapshot->>'color' AS color,
              line.product_snapshot->>'sizeLabel' AS size_label,
              row_number() OVER (
                PARTITION BY line.variant_id
                ORDER BY order_row.created_at DESC, order_row.id DESC, line.id DESC
              ) AS snapshot_rank
            FROM orders.order_line AS line
            JOIN orders.order_header AS order_row ON order_row.id = line.order_id
            ${BOOKING}
            CROSS JOIN bounds
            WHERE order_row.created_at >= bounds.start_at
              AND order_row.created_at < bounds.end_at
              AND ${INCLUDED}
          )
          SELECT
            max(product_name) FILTER (WHERE snapshot_rank = 1) AS product_name,
            max(color) FILTER (WHERE snapshot_rank = 1) AS color,
            max(size_label) FILTER (WHERE snapshot_rank = 1) AS size_label,
            sum(quantity)::text AS ordered_units
          FROM product_lines
          GROUP BY variant_id
          ORDER BY sum(quantity) DESC, product_name, color, size_label, variant_id
          LIMIT 5
        `);

      const summary = summaryResult.rows[0] as
        Record<string, unknown> | undefined;
      if (!summary) throw dashboardUnavailable();
      const invalidReconciliations = nonnegativeMetric(
        summary.invalid_reconciliation_changes,
      );
      if (invalidReconciliations > 0) {
        this.logger.error(
          `Dashboard metrics unavailable: ${invalidReconciliations} COD reconciliation record(s) have invalid amounts.`,
        );
        throw dashboardUnavailable();
      }
      let pathaoCollectedBdt: number;
      try {
        pathaoCollectedBdt = nonnegativeDecimalMetric(
          summary.pathao_collected_bdt,
        );
      } catch (error) {
        this.logger.error(
          "Dashboard metrics unavailable: the Pathao delivery total cannot be represented safely.",
        );
        throw error;
      }

      const result = {
        range,
        timezone: "Asia/Dhaka",
        from: String(summary.from_date),
        through: String(summary.through_date),
        summary: {
          pathaoCollectedBdt,
          staffOrders: nonnegativeMetric(summary.staff_orders),
          ordersPlaced: nonnegativeMetric(summary.orders_placed),
          cancelledOrders: nonnegativeMetric(summary.cancelled_orders),
          orderValueBdt: metricSignedAmount(summary.order_value_bdt),
          advanceReceivedBdt: metricSignedAmount(summary.advance_received_bdt),
          refundedBdt: nonnegativeMetric(summary.refunded_bdt),
          codReconciledBdt: metricSignedAmount(summary.cod_reconciled_bdt),
          reconciliationChanges: nonnegativeMetric(
            summary.reconciliation_changes,
          ),
        },
        operations: {
          heldAfterOutcome: nonnegativeMetric(summary.held_after_outcome),
          delivered: nonnegativeMetric(summary.delivered),
          returned: nonnegativeMetric(summary.returned),
          awaitingStaffAction: nonnegativeMetric(summary.awaiting_staff_action),
          awaitingDispatch: nonnegativeMetric(summary.awaiting_dispatch),
          inDelivery: nonnegativeMetric(summary.in_delivery),
          deliveryOutcomeOrders: nonnegativeMetric(
            summary.delivery_outcome_orders,
          ),
          collectionDiscrepancies: nonnegativeMetric(
            summary.collection_discrepancies,
          ),
        },
        daily: dailyResult.rows.map((row) => {
          const day = row as Record<string, unknown>;
          return {
            date: String(day.date),
            ordersPlaced: nonnegativeMetric(day.orders_placed),
            orderValueBdt: metricSignedAmount(day.order_value_bdt),
            codReconciledBdt: metricSignedAmount(day.cod_reconciled_bdt),
          };
        }),
        topProducts: productResult.rows.map((row) => {
          const product = row as Record<string, unknown>;
          return {
            productName:
              typeof product.product_name === "string" &&
              product.product_name.length > 0
                ? product.product_name
                : "Product",
            color: nullableString(product.color),
            sizeLabel: nullableString(product.size_label),
            orderedUnits: nonnegativeMetric(product.ordered_units),
          };
        }),
      };
      const parsed = DashboardOverviewSchema.safeParse(result);
      if (!parsed.success) {
        this.logger.error(
          "Dashboard metrics unavailable: the result failed financial or contract validation.",
        );
        throw dashboardUnavailable();
      }
      return parsed.data;
    });
  }

  async getDailyBriefing(): Promise<DailyBriefing> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(READ_ONLY_SNAPSHOT);
      const result = await transaction.execute(sql`
          SELECT
            to_char(now() AT TIME ZONE 'Asia/Dhaka', 'FMDD Mon YYYY') AS report_date,
            to_char(now() AT TIME ZONE 'Asia/Dhaka', 'FMHH12:MI AM') AS as_of,
            count(*)::text AS orders_placed_today,
            (count(*) FILTER (
              WHERE order_row.status = 'confirmed'
                AND order_row.fulfillment_status = 'awaiting_dispatch'
                AND NOT EXISTS (
                  SELECT 1
                  FROM orders.pathao_booking_claim AS claim
                  WHERE claim.order_id = order_row.id
                )
                AND NOT EXISTS (
                  SELECT 1
                  FROM delivery.pathao_booking AS booking
                  WHERE booking.order_id = order_row.id
                    AND booking.status <> 'cancelled'
                )
            ))::text AS awaiting_pathao_booking
          FROM orders.order_header AS order_row
          WHERE order_row.created_at >= ${DHAKA_TODAY}::timestamp AT TIME ZONE 'Asia/Dhaka'
            AND order_row.created_at <= now()
        `);
      const row = result.rows[0];
      if (!row) throw dashboardUnavailable();
      return {
        reportDate: String(row.report_date),
        asOf: String(row.as_of),
        ordersPlacedToday: nonnegativeMetric(row.orders_placed_today),
        awaitingPathaoBooking: nonnegativeMetric(row.awaiting_pathao_booking),
      };
    });
  }
}

function nonnegativeMetric(value: unknown): number {
  return safeMetricNumber(value, true);
}

function metricSignedAmount(value: unknown): number {
  return safeMetricNumber(value, false);
}

function safeMetricNumber(value: unknown, nonnegative: boolean): number {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || (nonnegative && amount < 0)) {
    throw dashboardUnavailable();
  }
  return amount;
}

// PostgreSQL sums numeric amounts exactly. Only convert values that survive a
// JSON number round trip and can be displayed without rounding.
function nonnegativeDecimalMetric(value: unknown): number {
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value)) {
    throw dashboardUnavailable();
  }
  const fractionalPart = (value.split(".")[1] ?? "").replace(/0+$/, "");
  const amount = Number(value);
  if (
    fractionalPart.length > 20 ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > Number.MAX_SAFE_INTEGER ||
    canonicalDecimal(value) !== canonicalDecimal(amount.toString())
  ) {
    throw dashboardUnavailable();
  }
  return amount;
}

function canonicalDecimal(value: string): string {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value);
  if (!match) return "invalid";
  const fraction = match[2] ?? "";
  const digits = `${match[1]}${fraction}`.replace(/^0+/, "");
  if (!digits) return "0";
  const significant = digits.replace(/0+$/, "");
  const exponent =
    Number(match[3] ?? 0) -
    fraction.length +
    digits.length -
    significant.length;
  return `${significant}e${exponent}`;
}

function codCollectionAmountChange(metadata: SQLWrapper) {
  return sql`
    CASE
      WHEN ${metadata}->>'collectedAmountBdt' ~ '^[0-9]+$'
        AND ${metadata} ? 'previousCollectedAmountBdt'
        AND (${metadata}->>'previousCollectedAmountBdt' IS NULL
          OR ${metadata}->>'previousCollectedAmountBdt' ~ '^[0-9]+$')
      THEN (${metadata}->>'collectedAmountBdt')::numeric
        - COALESCE((${metadata}->>'previousCollectedAmountBdt')::numeric, 0)
      ELSE NULL
    END
  `;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function dashboardUnavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException(
    "Dashboard metrics are temporarily unavailable.",
    { errorCode: "DASHBOARD_METRICS_UNAVAILABLE" },
  );
}
