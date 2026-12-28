import { createHmac, timingSafeEqual } from "node:crypto";

// Signed, expiring review links: the token carries only the order line id
// and an expiry, HMAC-signed with the existing auth secret. No token table,
// nothing to leak from the database, and one review per line is enforced
// by the unique index on product_review.order_line_id.
const TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function secret(): string {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value) throw new Error("BETTER_AUTH_SECRET is unavailable.");
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret())
    .update(`lkfashionmart/product-review/v1:${payload}`)
    .digest("base64url");
}

export function createReviewToken(
  orderLineId: string,
  now = Date.now(),
): string {
  const payload = `${orderLineId}.${now + TOKEN_TTL_MS}`;
  return `${Buffer.from(payload).toString("base64url")}.${sign(payload)}`;
}

export function parseReviewToken(
  token: string,
  now = Date.now(),
): string | null {
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra !== undefined) return null;
  let payload: string;
  try {
    payload = Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const expected = sign(payload);
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return null;
  }
  const [orderLineId, expiry, rest] = payload.split(".");
  if (!orderLineId || !expiry || rest !== undefined) return null;
  if (!/^[0-9a-f-]{36}$/i.test(orderLineId)) return null;
  const expiresAt = Number(expiry);
  if (!Number.isFinite(expiresAt) || expiresAt < now) return null;
  return orderLineId;
}

function signOrder(payload: string): string {
  return createHmac("sha256", secret())
    .update(`lkfashionmart/product-review-order/v2:${payload}`)
    .digest("base64url");
}

/** One review link per order, covering every eligible subject. */
export function createOrderReviewToken(
  orderId: string,
  now = Date.now(),
): string {
  const payload = `${orderId}.${now + TOKEN_TTL_MS}`;
  return `${Buffer.from(payload).toString("base64url")}.${signOrder(payload)}`;
}

export function parseOrderReviewToken(
  token: string,
  now = Date.now(),
): string | null {
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra !== undefined) return null;
  let payload: string;
  try {
    payload = Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const expected = signOrder(payload);
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return null;
  }
  const [orderId, expiry, rest] = payload.split(".");
  if (!orderId || !expiry || rest !== undefined) return null;
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const expiresAt = Number(expiry);
  if (!Number.isFinite(expiresAt) || expiresAt < now) return null;
  return orderId;
}
