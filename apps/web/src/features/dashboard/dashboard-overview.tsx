import Link from "next/link";
import {
  dashboardNetRecordedPaymentsBdt,
  type DashboardOverview,
  type DashboardRange,
} from "@lkfashionmart/contracts";
import { BadgeCheck, Banknote, ClipboardList, ShoppingBag } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatBdtPrice } from "@/lib/currency";
import { DashboardActivityChart } from "./dashboard-activity-chart";
import { MetricCard } from "./dashboard-metric-card";

const RANGE_OPTIONS: { value: DashboardRange; label: string }[] = [
  { value: "90d", label: "Last 90 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "7d", label: "Last 7 days" },
];

const count = new Intl.NumberFormat("en-BD", { maximumFractionDigits: 0 });
const courierAmount = new Intl.NumberFormat("en-BD", {
  currency: "BDT",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 0,
  maximumFractionDigits: 20,
  style: "currency",
});
const dateLabel = new Intl.DateTimeFormat("en-BD", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Dhaka",
});

export function DashboardOverviewView({
  overview,
  range,
}: {
  overview: DashboardOverview;
  range: DashboardRange;
}) {
  const { codReconciledBdt, advanceReceivedBdt, refundedBdt } =
    overview.summary;
  const { staffOrders, cancelledOrders } = overview.summary;
  const netRecordedPayments = dashboardNetRecordedPaymentsBdt(overview.summary);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        description={`Reporting period: ${formatPeriod(overview.from, overview.through)} (Bangladesh time). Live queues show all orders.`}
        actions={
          <Link
            className="inline-flex min-h-9 items-center rounded-md text-sm text-primary hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-foreground"
            href="/admin/orders"
          >
            Review orders
          </Link>
        }
        title="Overview"
      />

      <section
        aria-label="Business summary"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          detail={`${count.format(staffOrders)} staff-created · ${count.format(cancelledOrders)} cancelled`}
          icon={ShoppingBag}
          title="Orders placed"
          value={count.format(overview.summary.ordersPlaced)}
        />
        <MetricCard
          help="Current value of orders placed in the period, after return refunds. Excludes cancellations, failed deliveries, returns and parcels on their way back. Partial orders use the saved amount. This is not money received."
          icon={Banknote}
          detail={`Pathao delivery amounts reported: ${courierAmount.format(overview.summary.pathaoCollectedBdt)}. Missing amounts are excluded; settlement unverified.`}
          title="Order value"
          value={<CurrencyValue value={overview.summary.orderValueBdt} />}
        />
        <MetricCard
          detail={[
            `COD ${formatBdtPrice({ amountBdt: codReconciledBdt })}`,
            `Advance ${formatBdtPrice({ amountBdt: advanceReceivedBdt })}`,
            ...(refundedBdt > 0
              ? [`Refunded ${formatBdtPrice({ amountBdt: refundedBdt })}`]
              : []),
          ].join(" · ")}
          help="COD reconciliation changes, plus currently retained advance records, less currently retained refunds. Deleting a payment record changes its original period. Exchange credits are excluded. Pathao reports are separate and may overlap."
          icon={BadgeCheck}
          title="Net recorded payments"
          value={
            netRecordedPayments === null ? (
              "Unavailable"
            ) : (
              <CurrencyValue value={netRecordedPayments} />
            )
          }
        />
        <MetricCard
          detail="Current queue · all orders"
          icon={ClipboardList}
          title="Needs action"
          value={count.format(overview.operations.awaitingStaffAction)}
        />
      </section>

      <Card>
        <CardHeader className="gap-4 lg:flex lg:items-start lg:justify-between">
          <div className="grid gap-1">
            <CardTitle>Orders placed</CardTitle>
            <CardDescription>
              {formatPeriod(overview.from, overview.through)}
            </CardDescription>
          </div>
          <nav
            aria-label="Reporting period"
            className="inline-flex w-fit overflow-hidden rounded-lg border border-input"
          >
            {RANGE_OPTIONS.map((option, index) => (
              <Link
                aria-label={option.label}
                aria-current={range === option.value ? "page" : undefined}
                className={`border-r border-input px-3 py-2 text-sm last:border-r-0 hover:bg-muted focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${range === option.value ? "bg-muted font-medium text-foreground" : "text-muted-foreground"}`}
                href={`/admin?range=${option.value}`}
                key={option.value}
              >
                <span className="hidden sm:inline">{option.label}</span>
                <span className="sm:hidden">
                  {index === 0 ? "90d" : option.value}
                </span>
              </Link>
            ))}
          </nav>
        </CardHeader>
        <CardContent>
          <DashboardActivityChart data={overview.daily} />
        </CardContent>
      </Card>

      <section
        aria-label="Order operations and top products"
        className="grid gap-4 xl:grid-cols-2"
      >
        <Card>
          <CardHeader>
            <CardTitle>Live operations</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Queue</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <OperationRow
                  label="Awaiting dispatch"
                  value={overview.operations.awaitingDispatch}
                />
                <OperationRow
                  label="In delivery"
                  value={overview.operations.inDelivery}
                />
                <OperationRow
                  label="Delivered"
                  value={overview.operations.delivered}
                />
                <OperationRow
                  label="Returned"
                  value={overview.operations.returned}
                />
                <OperationRow
                  label="Partial, failed, or returning"
                  value={overview.operations.deliveryOutcomeOrders}
                />
                <OperationRow
                  label="Stock still held after delivery or return"
                  value={overview.operations.heldAfterOutcome}
                />
                <OperationRow
                  label="COD discrepancies"
                  href="/admin/orders?collectionStatus=discrepancy"
                  value={overview.operations.collectionDiscrepancies}
                />
                <AgeingRow
                  href="/admin/orders/reconciliation"
                  label="Held stock reservations by age"
                  buckets={overview.operations.heldStockAge}
                />
                <AgeingRow
                  href="/admin/orders/reconciliation"
                  label="COD discrepancies by age"
                  buckets={overview.operations.collectionAgeing.discrepancy}
                />
                <AgeingRow
                  href="/admin/orders/reconciliation"
                  label="Delivered, COD uncollected by age"
                  buckets={
                    overview.operations.collectionAgeing.uncollectedDelivered
                  }
                />
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top products</CardTitle>
            <CardDescription>
              Each row is a variant, even when names match. Excludes cancelled,
              failed, returning and returned orders. Ordered quantities may
              differ from partial deliveries.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {overview.topProducts.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">
                No eligible products in this period.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Variant</TableHead>
                    <TableHead className="text-right">Ordered units</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.topProducts.map((product, index) => (
                    <TableRow
                      key={`${product.productName}:${product.color}:${product.sizeLabel}:${index}`}
                    >
                      <TableCell className="font-medium">
                        {product.productName}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {[product.color, product.sizeLabel]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {count.format(product.orderedUnits)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function AgeingRow({
  label,
  buckets,
  href,
}: {
  label: string;
  buckets: { under24h: number; from24To48h: number; over48h: number };
  href: string;
}) {
  return (
    <TableRow>
      <TableCell>
        <Link className="underline underline-offset-4" href={href}>
          {label}
        </Link>
        <span className="block text-xs text-muted-foreground">
          0–24h · 24–48h · over 48h
        </span>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {count.format(buckets.under24h)} · {count.format(buckets.from24To48h)} ·{" "}
        {count.format(buckets.over48h)}
      </TableCell>
    </TableRow>
  );
}

function CurrencyValue({ value }: { value: number }) {
  return formatBdtPrice({ amountBdt: value });
}

function OperationRow({
  label,
  value,
  href,
}: {
  label: string;
  value: number;
  href?: string;
}) {
  return (
    <TableRow>
      <TableCell>
        {href ? (
          <Link className="underline underline-offset-4" href={href}>
            {label}
          </Link>
        ) : (
          label
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {count.format(value)}
      </TableCell>
    </TableRow>
  );
}

function formatDate(value: string, includeYear = false): string {
  if (!value) return "";
  const formatter = includeYear
    ? new Intl.DateTimeFormat("en-BD", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Dhaka",
      })
    : dateLabel;
  return formatter.format(new Date(`${value}T12:00:00+06:00`));
}

function formatPeriod(from: string, through: string): string {
  const includeYear = from.slice(0, 4) !== through.slice(0, 4);
  return `${formatDate(from, includeYear)}–${formatDate(through, includeYear)}`;
}
