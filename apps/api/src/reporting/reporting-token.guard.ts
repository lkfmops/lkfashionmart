import { createHash, timingSafeEqual } from "node:crypto";
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request } from "express";
import { recordAuditEvent } from "../platform/audit/audit.service.js";

/**
 * Read-only reporting access for machine clients (e.g. the operations
 * second-brain). The server only stores the SHA-256 hash of the service
 * token in REPORTING_SERVICE_TOKEN_SHA256; clients send the raw token as
 * `Authorization: Bearer <token>`. Rotate by replacing the hash.
 */
export function readReportingTokenHash(
  environment: NodeJS.ProcessEnv = process.env,
): Buffer | null {
  const value = environment.REPORTING_SERVICE_TOKEN_SHA256?.trim() ?? "";
  if (!/^[0-9a-f]{64}$/i.test(value)) return null;
  return Buffer.from(value, "hex");
}

export function reportingTokenMatches(
  presented: string,
  expectedHash: Buffer,
): boolean {
  const presentedHash = createHash("sha256").update(presented).digest();
  return (
    presentedHash.length === expectedHash.length &&
    timingSafeEqual(presentedHash, expectedHash)
  );
}

@Injectable()
export class ReportingTokenGuard implements CanActivate {
  private readonly logger = new Logger(ReportingTokenGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const expectedHash = readReportingTokenHash();
    const header = request.headers.authorization ?? "";
    const presented = header.startsWith("Bearer ")
      ? header.slice("Bearer ".length).trim()
      : "";
    const ok =
      expectedHash !== null &&
      presented.length >= 32 &&
      reportingTokenMatches(presented, expectedHash);
    void recordAuditEvent({
      actorType: "service",
      actorId: "reporting",
      eventType: ok
        ? "reporting.access_granted"
        : "reporting.access_denied",
      subjectType: "reporting_collection",
      subjectId: request.path,
      metadata: { method: request.method, path: request.path },
    }).catch((error: unknown) => {
      this.logger.warn(
        `Reporting audit log failed: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    });
    if (!ok) {
      throw new UnauthorizedException("Reporting access denied.", {
        errorCode: "REPORTING_UNAUTHORIZED",
      });
    }
    return true;
  }
}
