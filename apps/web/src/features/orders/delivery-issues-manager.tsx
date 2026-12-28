"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardCheck, Eye } from "lucide-react";
import type {
  DashboardException,
  DashboardExceptionKind,
  DashboardExceptions,
  PathaoManagementIssue,
  PathaoManagementIssues,
  PathaoManagementIssuesQuery,
  PathaoWebhookResolutionInput,
} from "@lkfashionmart/contracts";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenuItem,
  DropdownMenuLinkItem,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  AdminDataTable,
  createDataTableColumnHelper,
} from "@/components/admin/admin-data-table";
import { formatBdtPrice } from "@/lib/currency";
import { formatDateTime } from "@/lib/date-time";
import { PathaoClientError, resolvePathaoWebhookIssue } from "./pathao-client";
import { humanize } from "./orders-format";

const columnHelper = createDataTableColumnHelper<PathaoManagementIssue>();

export function DeliveryIssuesManager({
  initialPage,
  query,
  exceptions,
}: {
  initialPage: PathaoManagementIssues;
  query: PathaoManagementIssuesQuery;
  exceptions: DashboardExceptions | null;
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedIssue, setSelectedIssue] =
    useState<PathaoManagementIssue | null>(null);

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.display({
          id: "event",
          header: "Event",
          cell: ({ row }) => (
            <div className="grid gap-1">
              <span className="font-medium">
                {humanize(row.original.event)}
              </span>
              <Badge
                className="w-fit"
                variant={
                  row.original.status === "unmatched"
                    ? "outline"
                    : "destructive"
                }
              >
                {row.original.status === "unmatched"
                  ? "Unmatched"
                  : "Needs review"}
              </Badge>
            </div>
          ),
        }),
        columnHelper.display({
          id: "order",
          header: "Order",
          cell: ({ row }) =>
            row.original.orderId ? (
              <Link
                className="font-medium hover:underline"
                href={`/admin/orders/${row.original.orderId}`}
                prefetch={false}
              >
                {row.original.orderReference ?? "Review order"}
              </Link>
            ) : (
              <span className="text-muted-foreground">No matching order</span>
            ),
        }),
        columnHelper.display({
          id: "shipment",
          header: "Shipment",
          cell: ({ row }) => (
            <div className="grid gap-1">
              <span>{row.original.consignmentId ?? "—"}</span>
              {row.original.merchantOrderId &&
                row.original.merchantOrderId !==
                  row.original.orderReference && (
                  <span className="text-xs text-muted-foreground">
                    Merchant ref {row.original.merchantOrderId}
                  </span>
                )}
            </div>
          ),
        }),
        columnHelper.display({
          id: "providerStatus",
          header: "Provider status",
          cell: ({ row }) => (
            <div className="grid gap-1">
              <span>{row.original.providerStatus ?? "—"}</span>
              {row.original.errorCode && (
                <span className="text-xs text-muted-foreground">
                  {row.original.errorCode}
                </span>
              )}
            </div>
          ),
        }),
        columnHelper.accessor("occurredAt", {
          header: "Received",
          cell: ({ getValue }) => formatDateTime(getValue()),
        }),
      ]),
    [],
  );

  return (
    <>
      <div>
        <AdminPageHeader
          title="Delivery issues"
          description="Review Pathao delivery exceptions."
        />
        <p className="mt-4 text-sm text-muted-foreground">
          Last Pathao webhook received:{" "}
          {initialPage.health.lastWebhookReceivedAt
            ? formatDateTime(initialPage.health.lastWebhookReceivedAt)
            : "never"}
          {" · "}
          {initialPage.health.staleBookingCount} stale shipment
          {initialPage.health.staleBookingCount === 1 ? "" : "s"} awaiting
          reconciliation
          {initialPage.health.oldestStaleBookingUpdatedAt
            ? ` (oldest update ${formatDateTime(initialPage.health.oldestStaleBookingUpdatedAt)})`
            : ""}
          .
        </p>
        <ExceptionQueue exceptions={exceptions} />
        <section
          aria-label="Webhook exceptions"
          className="mt-6"
          id="webhook-exceptions"
        >
          <AdminDataTable
            ariaLabel="Webhook exceptions"
            columns={columns}
            data={initialPage.issues}
            rowActions={(issue) => {
              const canReview =
                issue.orderId && issue.status === "reconciliation_required";
              if (!issue.orderId && !canReview) return null;

              return (
                <>
                  {issue.orderId && (
                    <DropdownMenuLinkItem
                      closeOnClick
                      href={`/admin/orders/${issue.orderId}`}
                    >
                      <Eye aria-hidden="true" className="size-4" />
                      View order
                    </DropdownMenuLinkItem>
                  )}
                  {canReview && (
                    <DropdownMenuItem
                      onClick={() => {
                        setActionError(null);
                        setSelectedIssue(issue);
                      }}
                    >
                      <ClipboardCheck aria-hidden="true" className="size-4" />
                      Review event
                    </DropdownMenuItem>
                  )}
                </>
              );
            }}
            emptyMessage="No webhook exceptions need attention."
            itemName="webhook exceptions"
            onRefresh={() => {
              setActionError(null);
              router.refresh();
            }}
            isRefreshing={refreshing}
            page={initialPage}
            pathname="/admin/orders/reconciliation"
            query={query}
            searchPlaceholder={null}
          />
        </section>
      </div>
      <Sheet
        open={selectedIssue !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedIssue(null);
        }}
      >
        {selectedIssue && (
          <SheetContent
            className="w-full overflow-hidden p-0 sm:max-w-md"
            side="right"
          >
            <SheetHeader className="border-b border-border px-6 py-5 pr-14">
              <SheetTitle className="text-xl font-semibold">
                Review delivery event
              </SheetTitle>
              <SheetDescription>
                {humanize(selectedIssue.event)}
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-4 overflow-y-auto px-6 py-5">
              {actionError && (
                <p className="text-sm text-destructive" role="alert">
                  {actionError}
                </p>
              )}
              <WebhookResolutionActions
                key={selectedIssue.id}
                disabled={refreshing}
                issue={selectedIssue}
                onError={setActionError}
                onResolved={() => {
                  setActionError(null);
                  setSelectedIssue(null);
                  startTransition(() => router.refresh());
                }}
              />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

function WebhookResolutionActions({
  issue,
  disabled,
  onResolved,
  onError,
}: {
  issue: PathaoManagementIssue;
  disabled: boolean;
  onResolved: () => void;
  onError: (error: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [verified, setVerified] = useState(false);
  const [pending, setPending] = useState(false);
  const commandIds = useRef(
    new Map<string, { fingerprint: string; id: string }>(),
  );

  async function resolve(action: "recheck" | "acknowledge_no_change") {
    const input: PathaoWebhookResolutionInput =
      action === "recheck"
        ? { action, reason }
        : { action, reason, verifiedInPathaoPanel: true };
    if (action === "acknowledge_no_change" && !verified) return;
    const fingerprint = JSON.stringify(input);
    let command = commandIds.current.get(action);
    if (command?.fingerprint !== fingerprint) {
      command = { fingerprint, id: crypto.randomUUID() };
      commandIds.current.set(action, command);
    }
    setPending(true);
    try {
      await resolvePathaoWebhookIssue(issue.id, input, command.id);
      onResolved();
    } catch (error) {
      onError(
        error instanceof PathaoClientError || error instanceof Error
          ? error.message
          : "The Pathao event could not be resolved.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-w-64 space-y-3 text-left">
      <label className="grid gap-2 text-sm font-medium">
        Operator note
        <Textarea
          maxLength={500}
          minLength={3}
          placeholder="Record what you checked in Pathao."
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={disabled || pending || reason.trim().length < 3}
          size="sm"
          type="button"
          variant="outline"
          onClick={() => void resolve("recheck")}
        >
          {pending ? "Saving…" : "Recheck"}
        </Button>
        <label className="flex items-center gap-2 text-xs">
          <Checkbox
            checked={verified}
            onCheckedChange={(checked) => setVerified(checked === true)}
          />
          Verified in Pathao
        </label>
        <Button
          disabled={
            disabled || pending || !verified || reason.trim().length < 3
          }
          size="sm"
          type="button"
          variant="outline"
          onClick={() => void resolve("acknowledge_no_change")}
        >
          Acknowledge
        </Button>
      </div>
    </div>
  );
}

const EXCEPTION_LABELS: Record<DashboardExceptionKind, string> = {
  pathao_issue: "Pathao issue",
  order_hold: "Order hold",
  courier_hold: "Courier hold",
  returning: "Returning",
  stuck_dispatch: "Stuck dispatch",
  held_after_outcome: "Held stock",
  collection_discrepancy: "COD discrepancy",
  uncollected_delivered: "COD uncollected",
};

const EXCEPTION_ACTIONS: Record<DashboardExceptionKind, string> = {
  pathao_issue: "Review event",
  order_hold: "Review hold",
  courier_hold: "Check courier hold",
  returning: "Track return",
  stuck_dispatch: "Dispatch or book",
  held_after_outcome: "Review stock",
  collection_discrepancy: "Reconcile COD",
  uncollected_delivered: "Record collection",
};

function formatAge(ageHours: number): string {
  if (ageHours < 24) return `${ageHours}h`;
  const days = Math.floor(ageHours / 24);
  const hours = ageHours % 24;
  return hours ? `${days}d ${hours}h` : `${days}d`;
}

/**
 * Unified read-only exception / NDR queue, oldest first. Rows are derived
 * from existing records; each exit action opens the order (or the webhook
 * review below) where staff already resolve that state.
 */
function ExceptionQueue({
  exceptions,
}: {
  exceptions: DashboardExceptions | null;
}) {
  if (!exceptions) {
    return (
      <section aria-label="Exception queue" className="mt-6">
        <h2 className="text-lg font-semibold">Exception queue</h2>
        <p className="mt-2 text-sm text-muted-foreground" role="alert">
          The unified exception queue could not be loaded. Webhook exceptions
          below are unaffected.
        </p>
      </section>
    );
  }
  const total = Object.values(exceptions.counts).reduce(
    (sum, value) => sum + value,
    0,
  );
  return (
    <section aria-label="Exception queue" className="mt-6">
      <h2 className="text-lg font-semibold">Exception queue</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {total} live exception{total === 1 ? "" : "s"} across Pathao issues,
        holds, returns, stuck dispatch, held stock and COD collection, oldest
        first.
        {exceptions.truncated
          ? ` Showing the oldest ${exceptions.items.length}.`
          : ""}
      </p>
      {exceptions.items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          No exceptions need attention.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
          {exceptions.items.map((item) => (
            <ExceptionRow item={item} key={item.id} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ExceptionRow({ item }: { item: DashboardException }) {
  const href = item.orderId
    ? `/admin/orders/${item.orderId}`
    : "#webhook-exceptions";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
      <Badge variant={item.ageHours >= 48 ? "destructive" : "outline"}>
        {EXCEPTION_LABELS[item.kind]}
      </Badge>
      <span className="font-medium">
        {item.orderReference ?? item.consignmentId ?? "No matching order"}
      </span>
      <span className="text-muted-foreground">{item.detail}</span>
      {item.codAmountDueBdt !== null &&
        (item.kind === "collection_discrepancy" ||
          item.kind === "uncollected_delivered") && (
          <span className="text-muted-foreground">
            Due {formatBdtPrice({ amountBdt: item.codAmountDueBdt })}
            {item.collectedAmountBdt !== null
              ? ` · recorded ${formatBdtPrice({ amountBdt: item.collectedAmountBdt })}`
              : ""}
          </span>
        )}
      <span className="text-muted-foreground">
        {formatAge(item.ageHours)} · since {formatDateTime(item.sinceAt)}
      </span>
      <Link
        className="ml-auto font-medium text-primary underline underline-offset-4"
        href={href}
        prefetch={false}
      >
        {EXCEPTION_ACTIONS[item.kind]}
      </Link>
    </li>
  );
}
