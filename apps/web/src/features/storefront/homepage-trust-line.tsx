import Link from "next/link";
import { Banknote, MapPin, PhoneCall, RotateCcw } from "lucide-react";
import {
  REFUND_POLICY_HREF,
  RETURN_REQUEST_WINDOW_DAYS,
} from "@/features/legal/store-policy";

const linkClassName =
  "rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Repeats facts the purchase area and the published policies already state;
 * it adds no promise. Delivery charge and time are left out because the
 * policies give neither.
 */
export function HomepageTrustLine({
  businessAddress,
}: {
  businessAddress?: string | null;
}) {
  return (
    <ul
      aria-label="Shopping with LK Fashion Mart"
      className="mt-10 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-8 text-sm text-muted-foreground sm:mt-12 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-10"
    >
      <li className="flex items-start gap-2">
        <Banknote aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Cash on delivery
      </li>
      <li className="flex items-start gap-2">
        <PhoneCall aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        We call to confirm
      </li>
      <li className="flex items-start gap-2">
        <RotateCcw aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <Link className={linkClassName} href={REFUND_POLICY_HREF}>
          {RETURN_REQUEST_WINDOW_DAYS}-day returns
        </Link>
      </li>
      <li className="flex items-start gap-2">
        <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <Link className={linkClassName} href="/contact">
          {businessAddress
            ? `Showroom: ${businessAddress}`
            : "Showroom in Bhuighar, Narayanganj"}
        </Link>
      </li>
    </ul>
  );
}
