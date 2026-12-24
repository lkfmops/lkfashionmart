"use client";

import "client-only";
import {
  API_V1_BASE_PATH,
  ReviewLinksSchema,
  type ReviewLinks,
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
