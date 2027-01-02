import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { redisStorage } from "@better-auth/redis-storage";
import { Logger } from "@nestjs/common";
import { betterAuth, type Auth } from "better-auth";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import {
  emailSenderConfig,
  emailVerificationRequired,
  sendAuthEmail,
} from "./email-sender.js";
import { recordAuditEvent } from "../platform/audit/audit.service.js";
import { loadLocalEnvironment } from "../platform/config/local-environment.js";
import { getStorefrontOrigin } from "../platform/config/storefront-origin.js";
import { getDrizzleDatabase } from "../platform/database/database-client.js";
import { getRedisClient } from "../platform/redis/redis-client.js";
import { getCurrentRequestId } from "../platform/request-context.js";
import * as authSchema from "./auth-schema.js";
import { getClientIpOptions } from "./client-ip.js";

loadLocalEnvironment();

const secret = process.env.BETTER_AUTH_SECRET;
if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
  throw new Error("BETTER_AUTH_SECRET must contain at least 32 bytes.");
}

const configuredBaseURL =
  process.env.BETTER_AUTH_URL ??
  (process.env.NODE_ENV === "production" ? undefined : "http://localhost:3001");
const baseURL = configuredBaseURL
  ? normalizeBetterAuthBaseURL(configuredBaseURL)
  : undefined;
const clientURL = getStorefrontOrigin();

if (!baseURL) {
  throw new Error("BETTER_AUTH_URL must be configured in production.");
}

const redis = getRedisClient();
const logger = new Logger("BetterAuth");

const authenticationEvents = new Map([
  ["/sign-up/email", "auth.email_sign_up"],
  ["/sign-in/email", "auth.email_sign_in"],
  ["/sign-out", "auth.sign_out"],
]);

export const auth = betterAuth({
  appName: "LK Fashion Mart",
  baseURL,
  basePath: "/api/auth",
  secret,
  trustedOrigins: [clientURL],
  advanced: {
    ipAddress: getClientIpOptions(),
  },
  database: drizzleAdapter(getDrizzleDatabase(), {
    provider: "pg",
    schema: authSchema,
    schemaName: "identity",
    // Better Auth wraps multi-write flows such as sign-up (user + credential
    // account) in a transaction, but the Drizzle adapter only opens one when
    // this is enabled. Without it a failed second write leaves a half-created
    // user.
    transaction: true,
  }),
  secondaryStorage: redisStorage({
    client: redis,
    keyPrefix: process.env.BETTER_AUTH_REDIS_KEY_PREFIX ?? "better-auth:",
  }),
  session: {
    storeSessionInDatabase: true,
    // Shorter than the 7-day default (P2-11): 3-day sessions, refreshed
    // at most every 12 hours of activity.
    expiresIn: 60 * 60 * 24 * 3,
    updateAge: 60 * 60 * 12,
  },
  plugins: [
    // TOTP MFA (P2-11). Enrollment is opt-in per account from the admin
    // security panel; staff should enroll before the owner enforces it.
    twoFactor({ issuer: "LK Fashion Mart" }),
  ],
  emailVerification: {
    sendOnSignUp: emailSenderConfig() !== null,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail({
        to: user.email,
        subject: "Verify your LK Fashion Mart email",
        text: `Verify your email address: ${url}`,
      });
    },
  },
  rateLimit: {
    enabled: true,
    storage: "secondary-storage",
  },
  emailAndPassword: {
    enabled: true,
    // Only required once a sender is configured and the owner flips
    // AUTH_REQUIRE_EMAIL_VERIFICATION=true (no lockout before that).
    requireEmailVerification: emailVerificationRequired(),
    minPasswordLength: 10,
    maxPasswordLength: 128,
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail({
        to: user.email,
        subject: "Reset your LK Fashion Mart password",
        text: `Reset your password: ${url}`,
      });
    },
  },
  hooks: {
    after: createAuthMiddleware(async (context) => {
      const event = authenticationEvents.get(context.path);
      if (!event) return;

      const failed = isAPIError(context.context.returned);
      const actorId =
        context.context.newSession?.user.id ?? context.context.session?.user.id;
      const requestId = getCurrentRequestId();
      const fields = {
        event,
        outcome: failed ? "failure" : "success",
        ...(actorId ? { userId: actorId } : {}),
        ...(requestId ? { requestId } : {}),
      };

      if (failed) {
        logger.warn("Authentication request failed", fields);
      } else {
        logger.log("Authentication request succeeded", fields);
      }

      try {
        await recordAuditEvent({
          actorType: actorId ? "user" : "anonymous",
          ...(actorId ? { actorId } : {}),
          eventType: event,
          subjectType: "auth_route",
          subjectId: context.path,
          metadata: { outcome: failed ? "failure" : "success" },
        });
      } catch (error) {
        logger.error("Authentication audit write failed", {
          event,
          error: error instanceof Error ? error.name : "unknown error",
        });
      }
    }),
  },
}) as unknown as Auth;

function normalizeBetterAuthBaseURL(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("BETTER_AUTH_URL must be an absolute HTTP(S) URL.");
  }

  const path = parsed.pathname.replace(/\/+$/, "");
  if (
    !["", "/api/auth"].includes(path) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error(
      "BETTER_AUTH_URL must be an origin, optionally followed by /api/auth.",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("BETTER_AUTH_URL must use HTTP or HTTPS.");
  }
  if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") {
    throw new Error("BETTER_AUTH_URL must use HTTPS in production.");
  }

  // The explicit Better Auth basePath owns the route. Strip the legacy path
  // form from BETTER_AUTH_URL so the mount path has one source of truth.
  return parsed.origin;
}
