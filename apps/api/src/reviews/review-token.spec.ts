import { describe, expect, it } from "vitest";
import { createReviewToken, parseReviewToken } from "./review-token.js";

const lineId = "123e4567-e89b-42d3-a456-426614174000";

describe("review token", () => {
  it("round-trips the order line id", () => {
    process.env.BETTER_AUTH_SECRET = "test-secret-for-review-token-spec";
    const token = createReviewToken(lineId, 1_000);
    expect(parseReviewToken(token, 2_000)).toBe(lineId);
  });

  it("rejects tampered and expired tokens", () => {
    process.env.BETTER_AUTH_SECRET = "test-secret-for-review-token-spec";
    const token = createReviewToken(lineId, 1_000);
    expect(parseReviewToken(`${token}x`, 2_000)).toBeNull();
    expect(
      parseReviewToken(token, 1_000 + 91 * 24 * 60 * 60 * 1000),
    ).toBeNull();
    expect(parseReviewToken("not-a-token", 2_000)).toBeNull();
  });
});
