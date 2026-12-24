"use client";

import "client-only";
import {
  API_V1_BASE_PATH,
  WhatsAppConversationSchema,
  WhatsAppMessageSchema,
  WhatsAppStatusSchema,
  type WhatsAppConversation,
  type WhatsAppMessage,
  type WhatsAppStatus,
} from "@lkfashionmart/contracts";
import { z } from "zod";
import {
  getApiErrorMessage,
  readApiErrorResponse,
} from "@/lib/api-error-response";

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${API_V1_BASE_PATH}${path}`, {
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!response.ok) {
    const message = getApiErrorMessage(await readApiErrorResponse(response));
    throw new Error(message ?? "Something went wrong. Please try again.");
  }
  return response.json();
}

export async function fetchWhatsAppStatus(): Promise<WhatsAppStatus> {
  return WhatsAppStatusSchema.parse(await request("/whatsapp/manage/status"));
}

export async function fetchConversations(): Promise<WhatsAppConversation[]> {
  return z
    .array(WhatsAppConversationSchema)
    .parse(await request("/whatsapp/manage/conversations"));
}

export async function fetchMessages(
  conversationId: string,
): Promise<WhatsAppMessage[]> {
  return z
    .array(WhatsAppMessageSchema)
    .parse(
      await request(
        `/whatsapp/manage/conversations/${encodeURIComponent(conversationId)}/messages`,
      ),
    );
}

export async function sendWhatsAppText(
  conversationId: string,
  body: string,
): Promise<void> {
  await request(
    `/whatsapp/manage/conversations/${encodeURIComponent(conversationId)}/messages`,
    { method: "POST", body: JSON.stringify({ body }) },
  );
}

export async function setAiPaused(
  conversationId: string,
  paused: boolean,
): Promise<void> {
  await request(
    `/whatsapp/manage/conversations/${encodeURIComponent(conversationId)}/ai-pause`,
    { method: "PUT", body: JSON.stringify({ paused, hours: 24 }) },
  );
}

export async function completeEmbeddedSignup(input: {
  code: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber?: string;
}): Promise<void> {
  await request("/whatsapp/manage/embedded-signup/complete", {
    method: "POST",
    body: JSON.stringify({ ...input, isCoexistence: true }),
  });
}
