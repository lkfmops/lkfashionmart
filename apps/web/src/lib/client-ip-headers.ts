import "server-only";

import { headers } from "next/headers";

const CLIENT_IP_HEADER = "x-real-ip";

/**
 * The visitor's address, for server-side calls to the API. Production Nginx
 * overwrites X-Real-IP with the connecting client's address, and the API keys
 * its rate limits on it. Without it every visitor's server-rendered pages share
 * one rate-limit bucket.
 *
 * Do not add it to a fetch that Next.js caches: it would cache per visitor.
 */
export async function getClientIpHeaders(): Promise<Record<string, string>> {
  const clientIp = (await headers()).get(CLIENT_IP_HEADER);
  return clientIp ? { [CLIENT_IP_HEADER]: clientIp } : {};
}
