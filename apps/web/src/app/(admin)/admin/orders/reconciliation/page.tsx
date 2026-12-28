import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_LIST_PAGE_SIZE } from "@lkfashionmart/contracts";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { getDashboardExceptions } from "@/features/dashboard/dashboard-queries";
import { CodCollectionPanel } from "@/features/orders/cod-collection-panel";
import { getCodCollectionEventsForPage } from "@/features/orders/cod-collection-queries";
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
