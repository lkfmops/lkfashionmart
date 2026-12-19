import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  readReportingTokenHash,
  reportingTokenMatches,
} from "./reporting-token.guard.js";

describe("reporting token guard helpers", () => {
  it("reads only a 64-char hex hash from the environment", () => {
    const hash = createHash("sha256").update("secret-token").digest("hex");
    expect(
      readReportingTokenHash({
        REPORTING_SERVICE_TOKEN_SHA256: hash,
      } as NodeJS.ProcessEnv)?.toString("hex"),
    ).toBe(hash);
    expect(
      readReportingTokenHash({
        REPORTING_SERVICE_TOKEN_SHA256: "not-a-hash",
      } as NodeJS.ProcessEnv),
    ).toBeNull();
    expect(readReportingTokenHash({} as NodeJS.ProcessEnv)).toBeNull();
  });

  it("matches only the token whose hash is configured", () => {
    const token = "a".repeat(48);
    const hash = createHash("sha256").update(token).digest();
    expect(reportingTokenMatches(token, hash)).toBe(true);
    expect(reportingTokenMatches("b".repeat(48), hash)).toBe(false);
  });
});
