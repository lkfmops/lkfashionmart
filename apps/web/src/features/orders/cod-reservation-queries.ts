import "server-only";

import { headers } from "next/headers";
import {
  API_V1_BASE_PATH,
  CodReservationExceptionListSchema,
  type CodReservationExceptionList,
} from "@lkfashionmart/contracts";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";

/** Reservation expiry policy + exception list for the admin Orders page. */
export async function getCodReservationForPage(): Promise<CodReservationExceptionList | null> {
  try {
    const cookie = (await headers()).get("cookie");
    const response = await fetch(
      `${getApiInternalUrl()}${API_V1_BASE_PATH}/orders/manage/cod-reservation/exceptions`,
      {
        headers: cookie ? { cookie } : {},
        cache: "no-store",
      },
    );
    if (!response.ok) return null;
    const result = CodReservationExceptionListSchema.safeParse(
      await response.json(),
    );
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
