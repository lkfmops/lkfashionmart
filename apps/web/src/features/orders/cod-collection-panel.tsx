"use client";

import { useState, type SubmitEvent } from "react";
import Link from "next/link";
import {
  COD_COLLECTION_STATE_LABELS,
  CodCollectionEventInputSchema,
  CodCollectionStateSchema,
  DEFAULT_LIST_PAGE_SIZE,
  type CodCollectionEvent,
  type CodCollectionEventList,
  type CodCollectionState,
} from "@lkfashionmart/contracts";
import { Badge } from "@/components/ui/badge";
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
import { formatBdtPrice } from "@/lib/currency";
import { formatDateTime } from "@/lib/date-time";
import {
  listCodCollectionEvents,
  recordCodCollectionEvent,
} from "./cod-collection-client";

type StateFilter = CodCollectionState | "all";

function localDateTimeValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * COD collection ledger in the reconciliation area: recorded totals per
 * money step, an entry form, and the append-only event list. Amounts are
 * exactly what staff record from the courier or bank record; nothing is
 * calculated or assumed, and recording never changes an order.
 */
export function CodCollectionPanel({
  initialPage,
}: {
  initialPage: CodCollectionEventList;
}) {
  const [page, setPage] = useState(initialPage);
  const [events, setEvents] = useState(initialPage.events);
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [state, setState] = useState<CodCollectionState>("collected");
  const [amount, setAmount] = useState("");
  const [orderId, setOrderId] = useState("");
  const [consignmentRef, setConsignmentRef] = useState("");
  const [occurredLocal, setOccurredLocal] = useState(() =>
    localDateTimeValue(new Date()),
  );
  const [note, setNote] = useState("");
  // One idempotency key per intended event: it stays stable while the form
  // is unchanged so a retry after a network failure replays instead of
  // recording the money twice, and rotates as soon as any field changes.
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const noteRequired = state === "discrepancy";
  const amountBdt = /^\d+$/.test(amount.trim())
    ? Number(amount.trim())
    : Number.NaN;
  const occurredAt = occurredLocal ? new Date(occurredLocal).toISOString() : "";
  const input = CodCollectionEventInputSchema.safeParse({
    state,
    amountBdt,
    orderId: orderId.trim() || null,
    consignmentRef: consignmentRef.trim() || null,
    idempotencyKey,
    occurredAt,
    note: note.trim() || null,
  });
  const occurredInFuture = occurredAt !== "" && Date.parse(occurredAt) > now;
  const canSubmit = input.success && !occurredInFuture && !pending;

  function changed<T>(setter: (value: T) => void) {
    return (value: T) => {
      setter(value);
      setIdempotencyKey(crypto.randomUUID());
      setNotice(null);
    };
  }

  async function refresh(filter: StateFilter) {
    const next = await listCodCollectionEvents({
      limit: DEFAULT_LIST_PAGE_SIZE,
      offset: 0,
      ...(filter === "all" ? {} : { state: filter }),
    });
    setPage(next);
    setEvents(next.events);
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.success || occurredInFuture || pending) return;
    setPending(true);
    setError(null);
    try {
      const recorded = await recordCodCollectionEvent(input.data);
      setNotice(
        recorded.replayed
          ? "That event was already recorded; it was not recorded twice."
          : `Recorded: ${COD_COLLECTION_STATE_LABELS[recorded.state]} ${formatBdtPrice(recorded)}.`,
      );
      setFormOpen(false);
      setAmount("");
      setOrderId("");
      setConsignmentRef("");
      setNote("");
      setOccurredLocal(localDateTimeValue(new Date()));
      setIdempotencyKey(crypto.randomUUID());
      await refresh(stateFilter);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "The COD collection event could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  async function changeFilter(filter: StateFilter) {
    setStateFilter(filter);
    setError(null);
    setLoadingMore(true);
    try {
      await refresh(filter);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "COD collection events could not be loaded.",
      );
    } finally {
      setLoadingMore(false);
    }
  }

  async function loadMore() {
    if (page.nextOffset === null || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const next = await listCodCollectionEvents({
        limit: page.limit,
        offset: page.nextOffset,
        ...(stateFilter === "all" ? {} : { state: stateFilter }),
      });
      setPage(next);
      setEvents((current) => [...current, ...next.events]);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "More COD collection events could not be loaded.",
      );
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section
      aria-labelledby="cod-collection-heading"
      className="mt-10 grid gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold" id="cod-collection-heading">
            COD collection ledger
          </h2>
          <p className="text-sm text-muted-foreground">
            Money recorded step by step: delivered, collected, remitted,
            received in bank. Record each amount exactly as it appears on the
            courier or bank record.
          </p>
        </div>
        {!formOpen && (
          <Button
            onClick={() => {
              setError(null);
              setNotice(null);
              setNow(Date.now());
              setOccurredLocal(localDateTimeValue(new Date()));
              setFormOpen(true);
            }}
            type="button"
          >
            Record event
          </Button>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {page.totals.map((total) => (
          <div
            className="rounded-xl border border-border p-3"
            key={total.state}
          >
            <dt className="text-xs font-medium text-muted-foreground">
              {COD_COLLECTION_STATE_LABELS[total.state]}
            </dt>
            <dd className="mt-1 text-lg font-semibold">
              {formatBdtPrice({ amountBdt: total.totalAmountBdt })}
            </dd>
            <dd className="text-xs text-muted-foreground">
              {total.eventCount} recorded event
              {total.eventCount === 1 ? "" : "s"}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        Totals are sums of recorded events only. A step with no events shows ৳0
        because nothing has been recorded yet, not because no money moved.
      </p>

      {notice && (
        <p className="text-sm font-medium" role="status">
          {notice}
        </p>
      )}
      {error && !formOpen && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {formOpen && (
        <form
          aria-label="Record COD collection event"
          className="grid gap-3 rounded-xl border border-border p-4"
          onSubmit={submit}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="grid gap-2 text-sm font-medium">
              <span>Money step</span>
              <Select
                disabled={pending}
                itemToStringLabel={(value: CodCollectionState) =>
                  COD_COLLECTION_STATE_LABELS[value]
                }
                onValueChange={(value) => {
                  if (value) changed(setState)(value);
                }}
                value={state}
              >
                <SelectTrigger
                  aria-label="COD collection money step"
                  className="h-8"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CodCollectionStateSchema.options.map((option) => (
                    <SelectItem key={option} value={option}>
                      {COD_COLLECTION_STATE_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="grid gap-2 text-sm font-medium">
              Amount (৳)
              <Input
                disabled={pending}
                inputMode="numeric"
                min={0}
                onChange={(event) => changed(setAmount)(event.target.value)}
                placeholder="Exact amount from the record"
                required
                step={1}
                type="number"
                value={amount}
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              When it happened
              <Input
                disabled={pending}
                onChange={(event) =>
                  changed(setOccurredLocal)(event.target.value)
                }
                required
                type="datetime-local"
                value={occurredLocal}
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Order ID (optional for batch remittance/bank credit)
              <Input
                disabled={pending}
                onChange={(event) => changed(setOrderId)(event.target.value)}
                placeholder="Order UUID from the order page"
                value={orderId}
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Courier consignment reference
              <Input
                disabled={pending}
                maxLength={160}
                onChange={(event) =>
                  changed(setConsignmentRef)(event.target.value)
                }
                placeholder="Exactly as printed by the courier"
                value={consignmentRef}
              />
            </label>
          </div>

          <label className="grid gap-2 text-sm font-medium">
            {noteRequired ? "Note (required)" : "Note (optional)"}
            <Textarea
              disabled={pending}
              maxLength={500}
              minLength={noteRequired ? 3 : undefined}
              onChange={(event) => changed(setNote)(event.target.value)}
              placeholder={
                noteRequired
                  ? "Explain the difference, e.g. bank credit was short of the remittance"
                  : undefined
              }
              required={noteRequired}
              value={note}
            />
          </label>

          <p className="text-xs text-muted-foreground">
            Give the order, the consignment reference, or both. This only
            records the money event; it does not change the order status or
            amounts. Events cannot be edited or deleted — record a discrepancy
            event to explain a correction.
          </p>
          {occurredInFuture && (
            <p className="text-sm text-destructive" role="alert">
              The time this money event happened cannot be in the future.
            </p>
          )}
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
            <Button disabled={!canSubmit} type="submit">
              {pending ? "Saving…" : "Save event"}
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Recorded events</h3>
        <Select
          disabled={loadingMore}
          itemToStringLabel={(value: StateFilter) =>
            value === "all"
              ? "All money steps"
              : COD_COLLECTION_STATE_LABELS[value]
          }
          onValueChange={(value) => {
            if (value) void changeFilter(value);
          }}
          value={stateFilter}
        >
          <SelectTrigger
            aria-label="Filter COD collection events by money step"
            className="h-8 w-56"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All money steps</SelectItem>
            {CodCollectionStateSchema.options.map((option) => (
              <SelectItem key={option} value={option}>
                {COD_COLLECTION_STATE_LABELS[option]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No COD collection events recorded yet.
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border text-sm">
          {events.map((event) => (
            <CodCollectionEventRow event={event} key={event.id} />
          ))}
        </ul>
      )}

      {page.hasMore && (
        <div>
          <Button
            disabled={loadingMore}
            onClick={() => void loadMore()}
            type="button"
            variant="outline"
          >
            {loadingMore ? "Loading…" : "Load more events"}
          </Button>
        </div>
      )}
    </section>
  );
}

function CodCollectionEventRow({ event }: { event: CodCollectionEvent }) {
  return (
    <li className="grid gap-1 py-3">
      <span className="flex flex-wrap items-center gap-2">
        <Badge
          variant={event.state === "discrepancy" ? "destructive" : "outline"}
        >
          {COD_COLLECTION_STATE_LABELS[event.state]}
        </Badge>
        <span className="font-semibold">{formatBdtPrice(event)}</span>
        {event.orderId ? (
          <Link
            className="font-medium hover:underline"
            href={`/admin/orders/${event.orderId}`}
            prefetch={false}
          >
            {event.orderReference ?? "View order"}
          </Link>
        ) : (
          <span className="text-muted-foreground">Batch event</span>
        )}
        {event.consignmentRef && (
          <span className="text-muted-foreground">
            Consignment {event.consignmentRef}
          </span>
        )}
      </span>
      <span className="text-xs text-muted-foreground">
        {formatDateTime(event.occurredAt)} · recorded by {event.actorName}
      </span>
      {event.note && <span>{event.note}</span>}
    </li>
  );
}
