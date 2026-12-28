"use client";

import "client-only";
import {
  API_V1_BASE_PATH,
  ApiErrorResponseSchema,
  CodCollectionEventInputSchema,
  CodCollectionEventListSchema,
  CodCollectionEventRecordedSchema,
  type CodCollectionEventInput,
  type CodCollectionEventList,
  type CodCollectionEventListQuery,
  type CodCollectionEventRecorded,
} from "@lkfashionmart/contracts";

export class CodCollectionRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errorCode?: string,
  ) {
    super(message);
    this.name = "CodCollectionRequestError";
  }
}

export async function recordCodCollectionEvent(
  input: CodCollectionEventInput,
): Promise<CodCollectionEventRecorded> {
  const validatedInput = CodCollectionEventInputSchema.parse(input);
  const response = await fetch(
    `${API_V1_BASE_PATH}/orders/manage/cod-collection/events`,
    {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validatedInput),
    },
  );
  return readResponse(response, CodCollectionEventRecordedSchema);
}

export async function listCodCollectionEvents(
  query: CodCollectionEventListQuery,
): Promise<CodCollectionEventList> {
  const search = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  if (query.state) search.set("state", query.state);
  if (query.orderId) search.set("orderId", query.orderId);
  if (query.consignmentRef) search.set("consignmentRef", query.consignmentRef);
  const response = await fetch(
    `${API_V1_BASE_PATH}/orders/manage/cod-collection/events?${search}`,
    { cache: "no-store", credentials: "same-origin" },
  );
  return readResponse(response, CodCollectionEventListSchema);
}

async function readResponse<T>(
  response: Response,
  schema: {
    safeParse(value: unknown): { success: true; data: T } | { success: false };
  },
): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new CodCollectionRequestError(
      "The server returned an invalid COD collection response.",
      response.status,
    );
  }
  if (!response.ok) {
    const problem = ApiErrorResponseSchema.safeParse(body);
    const message = problem.success
      ? Array.isArray(problem.data.message)
        ? problem.data.message.join(" ")
        : problem.data.message
      : "The COD collection request could not be completed.";
    throw new CodCollectionRequestError(
      message,
      response.status,
      problem.success ? problem.data.errorCode : undefined,
    );
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new CodCollectionRequestError(
      "The server returned an invalid COD collection response.",
      response.status,
    );
  }
  return result.data;
}
