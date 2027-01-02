import "server-only";

import { headers } from "next/headers";
import {
  API_V1_BASE_PATH,
  CodCollectionEventListSchema,
  CodReconciliationListSchema,
  type CodCollectionEventList,
  type CodReconciliationList,
} from "@lkfashionmart/contracts";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";

export type StaffCodCollectionResult =
  | { value: CodCollectionEventList }
  | { kind: "unauthenticated" | "forbidden" | "unavailable" };

/** First page of the COD collection ledger for the reconciliation area. */
export async function getCodCollectionEventsForPage(): Promise<StaffCodCollectionResult> {
  try {
    const cookie = (await headers()).get("cookie");
    const response = await fetch(
      `${getApiInternalUrl()}${API_V1_BASE_PATH}/orders/manage/cod-collection/events`,
      {
        headers: cookie ? { cookie } : {},
        cache: "no-store",
      },
    );
    if (response.status === 401) return { kind: "unauthenticated" };
    if (response.status === 403) return { kind: "forbidden" };
    if (!response.ok) return { kind: "unavailable" };
    const result = CodCollectionEventListSchema.safeParse(
      await response.json(),
    );
    return result.success ? { value: result.data } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

/** Derived order-vs-ledger reconciliation exceptions (P1-14). */
export async function getCodReconciliationForPage(): Promise<
  { value: CodReconciliationList } | { kind: "unavailable" }
> {
  try {
    const cookie = (await headers()).get("cookie");
    const response = await fetch(
      `${getApiInternalUrl()}${API_V1_BASE_PATH}/orders/manage/cod-collection/events/reconciliation`,
      { headers: cookie ? { cookie } : {}, cache: "no-store" },
    );
    if (!response.ok) return { kind: "unavailable" };
    const result = CodReconciliationListSchema.safeParse(await response.json());
    return result.success ? { value: result.data } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}
