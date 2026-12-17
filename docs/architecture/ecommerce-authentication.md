# LK Fashion Mart Authentication Plan

**Decision:** use Better Auth's email-and-password authentication through its documented NestJS integration. This file is the maintained auth decision and implementation reference for the [roadmap](ecommerce-implementation-roadmap.md).

## Launch scope

- Sign up and sign in with email and password only.
- Do not require email verification, OTP, or another verification step to create an account or sign in.
- Keep Better Auth's normal password hashing. Set a low-friction minimum of 8 characters and the documented maximum of 128; do not add character-composition rules.
- Use Better Auth's required `name`, `email`, and `password` sign-up fields. Name is profile data, not an authentication factor.

## NestJS integration

Keep the feature under `apps/api/src/auth/` using Nest's module structure. Create one Better Auth instance with the PostgreSQL Drizzle adapter and import the community-maintained `@thallesp/nestjs-better-auth` module. The adapter owns the `/api/auth/*` endpoints and global auth guard; do not create duplicate Nest auth controllers.

Follow the integration's Express setup: disable Nest's built-in body parser and configure the adapter's bounded JSON and URL-encoded parsers. Mark the existing root, health, and readiness routes anonymous with `@AllowAnonymous()`. Keep the API's exact CORS origin and Better Auth `trustedOrigins` aligned with `CLIENT_URL`.

Configure `BETTER_AUTH_SECRET` from a high-entropy environment secret, `BETTER_AUTH_URL` to the API origin, and `emailAndPassword.enabled: true` with `requireEmailVerification: false`, `minPasswordLength: 8`, and `maxPasswordLength: 128`.

## Web client

Use Better Auth's React client in `apps/web/src/features/auth/auth-client.ts`. The Next.js rewrite in `apps/web/next.config.ts` forwards browser requests from `/api/*` to NestJS, keeping auth requests and session cookies same-origin. The account route in `apps/web/src/app/account/page.tsx` forwards the incoming cookie to Better Auth's `get-session` endpoint through the session helper in `apps/web/src/features/auth/auth-session.ts`; the client calls `hydrateSession` as recommended for SSR. Because NestJS owns the Better Auth instance, Next.js calls its HTTP endpoint instead of importing the server instance or opening another database connection. The account UI in `apps/web/src/features/auth/auth-panel.tsx` provides email/password sign-up, sign-in, session display, and sign-out; it does not add phone, OTP, or email-verification steps.

## Rate limiting

Use Better Auth's built-in limiter, explicitly enabled in every environment. Keep its documented general default of 100 requests per 10 seconds and its built-in `/sign-in/email` limit of 3 requests per 10 seconds; do not replace these with custom auth limits. Store rate-limit counters through Better Auth's `secondary-storage` using the official `@better-auth/redis-storage` adapter and `ioredis`; do not add a parallel custom auth limiter. Since Better Auth uses secondary storage for sessions by default when configured, explicitly set `session.storeSessionInDatabase: true` to keep the PostgreSQL session record as well. Redis is required for readiness and auth requests fail closed when its rate-limit storage operations fail. Show the `X-Retry-After` duration returned by Better Auth when the client receives `429`.

`BETTER_AUTH_URL` is the API origin. The configured `basePath` (`/api/auth`) is the single owner of the auth route path. The parser accepts the exact `/api/auth` suffix for compatibility, strips it, and rejects other paths, credentials, queries, and fragments. Production auth URLs must use HTTPS. `CLIENT_URL` is validated as one exact storefront origin before it is added to `trustedOrigins`.

Better Auth uses the request IP for limiter keys, and the API throttler uses the same source. In production, set exactly one of `BETTER_AUTH_IP_ADDRESS_HEADER` or `BETTER_AUTH_TRUSTED_PROXIES`, following Better Auth's two documented setups: use the header option when the ingress _overwrites_ a client-address header, and the proxy list only when proxies _append_ to `X-Forwarded-For` (Better Auth skips listed addresses inside that header; it never checks the socket address). The production path is Nginx → Next.js (`172.29.40.10`) → API on the private Docker network. Nginx overwrites `X-Real-IP` with `$remote_addr`, the Next.js rewrite forwards it unchanged, and `render-config.sh` sets `BETTER_AUTH_IP_ADDRESS_HEADER=x-real-ip`. Server-side Next.js calls (`auth-session.ts`) forward the incoming `X-Real-IP` with the cookie so SSR session checks are limited per visitor rather than sharing one bucket. Keep the API unreachable except through the storefront, and keep Nginx overwriting the header. If the ingress changes, configure its header or exact proxy IPs before rollout. Do not trust arbitrary `X-Forwarded-For` values.

