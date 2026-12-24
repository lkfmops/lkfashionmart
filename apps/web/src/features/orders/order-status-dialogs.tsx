"use client";

import { useId, useState } from "react";
import {
  CANCEL_REASON_LABELS,
  HOLD_REASON_LABELS,
  type CancelReasonCode,
  type HoldReasonCode,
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

function ReasonCodeSelect<Code extends string>({
  disabled,
  labels,
  onChange,
  value,
}: {
  disabled: boolean;
  labels: Record<Code, string>;
  onChange: (value: Code) => void;
  value: Code | "";
}) {
  const id = useId();

  return (
    <Field>
      <FieldLabel htmlFor={id}>Reason code (required)</FieldLabel>
      <Select
        disabled={disabled}
        itemToStringLabel={(code: Code) => `${code} — ${labels[code]}`}
        onValueChange={(nextValue) => {
          if (nextValue) onChange(nextValue);
        }}
        required
        value={value || null}
      >
        <SelectTrigger aria-label="Reason code" id={id}>
          <SelectValue placeholder="Select a reason" />
        </SelectTrigger>
        <SelectContent>
          {(Object.entries(labels) as [Code, string][]).map(([code, label]) => (
            <SelectItem key={code} value={code}>
              {code} — {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export function CancelOrderDialog({
  error,
  onConfirm,
  onOpenChange,
  open,
  pending,
}: {
  error: string | null;
  onConfirm: (input: { reason?: string; reasonCode: CancelReasonCode }) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  pending: boolean;
}) {
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [reasonCode, setReasonCode] = useState<CancelReasonCode | "">("");
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReason("");
      setReasonCode("");
    }
  }

  return (
    <AlertDialog
      onOpenChange={(nextOpen) => {
        if (!nextOpen && pending) return;
        onOpenChange(nextOpen);
      }}
      open={open}
    >
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this order?</AlertDialogTitle>
          <AlertDialogDescription>
            Cancelling releases the reserved stock and closes the order. Orders
            can only be cancelled before courier booking or handoff.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ReasonCodeSelect
          disabled={pending}
          labels={CANCEL_REASON_LABELS}
          onChange={setReasonCode}
          value={reasonCode}
        />
        <Field>
          <FieldLabel htmlFor={reasonId}>
            Cancellation reason (optional)
          </FieldLabel>
          <Textarea
            disabled={pending}
            id={reasonId}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Add a note if needed"
            value={reason}
          />
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Keep order</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending || reasonCode === ""}
            onClick={() => {
              if (!reasonCode) return;
              const trimmedReason = reason.trim();
              onConfirm({
                reasonCode,
                ...(trimmedReason ? { reason: trimmedReason } : {}),
              });
            }}
            variant="destructive"
          >
            {pending ? "Cancelling…" : "Cancel order"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function HoldOrderDialog({
  error,
  onConfirm,
  onOpenChange,
  open,
  pending,
}: {
  error: string | null;
  onConfirm: (reasonCode: HoldReasonCode) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  pending: boolean;
}) {
  const [reasonCode, setReasonCode] = useState<HoldReasonCode | "">("");
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setReasonCode("");
  }

  return (
    <AlertDialog
      onOpenChange={(nextOpen) => {
        if (!nextOpen && pending) return;
        onOpenChange(nextOpen);
      }}
      open={open}
    >
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>Put this order on hold?</AlertDialogTitle>
          <AlertDialogDescription>
            Select why this order is being held so the daily report stays
            accurate.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ReasonCodeSelect
          disabled={pending}
          labels={HOLD_REASON_LABELS}
          onChange={setReasonCode}
          value={reasonCode}
        />
        {error && <FieldError>{error}</FieldError>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            Keep current status
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={pending || reasonCode === ""}
            onClick={() => {
              if (reasonCode) onConfirm(reasonCode);
            }}
          >
            {pending ? "Saving…" : "Put on hold"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
