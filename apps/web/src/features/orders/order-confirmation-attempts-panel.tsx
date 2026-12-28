"use client";

import { useState, type SubmitEvent } from "react";
import {
  ORDER_CONFIRMATION_ATTEMPT_CHANNEL_LABELS,
  ORDER_CONFIRMATION_ATTEMPT_OUTCOME_LABELS,
  OrderConfirmationAttemptChannelSchema,
  OrderConfirmationAttemptInputSchema,
  OrderConfirmationAttemptOutcomeSchema,
  orderConfirmationAttemptReasonRequired,
  type OrderConfirmationAttemptChannel,
  type OrderConfirmationAttemptOutcome,
  type OrderManagementDetail,
} from "@lkfashionmart/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/date-time";
import { recordOrderConfirmationAttempt } from "./orders-client";

const TERMINAL_OUTCOMES: readonly OrderConfirmationAttemptOutcome[] = [
  "confirmed",
  "cancelled",
];

export function OrderConfirmationAttemptsPanel({
  disabled = false,
  onUpdated,
  order,
}: {
  disabled?: boolean;
  onUpdated: (order: OrderManagementDetail) => void;
  order: OrderManagementDetail;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [channel, setChannel] =
    useState<OrderConfirmationAttemptChannel>("call");
  const [outcome, setOutcome] =
    useState<OrderConfirmationAttemptOutcome>("no_answer");
  const [reason, setReason] = useState("");
  const [nextAttemptLocal, setNextAttemptLocal] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const reasonRequired = orderConfirmationAttemptReasonRequired(outcome);
  const nextAttemptAllowed = !TERMINAL_OUTCOMES.includes(outcome);
  const nextAttemptRequired = outcome === "callback";
  const nextAttemptAt =
    nextAttemptAllowed && nextAttemptLocal
      ? new Date(nextAttemptLocal).toISOString()
      : null;
  const input = OrderConfirmationAttemptInputSchema.safeParse({
    channel,
    outcome,
    reason: reason.trim() || null,
    nextAttemptAt,
  });
  const nextAttemptInPast =
    nextAttemptAt !== null && Date.parse(nextAttemptAt) <= now;
  const canSubmit = input.success && !nextAttemptInPast && !pending;

  const attemptsNewestFirst = [...order.confirmationAttempts].reverse();
  const nextPlannedAt = order.nextConfirmationAttemptAt;
  const nextPlannedOverdue =
    nextPlannedAt !== null && Date.parse(nextPlannedAt) <= now;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.success || nextAttemptInPast || pending) return;
    setPending(true);
    setError(null);
    try {
      onUpdated(await recordOrderConfirmationAttempt(order.id, input.data));
      setFormOpen(false);
      setReason("");
      setNextAttemptLocal("");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "The confirmation attempt could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-labelledby="order-confirmation-attempts-heading"
      className="grid gap-3 border-t border-border pt-4"
    >
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold" id="order-confirmation-attempts-heading">
          Confirmation attempts
        </h3>
        {!formOpen && (
          <Button
            disabled={disabled || pending}
            onClick={() => {
              setError(null);
              setFormOpen(true);
            }}
            size="sm"
            type="button"
            variant="outline"
          >
            Record attempt
          </Button>
        )}
      </div>

      {nextPlannedAt && (
        <p
          className={
            nextPlannedOverdue
              ? "text-sm font-medium text-destructive"
              : "text-sm font-medium"
          }
        >
          {nextPlannedOverdue ? "Next attempt was due " : "Next attempt: "}
          {formatDateTime(nextPlannedAt)}
        </p>
      )}

      {attemptsNewestFirst.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No confirmation attempts recorded yet.
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border text-sm">
          {attemptsNewestFirst.map((attempt) => (
            <li className="grid gap-0.5 py-2" key={attempt.id}>
              <span className="font-medium">
                {ORDER_CONFIRMATION_ATTEMPT_OUTCOME_LABELS[attempt.outcome]} ·{" "}
                {ORDER_CONFIRMATION_ATTEMPT_CHANNEL_LABELS[attempt.channel]}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDateTime(attempt.attemptedAt)} · {attempt.actorName}
              </span>
              {attempt.reason && <span>{attempt.reason}</span>}
              {attempt.nextAttemptAt && (
                <span className="text-xs text-muted-foreground">
                  Next attempt: {formatDateTime(attempt.nextAttemptAt)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {formOpen && (
        <form
          aria-label="Record confirmation attempt"
          className="grid gap-3 rounded-lg border border-border p-3"
          onSubmit={submit}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2 text-sm font-medium">
              <span>Channel</span>
              <Select
                disabled={pending}
                itemToStringLabel={(value: OrderConfirmationAttemptChannel) =>
                  ORDER_CONFIRMATION_ATTEMPT_CHANNEL_LABELS[value]
                }
                onValueChange={(value) => {
                  if (value) setChannel(value);
                }}
                value={channel}
              >
                <SelectTrigger
                  aria-label="Confirmation attempt channel"
                  className="h-8"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OrderConfirmationAttemptChannelSchema.options.map(
                    (option) => (
                      <SelectItem key={option} value={option}>
                        {ORDER_CONFIRMATION_ATTEMPT_CHANNEL_LABELS[option]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2 text-sm font-medium">
              <span>Outcome</span>
              <Select
                disabled={pending}
                itemToStringLabel={(value: OrderConfirmationAttemptOutcome) =>
                  ORDER_CONFIRMATION_ATTEMPT_OUTCOME_LABELS[value]
                }
                onValueChange={(value) => {
                  if (value) setOutcome(value);
                }}
                value={outcome}
              >
                <SelectTrigger
                  aria-label="Confirmation attempt outcome"
                  className="h-8"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OrderConfirmationAttemptOutcomeSchema.options.map(
                    (option) => (
                      <SelectItem key={option} value={option}>
                        {ORDER_CONFIRMATION_ATTEMPT_OUTCOME_LABELS[option]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>

          <label className="grid gap-2 text-sm font-medium">
            {reasonRequired ? "Reason (required)" : "Reason (optional)"}
            <Textarea
              disabled={pending}
              maxLength={500}
              minLength={reasonRequired ? 3 : undefined}
              onChange={(event) => setReason(event.target.value)}
              required={reasonRequired}
              value={reason}
            />
          </label>

          {nextAttemptAllowed && (
            <label className="grid gap-2 text-sm font-medium">
              {nextAttemptRequired
                ? "Next attempt (required)"
                : "Next attempt (optional)"}
              <Input
                disabled={pending}
                onChange={(event) => setNextAttemptLocal(event.target.value)}
                required={nextAttemptRequired}
                type="datetime-local"
                value={nextAttemptLocal}
              />
            </label>
          )}
          {nextAttemptInPast && (
            <p className="text-sm text-destructive" role="alert">
              The next attempt must be in the future.
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            This only records the attempt. It does not message the customer or
            change the order status — use the status actions above for that.
          </p>

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              disabled={pending}
              onClick={() => {
                setFormOpen(false);
                setError(null);
              }}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button disabled={disabled || !canSubmit} type="submit">
              {pending ? "Saving…" : "Save attempt"}
            </Button>
          </div>
        </form>
      )}
      {error && !formOpen && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
