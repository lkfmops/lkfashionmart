"use client";

import { useEffect, useState } from "react";
import type {
  ReviewRequestQueue,
  ReviewRequestState,
  ReviewSettings,
} from "@lkfashionmart/contracts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/date-time";
import {
  fetchReviewQueue,
  fetchReviewSettings,
  markReviewRequestSent,
  optOutReviewRequest,
  updateReviewSettings,
} from "./reviews-client";

const STATES: Array<{ value: ReviewRequestState; label: string }> = [
  { value: "due", label: "Due" },
  { value: "reminder_due", label: "Reminder due" },
  { value: "sent", label: "Sent" },
  { value: "completed", label: "Completed" },
  { value: "suppressed", label: "Suppressed" },
];

export function ReviewRequestQueuePanel() {
  const [state, setState] = useState<ReviewRequestState>("due");
  const [queue, setQueue] = useState<ReviewRequestQueue | null>(null);
  const [settings, setSettings] = useState<ReviewSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load(nextState = state) {
    try {
      const [nextQueue, nextSettings] = await Promise.all([
        fetchReviewQueue(nextState),
        fetchReviewSettings(),
      ]);
      setQueue(nextQueue);
      setSettings(nextSettings);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Queue unavailable.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchReviewQueue(state), fetchReviewSettings()])
      .then(([nextQueue, nextSettings]) => {
        if (cancelled) return;
        setQueue(nextQueue);
        setSettings(nextSettings);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!cancelled)
          setError(
            reason instanceof Error ? reason.message : "Queue unavailable.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [state]);

  async function run(orderId: string, action: () => Promise<void>) {
    setBusyId(orderId);
    try {
      await action();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="mt-10">
      <CardHeader>
        <h2 className="font-heading text-lg font-semibold">
          Review request queue
        </h2>
        <p className="text-sm text-muted-foreground">
          Every eligible delivered order enters this queue automatically. Open
          WhatsApp, send the prefilled neutral message, then mark it sent. One
          reminder only. Automated WhatsApp/SMS sending is not enabled until an
          approved template/provider is confirmed.
        </p>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          {STATES.map((item) => (
            <Button
              key={item.value}
              onClick={() => setState(item.value)}
              size="sm"
              type="button"
              variant={state === item.value ? "default" : "outline"}
            >
              {item.label}
              {queue ? ` (${queue.counts[item.value]})` : ""}
            </Button>
          ))}
        </div>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        {queue && queue.items.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No orders in this state.
          </p>
        )}
        <ul className="grid gap-3">
          {queue?.items.map((item) => (
            <li
              className="grid gap-2 rounded-lg border border-border p-4 text-sm"
              key={item.orderId}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{item.orderReference}</span>
                <span>{item.customerName}</span>
                <span className="text-muted-foreground">
                  {item.maskedPhone} · due {formatDateTime(item.dueAt)} ·{" "}
                  {item.reviewedCount}/{item.subjectCount} reviewed
                </span>
              </div>
              {(item.state === "due" || item.state === "reminder_due") && (
                <div className="flex flex-wrap gap-2">
                  {item.whatsappUrl && (
                    <Button
                      nativeButton={false}
                      render={
                        <a
                          href={item.whatsappUrl}
                          rel="noreferrer"
                          target="_blank"
                        />
                      }
                      size="sm"
                    >
                      Open WhatsApp
                    </Button>
                  )}
                  <Button
                    disabled={busyId === item.orderId}
                    onClick={() =>
                      run(item.orderId, () =>
                        markReviewRequestSent(item.orderId),
                      )
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {item.state === "reminder_due"
                      ? "Mark reminder sent"
                      : "Mark sent"}
                  </Button>
                  <Button
                    disabled={busyId === item.orderId}
                    onClick={() =>
                      run(item.orderId, () => optOutReviewRequest(item.orderId))
                    }
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    Opt out
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {settings && (
          <form
            className="grid gap-3 border-t border-border pt-4 sm:grid-cols-4"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              try {
                const saved = await updateReviewSettings({
                  enabled: form.get("enabled") === "on",
                  dueDays: Number(form.get("dueDays")),
                  reminderDays: Number(form.get("reminderDays")),
                  expectedVersion: settings.version,
                });
                setSettings(saved);
                await load();
              } catch (reason) {
                setError(
                  reason instanceof Error
                    ? reason.message
                    : "Settings could not be saved.",
                );
              }
            }}
          >
            <Field>
              <FieldLabel htmlFor="review-due-days">
                Days after delivery
              </FieldLabel>
              <Input
                defaultValue={settings.dueDays}
                id="review-due-days"
                max={30}
                min={0}
                name="dueDays"
                type="number"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="review-reminder-days">
                Reminder after days
              </FieldLabel>
              <Input
                defaultValue={settings.reminderDays}
                id="review-reminder-days"
                max={30}
                min={1}
                name="reminderDays"
                type="number"
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                defaultChecked={settings.enabled}
                name="enabled"
                type="checkbox"
              />
              Requests enabled
            </label>
            <Button className="self-end" type="submit" variant="outline">
              Save settings
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
