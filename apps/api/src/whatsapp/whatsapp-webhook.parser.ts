// Normalizes Meta WhatsApp webhook payloads, including the coexistence-only
// fields (smb_message_echoes, history, smb_app_state_sync, account_update).
// Sync/history/echo payloads are NOT customer activity: callers must not
// fire automations or unread bumps for them.

export type NormalizedMessage = {
  kind: "message";
  customerWaId: string;
  customerBsuid?: string;
  profileName?: string;
  wamid?: string;
  direction: "inbound" | "outbound";
  source: "customer" | "staff_app";
  type: string;
  body?: string;
  sentAt: Date;
  isHistory: boolean;
  raw: Record<string, unknown>;
};

export type NormalizedEvent =
  | NormalizedMessage
  | {
      kind: "status";
      wamid: string;
      status: string;
      raw: Record<string, unknown>;
    }
  | {
      kind: "contact";
      customerWaId: string;
      customerBsuid?: string;
      profileName?: string;
      action?: string;
      raw: Record<string, unknown>;
    }
  | { kind: "account_update"; event: string; raw: Record<string, unknown> }
  | {
      kind: "template_status";
      name: string;
      language: string;
      status: string;
      raw: Record<string, unknown>;
    }
  | { kind: "ignored"; field: string; raw: Record<string, unknown> };

type Json = Record<string, unknown>;

const asRecord = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];
const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value : undefined;

function messageBody(message: Json): string | undefined {
  const type = asString(message.type) ?? "text";
  const part = asRecord(message[type]);
  return (
    asString(part.body) ??
    asString(part.caption) ??
    asString(asRecord(message.text).body) ??
    asString(asRecord(message.button).text) ??
    asString(asRecord(asRecord(message.interactive).button_reply).title) ??
    asString(asRecord(asRecord(message.interactive).list_reply).title)
  );
}

function toDate(timestamp: unknown): Date {
  const seconds = Number(timestamp);
  return Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000)
    : new Date();
}

function normalizeMessage(
  message: Json,
  opts: {
    customerWaId: string;
    customerBsuid?: string;
    profileName?: string;
    direction: "inbound" | "outbound";
    source: "customer" | "staff_app";
    isHistory: boolean;
  },
): NormalizedMessage {
  return {
    kind: "message",
    customerWaId: opts.customerWaId,
    customerBsuid: opts.customerBsuid,
    profileName: opts.profileName,
    wamid: asString(message.id),
    direction: opts.direction,
    source: opts.source,
    type: asString(message.type) ?? "text",
    body: messageBody(message),
    sentAt: toDate(message.timestamp),
    isHistory: opts.isHistory,
    raw: message,
  };
}

export function parseWhatsAppWebhook(payload: unknown): NormalizedEvent[] {
  const root = asRecord(payload);
  if (root.object !== "whatsapp_business_account") return [];
  const events: NormalizedEvent[] = [];

  for (const entryValue of asArray(root.entry)) {
    const entry = asRecord(entryValue);
    for (const changeValue of asArray(entry.changes)) {
      const change = asRecord(changeValue);
      const field = asString(change.field) ?? "unknown";
      const value = asRecord(change.value);
      const metadata = asRecord(value.metadata);
      const displayPhone = asString(metadata.display_phone_number)?.replace(
        /\D/g,
        "",
      );
      const contacts = new Map<string, { name?: string; bsuid?: string }>();
      for (const contactValue of asArray(value.contacts)) {
        const contact = asRecord(contactValue);
        const waId = asString(contact.wa_id);
        if (waId) {
          contacts.set(waId, {
            name: asString(asRecord(contact.profile).name),
            bsuid: asString(contact.user_id),
          });
        }
      }

      if (field === "messages") {
        for (const messageValue of asArray(value.messages)) {
          const message = asRecord(messageValue);
          const from = asString(message.from);
          if (!from) continue;
          events.push(
            normalizeMessage(message, {
              customerWaId: from,
              customerBsuid:
                asString(message.from_user_id) ?? contacts.get(from)?.bsuid,
              profileName: contacts.get(from)?.name,
              direction: "inbound",
              source: "customer",
              isHistory: false,
            }),
          );
        }
        for (const statusValue of asArray(value.statuses)) {
          const status = asRecord(statusValue);
          const wamid = asString(status.id);
          const state = asString(status.status);
          if (wamid && state) {
            events.push({ kind: "status", wamid, status: state, raw: status });
          }
        }
      } else if (field === "smb_message_echoes") {
        // Staff replied from the WhatsApp Business app: outbound, and the
        // signal to pause AI for that conversation.
        for (const echoValue of asArray(value.message_echoes)) {
          const echo = asRecord(echoValue);
          const to = asString(echo.to);
          if (!to) continue;
          events.push(
            normalizeMessage(echo, {
              customerWaId: to,
              customerBsuid: asString(echo.to_user_id),
              direction: "outbound",
              source: "staff_app",
              isHistory: false,
            }),
          );
        }
      } else if (field === "history") {
        for (const historyValue of asArray(value.history)) {
          const history = asRecord(historyValue);
          for (const threadValue of asArray(history.threads)) {
            const thread = asRecord(threadValue);
            const customerWaId = asString(thread.id);
            if (!customerWaId) continue;
            for (const messageValue of asArray(thread.messages)) {
              const message = asRecord(messageValue);
              const from = asString(message.from)?.replace(/\D/g, "");
              const outbound = !!displayPhone && from === displayPhone;
              events.push(
                normalizeMessage(message, {
                  customerWaId,
                  direction: outbound ? "outbound" : "inbound",
                  source: outbound ? "staff_app" : "customer",
                  isHistory: true,
                }),
              );
            }
          }
        }
      } else if (field === "smb_app_state_sync") {
        for (const syncValue of asArray(value.state_sync)) {
          const sync = asRecord(syncValue);
          const contact = asRecord(sync.contact);
          const phone = asString(contact.phone_number)?.replace(/\D/g, "");
          if (!phone) continue;
          events.push({
            kind: "contact",
            customerWaId: phone,
            customerBsuid: asString(contact.user_id),
            profileName:
              asString(contact.full_name) ?? asString(contact.first_name),
            action: asString(sync.action),
            raw: sync,
          });
        }
      } else if (field === "account_update") {
        events.push({
          kind: "account_update",
          event: asString(value.event) ?? "unknown",
          raw: value,
        });
      } else if (field === "message_template_status_update") {
        const name = asString(value.message_template_name);
        if (name) {
          events.push({
            kind: "template_status",
            name,
            language: asString(value.message_template_language) ?? "bn",
            status: (asString(value.event) ?? "unknown").toLowerCase(),
            raw: value,
          });
        }
      } else {
        events.push({ kind: "ignored", field, raw: value });
      }
    }
  }
  return events;
}
