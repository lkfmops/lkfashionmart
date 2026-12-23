import "server-only";

import { cache } from "react";

import {
  PublicDeliveryTariffSchema,
  type PublicDeliveryTariff,
} from "@lkfashionmart/contracts";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";
import {
  DELIVERY_CACHE_TAG,
  PUBLIC_DATA_REVALIDATE_SECONDS,
} from "@/lib/public-data-cache";

/**
 * Active delivery tariff from the server (admin-managed, same source as
 * checkout quotes). Empty zones on any failure: pages/schema then state no
 * rate or timeframe instead of falling back to a hardcoded value.
 */
export const getPublicDeliveryTariff = cache(
  async (): Promise<PublicDeliveryTariff> => {
    try {
      const response = await fetch(`${getApiInternalUrl()}/api/v1/delivery`, {
        next: {
          revalidate: PUBLIC_DATA_REVALIDATE_SECONDS,
          tags: [DELIVERY_CACHE_TAG],
        },
      });
      if (!response.ok) return { zones: [] };
      const result = PublicDeliveryTariffSchema.safeParse(
        await response.json(),
      );
      return result.success ? result.data : { zones: [] };
    } catch {
      return { zones: [] };
    }
  },
);
