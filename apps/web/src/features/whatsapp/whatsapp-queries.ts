import "server-only";

import { headers } from "next/headers";
import {
  API_V1_BASE_PATH,
  WhatsAppConversationSchema,
  WhatsAppStatusSchema,
  type WhatsAppConversation,
  type WhatsAppStatus,
} from "@lkfashionmart/contracts";
import { z } from "zod";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";

export type WhatsAppInboxResult =
  | {
      status: WhatsAppStatus;
      conversations: WhatsAppConversation[];
      renderedAtIso: string;
    }
  | { kind: "unauthenticated" | "forbidden" | "unavailable" };

export async function getWhatsAppInbox(): Promise<WhatsAppInboxResult> {
  try {
    const cookie = (await headers()).get("cookie");
    const requestHeaders = new Headers();
    if (cookie) requestHeaders.set("cookie", cookie);
    const base = `${getApiInternalUrl()}${API_V1_BASE_PATH}/whatsapp/manage`;
    const [statusResponse, conversationsResponse] = await Promise.all([
      fetch(`${base}/status`, { headers: requestHeaders, cache: "no-store" }),
      fetch(`${base}/conversations`, {
        headers: requestHeaders,
        cache: "no-store",
      }),
    ]);
    if (statusResponse.status === 401 || conversationsResponse.status === 401) {
      return { kind: "unauthenticated" };
    }
    if (statusResponse.status === 403 || conversationsResponse.status === 403) {
      return { kind: "forbidden" };
    }
    if (!statusResponse.ok || !conversationsResponse.ok) {
      return { kind: "unavailable" };
    }
    const status = WhatsAppStatusSchema.safeParse(await statusResponse.json());
    const conversations = z
      .array(WhatsAppConversationSchema)
      .safeParse(await conversationsResponse.json());
    if (!status.success || !conversations.success) {
      return { kind: "unavailable" };
    }
    return {
      status: status.data,
      conversations: conversations.data,
      renderedAtIso: new Date().toISOString(),
    };
  } catch {
    return { kind: "unavailable" };
  }
}
