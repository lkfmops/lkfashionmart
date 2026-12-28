"use client";

import "client-only";
import {
  API_V1_BASE_PATH,
  ReviewLinksSchema,
  ReviewRequestQueueSchema,
  ReviewSettingsSchema,
  ReviewTrackingLookupSchema,
  type ReviewLinks,
  type ReviewOrderSubmitInput,
  type ReviewRequestQueue,
  type ReviewSettings,
  type ReviewSettingsInput,
  type ReviewModerationInput,
  type ReviewSubmitInput,
} from "@lkfashionmart/contracts";
import {
  getApiErrorMessage,
  readApiErrorResponse,
} from "@/lib/api-error-response";

async function mutate(path: string, init: RequestInit): Promise<void> {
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
}

export function submitReview(
  token: string,
  input: ReviewSubmitInput,
): Promise<void> {
  return mutate(`/reviews/token/${encodeURIComponent(token)}`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function moderateReview(
  id: string,
  input: ReviewModerationInput,
): Promise<void> {
  return mutate(`/reviews/manage/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function replyToReview(id: string, reply: string): Promise<void> {
  return mutate(`/reviews/manage/${encodeURIComponent(id)}/reply`, {
    method: "PUT",
    body: JSON.stringify({ reply }),
  });
}

export async function fetchReviewLinks(orderId: string): Promise<ReviewLinks> {
  const response = await fetch(
    `${API_V1_BASE_PATH}/reviews/manage/orders/${encodeURIComponent(orderId)}/links`,
    { cache: "no-store", credentials: "same-origin" },
  );
  if (!response.ok) {
    const message = getApiErrorMessage(await readApiErrorResponse(response));
    throw new Error(message ?? "Review links are unavailable.");
  }
  const parsed = ReviewLinksSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("Review links are unavailable.");
  return parsed.data;
}

export function submitOrderReview(
  token: string,
  input: ReviewOrderSubmitInput,
): Promise<void> {
  return mutate(`/reviews/order-token/${encodeURIComponent(token)}`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchReviewQueue(
  state: string,
): Promise<ReviewRequestQueue> {
  const response = await fetch(
    `${API_V1_BASE_PATH}/reviews/manage/requests?state=${encodeURIComponent(state)}`,
    { cache: "no-store", credentials: "same-origin" },
  );
  if (!response.ok) throw new Error("Review queue is unavailable.");
  const parsed = ReviewRequestQueueSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("Review queue is unavailable.");
  return parsed.data;
}

export function markReviewRequestSent(orderId: string): Promise<void> {
  return mutate(
    `/reviews/manage/requests/${encodeURIComponent(orderId)}/mark-sent`,
    { method: "POST", body: JSON.stringify({ channel: "whatsapp" }) },
  );
}

export function optOutReviewRequest(orderId: string): Promise<void> {
  return mutate(
    `/reviews/manage/requests/${encodeURIComponent(orderId)}/opt-out`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function fetchReviewSettings(): Promise<ReviewSettings> {
  const response = await fetch(`${API_V1_BASE_PATH}/reviews/manage/settings`, {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.ok) throw new Error("Review settings are unavailable.");
  const parsed = ReviewSettingsSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("Review settings are unavailable.");
  return parsed.data;
}

export async function updateReviewSettings(
  input: ReviewSettingsInput,
): Promise<ReviewSettings> {
  const response = await fetch(`${API_V1_BASE_PATH}/reviews/manage/settings`, {
    method: "PUT",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const message = getApiErrorMessage(await readApiErrorResponse(response));
    throw new Error(message ?? "Review settings could not be saved.");
  }
  const parsed = ReviewSettingsSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("Review settings are unavailable.");
  return parsed.data;
}

export async function fetchTrackingReviewPath(
  reference: string,
  phone: string,
): Promise<string | null> {
  try {
    const response = await fetch(
      `${API_V1_BASE_PATH}/reviews/tracking/lookup`,
      {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, phone }),
      },
    );
    if (!response.ok) return null;
    const parsed = ReviewTrackingLookupSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.reviewPath : null;
  } catch {
    return null;
  }
}
