"use client";

import "client-only";
import { useState } from "react";
import {
  API_V1_BASE_PATH,
  CodReservationExceptionListSchema,
  CodReservationPolicySchema,
  type CodReservationExceptionList,
  type CodReservationPolicy,
} from "@lkfashionmart/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

/**
 * Admin control for COD reservation expiry: thresholds per unconfirmed
 * status plus the exception list of orders about to expire or blocked.
 * Confirmed orders never expire. Defaults (72h / 120h / 168h) apply
 * until staff save a policy here.
 */
export function CodReservationPanel({
  initialData,
}: {
  initialData: CodReservationExceptionList | null;
}) {
  const [data, setData] = useState<CodReservationExceptionList | null>(
    initialData,
  );
  const [draft, setDraft] = useState<CodReservationPolicy | null>(
    initialData?.policy ?? null,
  );
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const response = await fetch(
      `${API_V1_BASE_PATH}/orders/manage/cod-reservation/exceptions`,
      { cache: "no-store", credentials: "same-origin" },
    );
    if (!response.ok) throw new Error("Reservation policy unavailable.");
    const parsed = CodReservationExceptionListSchema.parse(
      await response.json(),
    );
    setData(parsed);
    setDraft(parsed.policy);
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch(
        `${API_V1_BASE_PATH}/orders/manage/cod-reservation/policy`,
        {
          method: "PUT",
          cache: "no-store",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            enabled: draft.enabled,
            pendingHours: draft.pendingHours,
            noAnswerHours: draft.noAnswerHours,
            onHoldHours: draft.onHoldHours,
            expectedVersion: draft.version,
          }),
        },
      );
      if (!response.ok) throw new Error("Save failed. Reload and retry.");
      const policy = CodReservationPolicySchema.parse(await response.json());
      setDraft(policy);
      setMessage("Reservation expiry policy saved.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  if (!draft || !data) {
    return (
      <section className="mt-8 rounded-2xl border border-border p-6">
        <h2 className="text-lg font-semibold">COD reservation expiry</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {message ?? "Reservation expiry policy could not be loaded."}
        </p>
      </section>
    );
  }

  const fields = [
    ["pendingHours", "Pending (hours)"],
    ["noAnswerHours", "No answer (hours)"],
    ["onHoldHours", "On hold (hours)"],
  ] as const;

  return (
    <section className="mt-8 rounded-2xl border border-border p-6">
      <h2 className="text-lg font-semibold">COD reservation expiry</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Unconfirmed orders auto-cancel and release stock after these hours since
        their last update. Confirmed orders never expire.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <div className="flex items-center gap-2">
          <Switch
            checked={draft.enabled}
            onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
            aria-label="Reservation expiry enabled"
          />
          <span className="text-sm font-medium">Enabled</span>
        </div>
        {fields.map(([key, label]) => (
          <div key={key} className="grid gap-1">
            <label
              htmlFor={`reservation-${key}`}
              className="text-sm font-medium"
            >
              {label}
            </label>
            <Input
              id={`reservation-${key}`}
              type="number"
              min={1}
              max={1440}
              className="w-32"
              value={draft[key]}
              onChange={(event) =>
                setDraft({ ...draft, [key]: Number(event.target.value) })
              }
            />
          </div>
        ))}
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save policy"}
        </Button>
      </div>
      {message ? <p className="mt-3 text-sm">{message}</p> : null}
      <h3 className="mt-6 font-medium">
        Expiring within 24 hours / blocked ({data.exceptions.length})
      </h3>
      {data.exceptions.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No unconfirmed order is near expiry.
        </p>
      ) : (
        <ul className="mt-2 grid gap-1 text-sm">
          {data.exceptions.map((exception) => (
            <li key={exception.orderId}>
              {exception.reference} · {exception.status} · expires{" "}
              {new Date(exception.expiresAt).toLocaleString()}
              {exception.blockedReason
                ? ` · blocked: ${exception.blockedReason.replaceAll("_", " ")}`
                : " · will auto-cancel"}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
