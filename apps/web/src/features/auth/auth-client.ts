import "client-only";

import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";

// Next.js rewrites /api/* to the NestJS API, so auth stays same-origin in the browser.
export const authClient = createAuthClient({ plugins: [twoFactorClient()] });
