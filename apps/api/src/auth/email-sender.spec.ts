import { describe, expect, it } from "vitest";
import {
  emailSenderConfig,
  emailVerificationRequired,
} from "./email-sender.js";

describe("auth email sender gating", () => {
  it("inactive until both env vars are set", () => {
    expect(emailSenderConfig({})).toBeNull();
    expect(emailSenderConfig({ RESEND_API_KEY: "k" })).toBeNull();
    expect(
      emailSenderConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "a@b.c" }),
    ).toEqual({ apiKey: "k", from: "a@b.c" });
  });
  it("verification required only with sender + explicit flag", () => {
    const base = { RESEND_API_KEY: "k", EMAIL_FROM: "a@b.c" };
    expect(emailVerificationRequired(base)).toBe(false);
    expect(
      emailVerificationRequired({
        ...base,
        AUTH_REQUIRE_EMAIL_VERIFICATION: "true",
      }),
    ).toBe(true);
    expect(
      emailVerificationRequired({ AUTH_REQUIRE_EMAIL_VERIFICATION: "true" }),
    ).toBe(false);
  });
});
