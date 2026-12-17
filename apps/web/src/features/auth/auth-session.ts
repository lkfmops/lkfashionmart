import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import type { authClient } from "@/features/auth/auth-client";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";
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

// Production Nginx overwrites X-Real-IP with the connecting client's address,
// and the API reads it for Better Auth and API rate limits. Server-side calls
// must pass it on, or every visitor's SSR request shares one rate-limit bucket.
const CLIENT_IP_HEADER = "x-real-ip";

async function getSessionRequestHeaders(): Promise<HeadersInit | null> {
  const incoming = await headers();
  const cookie = incoming.get("cookie");
  if (!cookie) return null;

  const clientIp = incoming.get(CLIENT_IP_HEADER);
  return clientIp ? { cookie, [CLIENT_IP_HEADER]: clientIp } : { cookie };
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
