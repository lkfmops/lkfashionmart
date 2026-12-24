import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  WhatsAppAiPauseInput,
  WhatsAppEmbeddedSignupInput,
  WhatsAppSendTemplateInput,
  WhatsAppStatus,
} from "@lkfashionmart/contracts";
import { asc, desc, eq, sql } from "drizzle-orm";
import { DatabaseService } from "../platform/database/database.service.js";
import { decryptToken, encryptToken } from "./whatsapp-crypto.js";
import {
  whatsappAccount,
  whatsappConversation,
  whatsappMessage,
  whatsappTemplate,
  whatsappWebhookEvent,
} from "./whatsapp-schema.js";
import {
  parseWhatsAppWebhook,
  type NormalizedEvent,
} from "./whatsapp-webhook.parser.js";

const AI_PAUSE_HOURS = 24;
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export function whatsappConfig() {
  return {
    appId: process.env.WHATSAPP_APP_ID?.trim(),
    appSecret: process.env.WHATSAPP_APP_SECRET?.trim(),
    verifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim(),
    graphVersion: process.env.WHATSAPP_GRAPH_VERSION?.trim() || "v22.0",
    envAccessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim(),
    envPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
  };
}

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);

  constructor(private readonly database: DatabaseService) {}

  async getStatus(): Promise<WhatsAppStatus> {
    const config = whatsappConfig();
    const db = this.database.db;
    const [account] = await db
      .select()
      .from(whatsappAccount)
      .orderBy(desc(whatsappAccount.updatedAt))
      .limit(1);
    const [counts] = await db
      .select({
        conversations: sql<number>`count(*)::int`,
        unread: sql<number>`coalesce(sum(${whatsappConversation.unreadCount}), 0)::int`,
      })
      .from(whatsappConversation);
    return {
      configured: Boolean(
        config.appId && config.appSecret && config.verifyToken,
      ),
      appIdConfigured: Boolean(config.appId),
      webhookConfigured: Boolean(config.verifyToken && config.appSecret),
      account: account
        ? {
            wabaId: account.wabaId,
            phoneNumberId: account.phoneNumberId,
            displayPhoneNumber: account.displayPhoneNumber,
            isCoexistence: account.isCoexistence,
            status: account.status,
          }
        : null,
      conversationCount: counts?.conversations ?? 0,
      unreadCount: counts?.unread ?? 0,
    };
  }

  /** Ingest one verified webhook payload. Idempotent on wamid. */
  async ingestWebhook(payload: unknown): Promise<{ processed: number }> {
    const events = parseWhatsAppWebhook(payload);
    const db = this.database.db;
    const [record] = await db
      .insert(whatsappWebhookEvent)
      .values({
        field: events[0]?.kind ?? "unknown",
        payload: (payload ?? {}) as Record<string, unknown>,
      })
      .returning({ id: whatsappWebhookEvent.id });
    try {
      for (const event of events) await this.applyEvent(event);
      if (record) {
        await db
          .update(whatsappWebhookEvent)
          .set({ processedAt: new Date() })
          .where(eq(whatsappWebhookEvent.id, record.id));
      }
    } catch (error) {
      this.logger.error(`WhatsApp webhook processing failed: ${String(error)}`);
      if (record) {
        await db
          .update(whatsappWebhookEvent)
          .set({ error: String(error).slice(0, 1000) })
          .where(eq(whatsappWebhookEvent.id, record.id));
      }
      // Still 200 to Meta: the raw event is stored for replay; retry storms
      // help nobody.
    }
    return { processed: events.length };
  }

  private async upsertConversation(
    customerWaId: string,
    profileName?: string,
    bsuid?: string,
  ) {
    const db = this.database.db;
    const [conversation] = await db
      .insert(whatsappConversation)
      .values({ customerWaId, profileName, customerBsuid: bsuid })
      .onConflictDoUpdate({
        target: whatsappConversation.customerWaId,
        set: {
          profileName: profileName ?? sql`${whatsappConversation.profileName}`,
          customerBsuid: bsuid ?? sql`${whatsappConversation.customerBsuid}`,
          updatedAt: new Date(),
        },
      })
      .returning();
    if (!conversation) throw new Error("Conversation upsert failed.");
    return conversation;
  }

  private async applyEvent(event: NormalizedEvent): Promise<void> {
    const db = this.database.db;
    if (event.kind === "message") {
      const conversation = await this.upsertConversation(
        event.customerWaId,
        event.profileName,
        event.customerBsuid,
      );
      await db
        .insert(whatsappMessage)
        .values({
          conversationId: conversation.id,
          wamid: event.wamid,
          direction: event.direction,
          source: event.source,
          type: event.type,
          body: event.body,
          payload: event.raw,
          status: event.direction === "inbound" ? "received" : "sent",
          sentAt: event.sentAt,
        })
        .onConflictDoNothing({ target: whatsappMessage.wamid });

      if (event.isHistory) return; // Backfill never bumps unread/automation.

      const now = new Date();
      if (event.direction === "inbound") {
        const keyword = event.body?.trim().toUpperCase();
        await db
          .update(whatsappConversation)
          .set({
            status: "open",
            lastMessageAt: event.sentAt,
            lastInboundAt: event.sentAt,
            windowExpiresAt: new Date(
              event.sentAt.getTime() + SERVICE_WINDOW_MS,
            ),
            unreadCount: sql`${whatsappConversation.unreadCount} + 1`,
            optInStatus:
              keyword === "STOP" || keyword === "UNSUBSCRIBE"
                ? "opted_out"
                : keyword === "START"
                  ? "opted_in"
                  : sql`${whatsappConversation.optInStatus}`,
            updatedAt: now,
          })
          .where(eq(whatsappConversation.id, conversation.id));
      } else {
        // Staff replied from the Business app: human has taken over, so AI
        // pauses for this chat (the Horekmart behaviour, via echo webhook).
        await db
          .update(whatsappConversation)
          .set({
            lastMessageAt: event.sentAt,
            aiPausedUntil: new Date(
              now.getTime() + AI_PAUSE_HOURS * 60 * 60 * 1000,
            ),
            unreadCount: 0,
            updatedAt: now,
          })
          .where(eq(whatsappConversation.id, conversation.id));
      }
    } else if (event.kind === "status") {
      await db
        .update(whatsappMessage)
        .set({ status: event.status })
        .where(eq(whatsappMessage.wamid, event.wamid));
    } else if (event.kind === "contact") {
      if (event.action !== "remove") {
        await this.upsertConversation(
          event.customerWaId,
          event.profileName,
          event.customerBsuid,
        );
      }
    } else if (event.kind === "account_update") {
      const status =
        event.event === "PARTNER_REMOVED"
          ? "disconnected"
          : event.event.toLowerCase();
      await db.update(whatsappAccount).set({ status, updatedAt: new Date() });
    } else if (event.kind === "template_status") {
      await db
        .insert(whatsappTemplate)
        .values({
          name: event.name,
          language: event.language,
          status: event.status,
        })
        .onConflictDoUpdate({
          target: [whatsappTemplate.name, whatsappTemplate.language],
          set: { status: event.status, updatedAt: new Date() },
        });
    }
  }

  async listConversations() {
    const rows = await this.database.db
      .select()
      .from(whatsappConversation)
      .orderBy(desc(whatsappConversation.lastMessageAt))
      .limit(100);
    return rows.map((row) => ({
      id: row.id,
      customerWaId: row.customerWaId,
      profileName: row.profileName,
      status: row.status,
      aiPausedUntil: row.aiPausedUntil?.toISOString() ?? null,
      windowExpiresAt: row.windowExpiresAt?.toISOString() ?? null,
      lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
      unreadCount: row.unreadCount,
      optInStatus: row.optInStatus,
    }));
  }

  async listMessages(conversationId: string) {
    const db = this.database.db;
    const [conversation] = await db
      .select({ id: whatsappConversation.id })
      .from(whatsappConversation)
      .where(eq(whatsappConversation.id, conversationId))
      .limit(1);
    if (!conversation) throw new NotFoundException("Conversation not found.");
    await db
      .update(whatsappConversation)
      .set({ unreadCount: 0, updatedAt: new Date() })
      .where(eq(whatsappConversation.id, conversationId));
    const rows = await db
      .select()
      .from(whatsappMessage)
      .where(eq(whatsappMessage.conversationId, conversationId))
      .orderBy(asc(whatsappMessage.sentAt))
      .limit(200);
    return rows.map((row) => ({
      id: row.id,
      conversationId: row.conversationId,
      wamid: row.wamid,
      direction: row.direction,
      source: row.source,
      type: row.type,
      body: row.body,
      status: row.status,
      sentAt: row.sentAt.toISOString(),
    }));
  }

  private async resolveSender(): Promise<{
    phoneNumberId: string;
    accessToken: string;
  }> {
    const config = whatsappConfig();
    const [account] = await this.database.db
      .select()
      .from(whatsappAccount)
      .orderBy(desc(whatsappAccount.updatedAt))
      .limit(1);
    const phoneNumberId = account?.phoneNumberId ?? config.envPhoneNumberId;
    const accessToken = account?.accessTokenEncrypted
      ? decryptToken(account.accessTokenEncrypted)
      : config.envAccessToken;
    if (!phoneNumberId || !accessToken) {
      throw new ServiceUnavailableException(
        "WhatsApp is not connected yet. Complete Embedded Signup first.",
      );
    }
    return { phoneNumberId, accessToken };
  }

  private async graphPost(path: string, accessToken: string, body: unknown) {
    const { graphVersion } = whatsappConfig();
    const response = await fetch(
      `https://graph.facebook.com/${graphVersion}/${path}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!response.ok) {
      const message =
        (data.error as { message?: string } | undefined)?.message ??
        `Meta Graph API error (${response.status}).`;
      throw new BadRequestException(message);
    }
    return data;
  }

  private async recordOutbound(
    conversationId: string,
    wamid: string | undefined,
    type: string,
    body: string,
    source: "staff_admin" | "ai",
  ) {
    const db = this.database.db;
    await db
      .insert(whatsappMessage)
      .values({
        conversationId,
        wamid,
        direction: "outbound",
        source,
        type,
        body,
        status: "sent",
        sentAt: new Date(),
      })
      .onConflictDoNothing({ target: whatsappMessage.wamid });
    await db
      .update(whatsappConversation)
      .set({ lastMessageAt: new Date(), unreadCount: 0, updatedAt: new Date() })
      .where(eq(whatsappConversation.id, conversationId));
  }

  private async getConversation(conversationId: string) {
    const [conversation] = await this.database.db
      .select()
      .from(whatsappConversation)
      .where(eq(whatsappConversation.id, conversationId))
      .limit(1);
    if (!conversation) throw new NotFoundException("Conversation not found.");
    return conversation;
  }

  async sendText(conversationId: string, body: string) {
    const conversation = await this.getConversation(conversationId);
    if (
      conversation.windowExpiresAt &&
      conversation.windowExpiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException(
        "24-hour service window closed. Send an approved template instead.",
      );
    }
    const { phoneNumberId, accessToken } = await this.resolveSender();
    const data = await this.graphPost(
      `${phoneNumberId}/messages`,
      accessToken,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: conversation.customerWaId,
        type: "text",
        text: { body },
      },
    );
    const wamid = (data.messages as { id?: string }[] | undefined)?.[0]?.id;
    await this.recordOutbound(
      conversationId,
      wamid,
      "text",
      body,
      "staff_admin",
    );
    return { wamid: wamid ?? null };
  }

  async sendTemplate(conversationId: string, input: WhatsAppSendTemplateInput) {
    const conversation = await this.getConversation(conversationId);
    if (conversation.optInStatus === "opted_out") {
      throw new BadRequestException("Customer has opted out (STOP).");
    }
    const { phoneNumberId, accessToken } = await this.resolveSender();
    const data = await this.graphPost(
      `${phoneNumberId}/messages`,
      accessToken,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: conversation.customerWaId,
        type: "template",
        template: {
          name: input.name,
          language: { code: input.language },
          ...(input.parameters.length
            ? {
                components: [
                  {
                    type: "body",
                    parameters: input.parameters.map((text) => ({
                      type: "text",
                      text,
                    })),
                  },
                ],
              }
            : {}),
        },
      },
    );
    const wamid = (data.messages as { id?: string }[] | undefined)?.[0]?.id;
    await this.recordOutbound(
      conversationId,
      wamid,
      "template",
      `[template:${input.name}]`,
      "staff_admin",
    );
    return { wamid: wamid ?? null };
  }

  async setAiPaused(conversationId: string, input: WhatsAppAiPauseInput) {
    await this.getConversation(conversationId);
    const aiPausedUntil = input.paused
      ? new Date(Date.now() + input.hours * 60 * 60 * 1000)
      : null;
    await this.database.db
      .update(whatsappConversation)
      .set({ aiPausedUntil, updatedAt: new Date() })
      .where(eq(whatsappConversation.id, conversationId));
    return { aiPausedUntil: aiPausedUntil?.toISOString() ?? null };
  }

  /**
   * Complete Embedded Signup (coexistence): exchange the code for a business
   * token, subscribe this app to the WABA webhooks, store the account with
   * the token encrypted, then request contacts + history sync. Meta allows
   * the sync request only once and only within 24 hours of onboarding, so
   * it happens here, immediately.
   */
  async completeEmbeddedSignup(input: WhatsAppEmbeddedSignupInput) {
    const config = whatsappConfig();
    if (!config.appId || !config.appSecret) {
      throw new ServiceUnavailableException(
        "WHATSAPP_APP_ID and WHATSAPP_APP_SECRET must be configured.",
      );
    }
    const tokenUrl = new URL(
      `https://graph.facebook.com/${config.graphVersion}/oauth/access_token`,
    );
    tokenUrl.searchParams.set("client_id", config.appId);
    tokenUrl.searchParams.set("client_secret", config.appSecret);
    tokenUrl.searchParams.set("code", input.code);
    const tokenResponse = await fetch(tokenUrl);
    const tokenData = (await tokenResponse.json().catch(() => ({}))) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenResponse.ok || !tokenData.access_token) {
      throw new BadRequestException(
        tokenData.error?.message ?? "Embedded Signup code exchange failed.",
      );
    }
    const accessToken = tokenData.access_token;
    await this.graphPost(`${input.wabaId}/subscribed_apps`, accessToken, {});

    const db = this.database.db;
    await db
      .insert(whatsappAccount)
      .values({
        wabaId: input.wabaId,
        phoneNumberId: input.phoneNumberId,
        displayPhoneNumber: input.displayPhoneNumber,
        isCoexistence: input.isCoexistence,
        status: "connected",
        accessTokenEncrypted: encryptToken(accessToken),
      })
      .onConflictDoUpdate({
        target: whatsappAccount.wabaId,
        set: {
          phoneNumberId: input.phoneNumberId,
          displayPhoneNumber: input.displayPhoneNumber,
          isCoexistence: input.isCoexistence,
          status: "connected",
          accessTokenEncrypted: encryptToken(accessToken),
          updatedAt: new Date(),
        },
      });

    const sync: Record<string, string> = {};
    if (input.isCoexistence) {
      for (const syncType of ["smb_app_state_sync", "history"]) {
        try {
          await this.graphPost(
            `${input.phoneNumberId}/smb_app_data`,
            accessToken,
            { messaging_product: "whatsapp", sync_type: syncType },
          );
          sync[syncType] = "requested";
        } catch (error) {
          sync[syncType] = `failed: ${String(error).slice(0, 200)}`;
        }
      }
    }
    return { connected: true, sync };
  }

  /** Re-request coexistence contacts/history sync (24h window, once only). */
  async requestSync() {
    const { phoneNumberId, accessToken } = await this.resolveSender();
    const sync: Record<string, string> = {};
    for (const syncType of ["smb_app_state_sync", "history"]) {
      try {
        await this.graphPost(`${phoneNumberId}/smb_app_data`, accessToken, {
          messaging_product: "whatsapp",
          sync_type: syncType,
        });
        sync[syncType] = "requested";
      } catch (error) {
        sync[syncType] = `failed: ${String(error).slice(0, 200)}`;
      }
    }
    return { sync };
  }
}
