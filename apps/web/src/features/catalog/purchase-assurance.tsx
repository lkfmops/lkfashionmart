import Link from "next/link";
import { Banknote, PhoneCall, RotateCcw, Truck } from "lucide-react";
import {
  REFUND_POLICY_HREF,
  RETURN_REQUEST_WINDOW_DAYS,
} from "@/features/legal/store-policy";

/**
 * Payment, delivery and returns facts shown next to the purchase buttons.
 * Each line repeats the published Terms & Conditions or Refund Policy; none
 * adds a promise of its own. Online payment is not offered, and delivery
 * rates are configured by staff, so the charge itself is left to the checkout
 * quote. No delivery time is stated because the policies give none.
 */
export function PurchaseAssurance() {
  return (
    <ul
      aria-label="Payment, delivery and returns"
      className="grid gap-2.5 rounded-lg border border-border p-3 text-sm text-muted-foreground"
    >
      <li className="flex items-start gap-2">
        <Banknote aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>Cash on delivery. Pay when your order arrives.</span>
      </li>
      <li className="flex items-start gap-2">
        <Truck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          We deliver within Bangladesh. The delivery charge is shown at checkout
          when you choose your area.
        </span>
      </li>
      <li className="flex items-start gap-2">
        <PhoneCall aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          We call you to confirm your order before it goes to the courier.
        </span>
      </li>
      <li className="flex items-start gap-2">
        <RotateCcw aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          Returns and exchanges: contact us within {RETURN_REQUEST_WINDOW_DAYS}{" "}
          days of receiving your parcel. Items must be unused and unwashed, with
          original tags and packaging.{" "}
          <Link
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            href={REFUND_POLICY_HREF}
          >
            Refund Policy
          </Link>
        </span>
      </li>
    </ul>
  );
}
