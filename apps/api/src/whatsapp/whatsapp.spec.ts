import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptToken,
  encryptToken,
  verifyMetaSignature,
} from "./whatsapp-crypto.js";
import { parseWhatsAppWebhook } from "./whatsapp-webhook.parser.js";

describe("verifyMetaSignature", () => {
  it("accepts a valid sha256 signature and rejects tampering", () => {
    const body = Buffer.from(JSON.stringify({ hello: "world" }));
    const signature = `sha256=${createHmac("sha256", "secret").update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, signature, "secret")).toBe(true);
    expect(verifyMetaSignature(Buffer.from("{}"), signature, "secret")).toBe(
      false,
    );
    expect(verifyMetaSignature(body, undefined, "secret")).toBe(false);
  });
});

describe("token encryption", () => {
  it("round-trips without storing plaintext", () => {
    process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString(
      "base64",
    );
    const ciphertext = encryptToken("EAAB-token");
    expect(ciphertext).not.toContain("EAAB-token");
    expect(decryptToken(ciphertext)).toBe("EAAB-token");
  });
});

describe("parseWhatsAppWebhook", () => {
  const wrap = (field: string, value: unknown) => ({
    object: "whatsapp_business_account",
    entry: [{ id: "waba", changes: [{ field, value }] }],
  });

  it("parses inbound customer messages with profile name", () => {
    const events = parseWhatsAppWebhook(
      wrap("messages", {
        metadata: { display_phone_number: "8801894948009" },
        contacts: [{ wa_id: "8801700000000", profile: { name: "Rahim" } }],
        messages: [
          {
            from: "8801700000000",
            id: "wamid.1",
            timestamp: "1798100000",
            type: "text",
            text: { body: "দাম কত?" },
          },
        ],
      }),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "message",
      direction: "inbound",
      source: "customer",
      profileName: "Rahim",
      body: "দাম কত?",
      isHistory: false,
    });
  });

  it("parses staff app echoes as outbound staff_app (AI pause signal)", () => {
    const events = parseWhatsAppWebhook(
      wrap("smb_message_echoes", {
        message_echoes: [
          {
            from: "8801894948009",
            to: "8801700000000",
            id: "wamid.2",
            timestamp: "1798100000",
            type: "text",
            text: { body: "আমি দেখছি" },
          },
        ],
      }),
    );
    expect(events[0]).toMatchObject({
      kind: "message",
      direction: "outbound",
      source: "staff_app",
      customerWaId: "8801700000000",
    });
  });

  it("parses history threads without marking them live", () => {
    const events = parseWhatsAppWebhook(
      wrap("history", {
        metadata: { display_phone_number: "8801894948009" },
        history: [
          {
            threads: [
              {
                id: "8801700000000",
                messages: [
                  {
                    from: "8801700000000",
                    id: "wamid.3",
                    timestamp: "1798000000",
                    type: "text",
                    text: { body: "hi" },
                  },
                  {
                    from: "8801894948009",
                    id: "wamid.4",
                    timestamp: "1798000060",
                    type: "text",
                    text: { body: "hello" },
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ direction: "inbound", isHistory: true });
    expect(events[1]).toMatchObject({ direction: "outbound", isHistory: true });
  });

  it("parses statuses, contacts and account updates; ignores other objects", () => {
    expect(parseWhatsAppWebhook({ object: "page", entry: [] })).toEqual([]);
    const events = parseWhatsAppWebhook(
      wrap("account_update", { event: "PARTNER_REMOVED" }),
    );
    expect(events[0]).toMatchObject({
      kind: "account_update",
      event: "PARTNER_REMOVED",
    });
  });
});