## Documented defaults and open decisions

These follow Better Auth's documented defaults on purpose. Change them only as a product decision:

- Sessions last 7 days and refresh after 1 day of use (`expiresIn`, `updateAge`); `freshAge` is 1 day. This applies to staff and customers alike.
- With `requireEmailVerification: false` and the default `autoSignIn`, sign-up answers 422 for an email that already exists. Better Auth's enumeration-safe response needs verification or `autoSignIn: false`; the launch scope keeps one-step sign-up instead.
- Password reset is not enabled because the project has no transactional email sender yet. When one is added, configure `sendResetPassword` (without awaiting the send) and `revokeSessionsOnPasswordReset: true`; adapter transactions are already on.
- `user.deleteUser` is not enabled; account deletion requests are handled manually.
- The cart-cookie signing key and audit-cursor key are derived from `BETTER_AUTH_SECRET`. A move to Better Auth's versioned `secrets` rotation must keep those derivations stable.

## PostgreSQL and migrations

Use the Better Auth Drizzle adapter with the existing PostgreSQL/Drizzle connection and keep auth-owned tables in the `identity` PostgreSQL schema. Set the adapter's `transaction: true`: Better Auth wraps multi-write flows such as sign-up (user plus credential account) in a transaction, but the Drizzle adapter only opens one when this is enabled. Runtime PostgreSQL connections explicitly require certificate verification in production; `POSTGRES_SSL_CA_FILE` supplies a provider CA bundle when it is absent from the system trust store. Local Compose remains plaintext. The schema is in `apps/api/src/auth/auth-schema.ts`; Drizzle Kit is configured in `apps/api/drizzle.config.ts`. Generate and review the migration with Drizzle Kit. Do not use Better Auth's direct database migration command with the Drizzle adapter, and do not apply the complete proposed e-commerce schema as a single migration.

Better Auth owns its core `user`, `session`, `account`, and `verification` tables. Keep commerce identity extensions and authorization tables out of the first auth migration unless an implemented feature requires them. Email verification remains disabled as a sign-up/sign-in gate; the verification table is part of Better Auth's core schema and can support its other token workflows.

## Implementation and checks

The Better Auth configuration, Nest module, local environment settings, PostgreSQL schema/migrations, and web account screen are implemented. Auth outcomes are written to the audit table without storing submitted credentials or email addresses. The API E2E suite exercises real PostgreSQL and Redis, email/password sessions, HTTP sign-in/sign-out, rate limits, audit writes, catalog access, and protected PBAC routes. Tests create disposable databases and isolated Redis keys; see [the authorization guide](../backend/security/02-authorization.md) for the role matrix, bootstrap command, and security cases. Customer access is the default, and role grants are resolved independently of Better Auth's session payload. Privileged role changes are reauthorized transactionally and audited. Customer registration remains password-only without OTP or email verification. Before production, also verify the trusted proxy list and network boundary, that only the configured frontend origin is trusted, parser limits apply, and credentials/secrets never appear in logs.

References: [Better Auth installation](https://better-auth.com/docs/installation), [email and password](https://better-auth.com/docs/authentication/email-password), [client](https://better-auth.com/docs/concepts/client), [server API](https://better-auth.com/docs/concepts/api), [users and accounts](https://better-auth.com/docs/concepts/users-accounts), [rate limiting](https://better-auth.com/docs/concepts/rate-limit), [session management](https://better-auth.com/docs/concepts/session-management), [cookies](https://better-auth.com/docs/concepts/cookies), [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle), [NestJS integration](https://better-auth.com/docs/integrations/nestjs), and [NestJS modules](https://docs.nestjs.com/modules).
