"use client";

import { useState } from "react";
import type {
  OrderManagementDetail,
  OrderReturn,
  OrderReturnOutcome,
} from "@lkfashionmart/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  inspectOrderReturn,
  listOrderReturns,
  recordOrderReturn,
} from "./orders-client";

const OUTCOMES: { value: OrderReturnOutcome; label: string }[] = [
  { value: "restockable", label: "Restockable" },
  { value: "refund_only", label: "Refund only" },
  { value: "exchange", label: "Exchange" },
  { value: "rejected", label: "Rejected" },
];

/**
 * Returns receipt + inspection (P2-9). Restock and return refunds are
 * gated on an inspected return, so this is where staff record it.
 */
export function OrderReturnsPanel({ order }: { order: OrderManagementDetail }) {
  const [returns, setReturns] = useState<OrderReturn[] | null>(null);
  const [reason, setReason] = useState("");
  const [condition, setCondition] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (order.restockableItems.length === 0 && returns === null) {
    return null;
  }

  async function run(action: () => Promise<OrderReturn[]>) {
    setPending(true);
    setError(null);
    try {
      setReturns(await action());
    } catch (reasonError) {
      setError(
        reasonError instanceof Error
          ? reasonError.message
          : "The return could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="order-returns-heading" className="grid gap-3">
      <h3 className="font-semibold" id="order-returns-heading">
        Returns &amp; inspection
      </h3>
      <p className="text-sm text-muted-foreground">
        Record the returned parcel, then inspect it. Restock and return refunds
        unlock only after inspection.
      </p>
      {returns === null ? (
        <Button
          disabled={pending}
          onClick={() =>
            run(async () => (await listOrderReturns(order.id)).returns)
          }
          variant="outline"
        >
          Load returns
        </Button>
      ) : (
        <>
          {returns.map((record) => (
            <div
              className="rounded-xl border border-border p-3 text-sm"
              key={record.id}
            >
              <p>
                {record.items.reduce((sum, item) => sum + item.quantity, 0)}{" "}
                item(s) — {record.status}
                {record.outcome
                  ? ` · ${record.outcome.replaceAll("_", " ")}`
                  : ""}
              </p>
              <p className="text-muted-foreground">{record.reason}</p>
              {record.status === "received" ? (
                <div className="mt-2 grid gap-2">
                  <Input
                    onChange={(event) => setCondition(event.target.value)}
                    placeholder="Condition found, e.g. unused with tags"
                    value={condition}
                  />
                  <div className="flex flex-wrap gap-2">
                    {OUTCOMES.map((outcome) => (
                      <Button
                        disabled={pending || condition.trim().length < 3}
                        key={outcome.value}
                        onClick={() =>
                          run(async () => {
                            await inspectOrderReturn(order.id, record.id, {
                              outcome: outcome.value,
                              conditionNote: condition.trim(),
                            });
                            return (await listOrderReturns(order.id)).returns;
                          })
                        }
                        size="sm"
                        variant="outline"
                      >
                        {outcome.label}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ))}
          <div className="grid gap-2">
            <Input
              onChange={(event) => setReason(event.target.value)}
              placeholder="Return reason, e.g. size exchange, customer refused"
              value={reason}
            />
            <Button
              disabled={pending || reason.trim().length < 3}
              onClick={() =>
                run(async () => {
                  await recordOrderReturn(order.id, {
                    items: order.restockableItems
                      .filter((item) => item.returnedQuantity > 0)
                      .map((item) => ({
                        variantId: item.variantId,
                        quantity: item.returnedQuantity,
                      })),
                    consignmentRef: null,
                    reason: reason.trim(),
                  });
                  setReason("");
                  return (await listOrderReturns(order.id)).returns;
                })
              }
              variant="outline"
            >
              Record returned parcel
            </Button>
          </div>
        </>
      )}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
