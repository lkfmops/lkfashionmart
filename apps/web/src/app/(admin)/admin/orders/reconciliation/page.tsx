import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_LIST_PAGE_SIZE } from "@lkfashionmart/contracts";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { getDashboardExceptions } from "@/features/dashboard/dashboard-queries";
import { CodCollectionPanel } from "@/features/orders/cod-collection-panel";
import {
  getCodCollectionEventsForPage,
  getCodReconciliationForPage,
} from "@/features/orders/cod-collection-queries";
import { DeliveryIssuesManager } from "@/features/orders/delivery-issues-manager";
import {
  getPathaoManagementIssuesForPage,
  parsePathaoIssuesPageQuery,
  type PathaoIssuesPageSearchParams,
} from "@/features/orders/pathao-queries";

export const metadata: Metadata = {
  title: "Delivery issues",
  description:
    "Review unmatched and conflicting Pathao events and reconcile COD collections.",
};

export default async function DeliveryIssuesPage({
  searchParams,
}: {
  searchParams: Promise<PathaoIssuesPageSearchParams>;
}) {
  const query = parsePathaoIssuesPageQuery(await searchParams);
  const result = await getPathaoManagementIssuesForPage(query);
  if ("kind" in result) {
    const title =
      result.kind === "unauthenticated"
        ? "Sign in to continue"
        : result.kind === "forbidden"
          ? "Delivery issue access required"
          : "Delivery issues unavailable";
    return (
      <>
        <div>
          <AdminPageHeader
            title="Delivery issues"
            description="Review Pathao delivery exceptions."
          />
          <section
            className="mt-6 rounded-xl border border-border p-6"
            role="alert"
          >
            <h2 className="text-lg font-semibold">{title}</h2>
            <p className="mt-2 text-muted-foreground">
              {result.kind === "unauthenticated"
                ? "Sign in with an LK Fashion Mart staff account to review delivery exceptions."
                : result.kind === "forbidden"
                  ? "Your account cannot review delivery exceptions."
                  : "Delivery issues could not be loaded. Try again shortly."}
            </p>
            {result.kind !== "unauthenticated" && (
              <Link
                className="mt-4 inline-flex text-primary underline"
                href={issuesPageHref(query)}
              >
                Try again
              </Link>
            )}
          </section>
        </div>
      </>
    );
  }
  const exceptions = await getDashboardExceptions();
  const codCollection = await getCodCollectionEventsForPage();
  const reconciliation = await getCodReconciliationForPage();
  return (
    <>
      <DeliveryIssuesManager
        exceptions={exceptions}
        initialPage={result.value}
        query={query}
      />
      {"value" in codCollection ? (
        <CodCollectionPanel initialPage={codCollection.value} />
      ) : (
        <section
          aria-labelledby="cod-collection-heading"
          className="mt-10 grid gap-2"
        >
          <h2 className="text-lg font-semibold" id="cod-collection-heading">
            COD collection ledger
          </h2>
          <p className="text-sm text-muted-foreground" role="alert">
            {codCollection.kind === "forbidden"
              ? "Your account cannot review the COD collection ledger."
              : "The COD collection ledger could not be loaded. Try again shortly."}
          </p>
        </section>
      )}
      {"value" in reconciliation ? (
        <section
          aria-labelledby="cod-reconciliation-heading"
          className="mt-10 grid gap-3"
        >
          <h2 className="text-lg font-semibold" id="cod-reconciliation-heading">
            COD reconciliation exceptions ({reconciliation.value.exceptionCount}
            )
          </h2>
          <p className="text-sm text-muted-foreground">
            Derived from the ledger versus each order&apos;s collection record.
            Resolve by recording the missing ledger event or correcting the
            collection; nothing here changes money by itself.
          </p>
          {reconciliation.value.rows
            .filter((row) => row.exceptions.length > 0)
            .map((row) => (
              <div
                className="rounded-xl border border-border p-4 text-sm"
                key={row.orderId}
              >
                <p className="font-medium">
                  {row.orderReference} — due ৳{row.codAmountDueBdt}, order:{" "}
                  {row.orderCollectionStatus}
                  {row.orderCollectedAmountBdt !== null
                    ? ` ৳${row.orderCollectedAmountBdt}`
                    : ""}
                  , ledger stage: {row.ledgerStage ?? "none"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {row.exceptions.join(", ").replaceAll("_", " ")}
                </p>
              </div>
            ))}
          {reconciliation.value.exceptionCount === 0 ? (
            <p className="text-sm text-muted-foreground">
              No exceptions: ledger and orders agree.
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

function issuesPageHref(query: { limit: number; offset: number }): string {
  const params = new URLSearchParams();
  if (query.limit !== DEFAULT_LIST_PAGE_SIZE) {
    params.set("limit", String(query.limit));
  }
  if (query.offset > 0) params.set("offset", String(query.offset));
  const search = params.toString();
  return search
    ? `/admin/orders/reconciliation?${search}`
    : "/admin/orders/reconciliation";
}
