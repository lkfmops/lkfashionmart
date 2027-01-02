"use client";

import { useState, type SubmitEvent } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import type {
  OrderManagementDetail,
  OrderPaymentKind,
  OrderRefundKind,
} from "@lkfashionmart/contracts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { formatBdtPrice } from "@/lib/currency";
import { formatDateTime } from "@/lib/date-time";
import {
  emptyOrderPaymentDraft,
  OrderPaymentFields,
  parseOrderPaymentDraft,
} from "./order-payment-fields";
import { recordOrderPayment, removeOrderPayment } from "./orders-client";
import { orderPaymentMethodLabels } from "./orders-format";

export function OrderPaymentsPanel({
  disabled = false,
  locked = false,
  onUpdated,
  order,
}: {
  disabled?: boolean;
  locked?: boolean;
  onUpdated: (order: OrderManagementDetail) => void;
  order: OrderManagementDetail;
}) {
  const [formKind, setFormKind] = useState<OrderPaymentKind | null>(null);
  const [draft, setDraft] = useState(emptyOrderPaymentDraft);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentToRemove, setPaymentToRemove] = useState<
    OrderManagementDetail["payments"][number] | null
  >(null);
  const [removalReason, setRemovalReason] = useState("");
  const [refundKind, setRefundKind] =
    useState<OrderRefundKind>("returned_goods");
  const [correctionReason, setCorrectionReason] = useState("");
  const maximumBdt =
    formKind === "refund" ? order.refundableBdt : order.codAmountDueBdt;
  const payment = parseOrderPaymentDraft(draft, maximumBdt);

  if (
    !order.canRecordAdvance &&
    !locked &&
    order.refundableBdt === 0 &&
    order.payments.length === 0
  ) {
    return null;
  }

  function openForm(kind: OrderPaymentKind) {
    const overpaidBdt = order.advancePaidBdt - order.amountPayableBdt;
    setDraft({
      ...emptyOrderPaymentDraft,
      amount: kind === "refund" && overpaidBdt > 0 ? String(overpaidBdt) : "",
    });
    setError(null);
    setFormKind(kind);
  }

  async function save(
    request: () => Promise<OrderManagementDetail>,
  ): Promise<boolean> {
    setPending(true);
    setError(null);
    try {
      onUpdated(await request());
      setFormKind(null);
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The payment could not be saved.",
      );
      return false;
    } finally {
      setPending(false);
    }
  }

  async function confirmRemoval() {
    if (!paymentToRemove || pending || removalReason.trim().length < 3) return;
    const removed = await save(() =>
      removeOrderPayment(order.id, paymentToRemove.id, {
        reason: removalReason.trim(),
      }),
    );
    if (removed) {
      setPaymentToRemove(null);
      setRemovalReason("");
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formKind || !payment || pending) return;
    void save(() =>
      recordOrderPayment(order.id, {
        ...payment,
        kind: formKind,
        refundKind: formKind === "refund" ? refundKind : "returned_goods",
        correctionReason:
          formKind === "refund" && refundKind === "money_correction"
            ? correctionReason.trim()
            : null,
        expectedPaymentCount: order.payments.length,
      }),
    );
  }

  return (
    <section aria-labelledby="order-payments-heading" className="grid gap-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold" id="order-payments-heading">
          Payments
        </h3>
        {formKind === null && (
          <div className="flex flex-wrap gap-2">
            {order.refundableBdt > 0 && (
              <Button
                disabled={disabled || pending}
                onClick={() => openForm("refund")}
                size="sm"
                type="button"
                variant="outline"
              >
                Record refund
              </Button>
            )}
            {order.exchangeableBdt > 0 && (
              <Link
                className={buttonVariants({ size: "sm", variant: "outline" })}
                href={`/admin/orders/create?exchange=${order.id}`}
              >
                Exchange
              </Link>
            )}
            {(order.canRecordAdvance ||
              (locked && order.codAmountDueBdt > 0)) && (
              <Button
                disabled={disabled || pending || locked}
                onClick={() => openForm("advance")}
                size="sm"
                type="button"
                variant="outline"
              >
                Add advance
              </Button>
            )}
          </div>
        )}
      </div>

      {order.payments.length > 0 && (
        <ul className="divide-y divide-border border-y border-border text-sm">
          {order.payments.map((item) => (
            <li
              className="flex items-center justify-between gap-3 py-2"
              key={item.id}
            >
              <span className="min-w-0">
                <span className="block">
                  {item.kind === "advance" ? "" : "Refund · "}
                  {orderPaymentMethodLabels[item.method]}
                  {item.reference && (
                    <span className="break-all"> · {item.reference}</span>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(item.createdAt)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 tabular-nums">
                {item.kind === "advance" ? "" : "−"}
                {formatBdtPrice({ amountBdt: item.amountBdt })}
                {item.canRemove && (
                  <Button
                    aria-label={`Remove ${formatBdtPrice({ amountBdt: item.amountBdt })} ${item.kind === "advance" ? "advance" : "refund"}`}
                    disabled={disabled || pending}
                    onClick={() => {
                      setError(null);
                      setRemovalReason("");
                      setPaymentToRemove(item);
                    }}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <X aria-hidden="true" />
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog
        open={paymentToRemove !== null}
        onOpenChange={(open) => {
          if (open || pending) return;
          setPaymentToRemove(null);
          setRemovalReason("");
          setError(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this payment record?</AlertDialogTitle>
            <AlertDialogDescription>
              Only remove a record entered by mistake. This changes the order
              balance and past reports. It does not send a refund or move money.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {paymentToRemove && (
            <p className="text-sm font-medium">
              {paymentToRemove.kind === "advance" ? "Advance" : "Refund"} ·{" "}
              {formatBdtPrice({ amountBdt: paymentToRemove.amountBdt })}
            </p>
          )}
          <label className="grid gap-2 text-sm font-medium">
            Reason for correction
            <Textarea
              autoFocus
              disabled={pending}
              maxLength={500}
              minLength={3}
              onChange={(event) => setRemovalReason(event.target.value)}
              required
              value={removalReason}
            />
          </label>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              Keep record
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={disabled || pending || removalReason.trim().length < 3}
              onClick={() => void confirmRemoval()}
              variant="destructive"
            >
              {pending ? "Removing…" : "Remove record"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {formKind !== null && (
        <form
          aria-label={formKind === "refund" ? "Record refund" : "Add advance"}
          className="grid gap-3 rounded-lg border border-border p-3"
          onSubmit={submit}
        >
          <OrderPaymentFields
            amountLabel={
              formKind === "refund" ? "Refund amount" : "Advance amount"
            }
            autoFocus
            disabled={pending}
            draft={draft}
            maximumBdt={maximumBdt}
            onChange={(next) => {
              setDraft(next);
              setError(null);
            }}
          />
          {formKind === "refund" && (
            <div className="grid gap-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => setRefundKind("returned_goods")}
                  size="sm"
                  type="button"
                  variant={
                    refundKind === "returned_goods" ? "default" : "outline"
                  }
                >
                  Returned goods
                </Button>
                <Button
                  onClick={() => setRefundKind("money_correction")}
                  size="sm"
                  type="button"
                  variant={
                    refundKind === "money_correction" ? "default" : "outline"
                  }
                >
                  Money correction
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                {refundKind === "returned_goods"
                  ? "Needs an inspected return that allows money back."
                  : "For over-collection or prepaid balance fixes; reason is stored and audited."}
              </p>
              {refundKind === "money_correction" && (
                <Input
                  onChange={(event) => setCorrectionReason(event.target.value)}
                  placeholder="Correction reason, e.g. courier over-collected"
                  value={correctionReason}
                />
              )}
            </div>
          )}
          {formKind === "advance" && (
            <div className="flex justify-between gap-3 border-t border-border pt-2 text-sm">
              <span className="text-muted-foreground">COD due after this</span>
              <span className="tabular-nums">
                {payment
                  ? formatBdtPrice({
                      amountBdt: order.codAmountDueBdt - payment.amountBdt,
                    })
                  : "—"}
              </span>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button
              disabled={pending}
              onClick={() => {
                setFormKind(null);
                setError(null);
              }}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              disabled={
                disabled ||
                pending ||
                !payment ||
                (formKind === "refund" &&
                  refundKind === "money_correction" &&
                  correctionReason.trim().length < 3)
              }
              type="submit"
            >
              {pending
                ? "Saving…"
                : formKind === "refund"
                  ? "Save refund"
                  : "Save advance"}
            </Button>
          </div>
        </form>
      )}
      {error && paymentToRemove === null && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
