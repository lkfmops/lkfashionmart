import { Logger } from "@nestjs/common";

/**
 * Transactional email for verification/reset (P2-11).
 *
 * No sender was configured before, so verification/reset could not be
 * turned on without locking people out. The sender activates only when
 * RESEND_API_KEY and EMAIL_FROM are set; until then auth emails are
 * logged as undeliverable and email verification is not required.
 * Owner setup: verify a sending domain with the provider, set both env
 * vars, test reset on a staff account, then set
 * AUTH_REQUIRE_EMAIL_VERIFICATION=true.
 */
export type EmailSenderConfig = {
  apiKey: string;
  from: string;
} | null;

export function emailSenderConfig(
  env: NodeJS.ProcessEnv = process.env,
): EmailSenderConfig {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

export function emailVerificationRequired(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (
    emailSenderConfig(env) !== null &&
    env.AUTH_REQUIRE_EMAIL_VERIFICATION === "true"
  );
}

const logger = new Logger("EmailSender");

export async function sendAuthEmail(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<boolean> {
  const config = emailSenderConfig();
  if (!config) {
    logger.warn(
      "Auth email not sent: RESEND_API_KEY/EMAIL_FROM not configured.",
      { subject: input.subject },
    );
    return false;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
    }),
  });
  if (!response.ok) {
    logger.error("Auth email provider rejected the message.", {
      status: response.status,
      subject: input.subject,
    });
    return false;
  }
  return true;
}
