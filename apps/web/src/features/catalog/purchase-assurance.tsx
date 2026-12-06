import { Banknote, Truck } from "lucide-react";

/**
 * Payment and delivery facts shown next to the purchase buttons. Online
 * payment is not offered, and delivery rates are configured by staff, so the
 * charge itself is left to the checkout quote.
 */
export function PurchaseAssurance() {
  return (
    <ul
      aria-label="Payment and delivery"
      className="grid gap-2 rounded-lg border border-border p-3 text-sm text-muted-foreground"
    >
      <li className="flex items-center gap-2">
        <Banknote aria-hidden="true" className="size-4 shrink-0" />
        Cash on delivery. Pay when your order arrives.
      </li>
      <li className="flex items-center gap-2">
        <Truck aria-hidden="true" className="size-4 shrink-0" />
        The delivery charge is shown at checkout when you choose your area.
      </li>
    </ul>
  );
}
