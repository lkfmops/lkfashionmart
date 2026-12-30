import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import type { authClient } from "@/features/auth/auth-client";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";
import { getClientIpHeaders } from "@/lib/client-ip-headers";
import {
  API_V1_BASE_PATH,
  EffectiveAccessSchema,
  type EffectiveAccess,
} from "@lkfashionmart/contracts";

/**
 * Whether an account may open the admin area at all. Every signed-in account
 * can read its own access; anything beyond that is a staff permission. Each
 * admin page and API route still checks the specific permission it needs.
 */
export function hasAdminAccess(access: EffectiveAccess): boolean {
  return access.permissions.some(
    (permission) => permission !== "access.read_self",
  );
}

export type InitialSession = typeof authClient.$Infer.Session | null;

async function getSessionRequestHeaders(): Promise<HeadersInit | null> {
  const cookie = (await headers()).get("cookie");
  return cookie ? { cookie, ...(await getClientIpHeaders()) } : null;
}

export async function getInitialSession(): Promise<InitialSession> {
  const requestHeaders = await getSessionRequestHeaders();
  if (!requestHeaders) return null;

  try {
    const response = await fetch(
      `${getApiInternalUrl()}/api/auth/get-session`,
      {
        headers: requestHeaders,
        cache: "no-store",
      },
    );

    if (!response.ok) return null;
    return (await response.json()) as InitialSession;
  } catch {
    return null;
  }
}

export const getInitialAccess = cache(
  async (): Promise<EffectiveAccess | null> => {
    const requestHeaders = await getSessionRequestHeaders();
    if (!requestHeaders) return null;

    try {
      const response = await fetch(
        `${getApiInternalUrl()}${API_V1_BASE_PATH}/access/me`,
        {
          headers: requestHeaders,
          cache: "no-store",
        },
      );

      if (!response.ok) return null;
      const access = EffectiveAccessSchema.safeParse(await response.json());
      return access.success ? access.data : null;
    } catch {
      return null;
    }
  },
);
