"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  WhatsAppConversation,
  WhatsAppMessage,
  WhatsAppStatus,
} from "@lkfashionmart/contracts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  completeEmbeddedSignup,
  fetchConversations,
  fetchMessages,
  fetchWhatsAppStatus,
  sendWhatsAppText,
  setAiPaused,
} from "./whatsapp-client";

declare global {
  interface Window {
    FB?: {
      init: (options: Record<string, unknown>) => void;
      login: (
        callback: (response: { authResponse?: { code?: string } }) => void,
        options: Record<string, unknown>,
      ) => void;
    };
    fbAsyncInit?: () => void;
  }
}

/**
 * Launches Meta Embedded Signup with the coexistence feature type so the
 * existing WhatsApp Business app number connects to LKFM's own system
 * without leaving the app. Requires NEXT_PUBLIC_WHATSAPP_APP_ID and
 * NEXT_PUBLIC_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID.
 */
function ConnectWhatsAppButton({ onConnected }: { onConnected: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const appId = process.env.NEXT_PUBLIC_WHATSAPP_APP_ID;
  const configId = process.env.NEXT_PUBLIC_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID;

  const launch = useCallback(() => {
    if (!appId || !configId) {
      setError(
        "Set NEXT_PUBLIC_WHATSAPP_APP_ID and NEXT_PUBLIC_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID first (see docs/whatsapp-coexistence.md).",
      );
      return;
    }
    setBusy(true);
    setError(null);
    let session: { wabaId?: string; phoneNumberId?: string } = {};
    const onMessage = (event: MessageEvent) => {
      if (!String(event.origin).endsWith("facebook.com")) return;
      try {
        const data =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data?.type === "WA_EMBEDDED_SIGNUP") {
          session = {
            wabaId: data.data?.waba_id ?? data.data?.messaging_account_ids?.[0],
            phoneNumberId: data.data?.phone_number_id,
          };
        }
      } catch {
        // Non-JSON postMessage from other frames; ignore.
      }
    };
    window.addEventListener("message", onMessage);
    const start = () => {
      window.FB?.init({
        appId,
        autoLogAppEvents: true,
        xfbml: true,
        version: "v22.0",
      });
      window.FB?.login(
        (response) => {
          void (async () => {
            try {
              const code = response.authResponse?.code;
              if (!code || !session.wabaId || !session.phoneNumberId) {
                throw new Error(
                  "Embedded Signup did not return code/WABA/phone IDs. Try again.",
                );
              }
              await completeEmbeddedSignup({
                code,
                wabaId: session.wabaId,
                phoneNumberId: session.phoneNumberId,
              });
              onConnected();
            } catch (caught) {
              setError(
                caught instanceof Error ? caught.message : "Connection failed.",
              );
            } finally {
              setBusy(false);
              window.removeEventListener("message", onMessage);
            }
          })();
        },
        {
          config_id: configId,
          response_type: "code",
          override_default_response_type: true,
          extras: {
            featureType: "whatsapp_business_app_onboarding",
            sessionInfoVersion: "3",
          },
        },
      );
    };
    if (window.FB) {
      start();
    } else {
      window.fbAsyncInit = start;
      const script = document.createElement("script");
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }
  }, [appId, configId, onConnected]);

  return (
    <div>
      <Button onClick={launch} disabled={busy}>
        {busy ? "Connecting…" : "Connect WhatsApp Business number"}
      </Button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function WhatsAppInbox() {
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [conversations, setConversations] = useState<WhatsAppConversation[]>(
    [],
  );
  const [selected, setSelected] = useState<WhatsAppConversation | null>(null);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [nextStatus, nextConversations] = await Promise.all([
        fetchWhatsAppStatus(),
        fetchConversations(),
      ]);
      setStatus(nextStatus);
      setConversations(nextConversations);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to load.");
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const openConversation = async (conversation: WhatsAppConversation) => {
    setSelected(conversation);
    setMessages(await fetchMessages(conversation.id));
    void reload();
  };

  const send = async () => {
    if (!selected || !draft.trim()) return;
    try {
      await sendWhatsAppText(selected.id, draft.trim());
      setDraft("");
      setMessages(await fetchMessages(selected.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Send failed.");
    }
  };

  const aiPaused =
    selected?.aiPausedUntil &&
    new Date(selected.aiPausedUntil).getTime() > Date.now();

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <Card>
        <CardHeader>
          <h2 className="font-heading text-xl font-semibold">WhatsApp</h2>
          <p className="text-sm text-muted-foreground">
            {status?.account
              ? `${status.account.displayPhoneNumber ?? status.account.phoneNumberId} · ${status.account.status}${status.account.isCoexistence ? " · coexistence" : ""}`
              : "Not connected yet."}
          </p>
          {!status?.account ? (
            <ConnectWhatsAppButton onConnected={() => void reload()} />
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-1">
          {conversations.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No conversations yet. Customer messages and staff app replies will
              appear here after connection.
            </p>
          ) : (
            conversations.map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                onClick={() => void openConversation(conversation)}
                className="block w-full rounded-md px-3 py-2 text-left hover:bg-muted"
              >
                <span className="flex items-center justify-between">
                  <span className="font-medium">
                    {conversation.profileName ?? conversation.customerWaId}
                  </span>
                  {conversation.unreadCount > 0 ? (
                    <span className="rounded-full bg-emerald-600 px-2 text-xs text-white">
                      {conversation.unreadCount}
                    </span>
                  ) : null}
                </span>
                <span className="text-xs text-muted-foreground">
                  {conversation.customerWaId}
                  {conversation.aiPausedUntil &&
                  new Date(conversation.aiPausedUntil).getTime() > Date.now()
                    ? " · AI paused"
                    : ""}
                </span>
              </button>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-xl font-semibold">
            {selected
              ? (selected.profileName ?? selected.customerWaId)
              : "Select a conversation"}
          </h2>
          {selected ? (
            <div>
              <Button
                variant="outline"
                onClick={() =>
                  void setAiPaused(selected.id, !aiPaused).then(reload)
                }
              >
                {aiPaused ? "Resume AI" : "Pause AI (24h)"}
              </Button>
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="max-h-[480px] space-y-2 overflow-y-auto">
            {messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.direction === "outbound"
                    ? "ml-auto w-fit max-w-[80%] rounded-lg bg-emerald-100 px-3 py-2 dark:bg-emerald-900"
                    : "w-fit max-w-[80%] rounded-lg bg-muted px-3 py-2"
                }
              >
                <p className="text-sm whitespace-pre-wrap">
                  {message.body ?? `[${message.type}]`}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {message.source} ·{" "}
                  {new Date(message.sentAt).toLocaleString("en-GB", {
                    timeZone: "Asia/Dhaka",
                  })}
                  {message.status ? ` · ${message.status}` : ""}
                </p>
              </div>
            ))}
          </div>
          {selected ? (
            <div className="flex gap-2">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={2}
                placeholder="Reply… (free-form only inside the 24-hour window; otherwise use a template)"
                className="flex-1 rounded-md border px-3 py-2 text-sm"
              />
              <Button onClick={() => void send()} disabled={!draft.trim()}>
                Send
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
